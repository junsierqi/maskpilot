import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { lstat, readFile, realpath, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { register } from "tsx/esm/api";
import { registerPrivateDebuggerFixture } from "./private-debugger-client.mjs";
register();
const { buildChromiumLaunchArgs, verifyChromiumRuntimeArtifact, createRuntimeSession,
  markRuntimeSessionRunning, stopRuntimeSession, failRuntimeSession } = await import("../../src/runtime-adapter/index.ts");
const { resolveRuntimeProfileDirectory } = await import("../../src/runtime-adapter/profile-directory.ts");
const { waitForChromiumReady, closeChromiumProcess, terminateChromiumProcess } = await import("../../src/runtime-adapter/chromium-process.ts");
const { chromiumProcessEnvironment } = await import("../../src/runtime-adapter/chromium-environment.ts");
const { collectChromiumBrowserSnapshot } = await import("../../src/runtime-adapter/browser-snapshot.ts");

async function availablePort() {
  const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port; await new Promise(done => listener.close(done)); return port;
}

/** Raw native parser evidence only; this never substitutes for Profile admission. */
export function createNativeParserRuntime(input) {
  assert.equal(process.platform, "win32");
  const root = realpathSync.native(dirname(resolve(input.defaultUserDataRoot)));
  assert.equal(dirname(root).toLowerCase(), realpathSync.native(tmpdir()).toLowerCase());
  assert.match(basename(root), /^maskpilot-(?:mobile-parser|port-parser|identity-parser|media-parser)-/u);
  assert.ok(["profiles", "native"].includes(basename(input.defaultUserDataRoot)));
  const dataRoot = join(root, basename(input.defaultUserDataRoot)), sessions = new Map();
  registerPrivateDebuggerFixture(root);
  return {
    async launch(request) {
      assert.equal(request.adapterKind, "chromium");
      assert.equal(request.proxyCredentials, undefined);
      assert.equal(sessions.has(request.sessionId), false);
      const suppliedInfo = await lstat(request.runtimeConfigPath);
      assert.ok(suppliedInfo.isFile() && !suppliedInfo.isSymbolicLink() && suppliedInfo.nlink === 1);
      const config = await realpath(request.runtimeConfigPath), configInfo = await lstat(config);
      const local = relative(root, config);
      assert.ok(local && !isAbsolute(local) && local !== ".." && !local.startsWith(".." + sep));
      assert.ok(configInfo.isFile() && !configInfo.isSymbolicLink() && configInfo.nlink === 1 && configInfo.size <= 1024 * 1024);
      const configSHA256 = createHash("sha256").update(await readFile(config)).digest("hex");
      const extras = request.launchArgs ?? [];
      assert.ok(Array.isArray(extras) && extras.every(value => typeof value === "string" && (/^--remote-debugging-port=[0-9]+$/u.test(value)
        || basename(root).startsWith("maskpilot-port-parser-") && value === "--enable-features=NetworkServiceInProcess2"
        || basename(root).startsWith("maskpilot-media-parser-") && value === "--use-fake-device-for-media-stream"
        || basename(root).startsWith("maskpilot-identity-parser-") && (value === "--enable-logging" || value.startsWith("--log-file=")))));
      for (const value of extras.filter(value => value.startsWith("--log-file="))) {
        assert.equal((await realpath(dirname(resolve(value.slice("--log-file=".length))))).toLowerCase(), root.toLowerCase());
        try { const info = await lstat(value.slice("--log-file=".length)); assert.ok(info.isFile() && !info.isSymbolicLink() && info.nlink === 1); }
        catch (error) { if (error.code !== "ENOENT") throw error; }
      }
      const configuredPort = extras.find(value => value.startsWith("--remote-debugging-port="));
      const port = configuredPort ? Number(configuredPort.slice("--remote-debugging-port=".length)) : await availablePort();
      assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
      const executable = await verifyChromiumRuntimeArtifact(input.defaultExecutablePath,
        ["runtime-config-ownership/v1", "windows-storage-path/v1", "windows-profile-directory/v1", "windows-network-sandbox/v1", "private-debugger-capability/v1"]);
      const directory = await resolveRuntimeProfileDirectory({ profileId: request.plan.profileId, userDataRoot: dataRoot });
      const args = buildChromiumLaunchArgs({ plan: request.plan, profileId: request.plan.profileId, userDataDir: directory.path,
        cdpPort: port, runtimeConfigPath: config, startupUrl: "about:blank" });
      assert.ok(args.includes("--headless=new"), "Parser controls must remain headless.");
      // One deliberate lower-native fault is separate from the product's mandatory policy refusal.
      args.push(...extras.filter(value => !value.startsWith("--remote-debugging-port=")));
      const child = spawn(executable, args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"], env: chromiumProcessEnvironment() });
      let stderr = "";
      child.stderr.on("data", data => { stderr = (stderr + data).slice(-16384); });
      child.once("exit", (code, signal) => {
        void writeFile(join(root, `native-parser-exit-${randomUUID()}.json`), JSON.stringify({
          validationType: "independent observation of actual lower-native parser process", pid: child.pid,
          profileId: request.plan.profileId, code, signal, configSHA256, stderr, productProfileAdmissionProven: false
        }), { flag: "wx" });
      });
      try {
        await new Promise((done, reject) => { child.once("spawn", done); child.once("error", reject); });
        await waitForChromiumReady(child, port);
        const session = markRuntimeSessionRunning(createRuntimeSession({ request: { ...request, cdpPort: port, userDataDir: directory.path },
          processId: child.pid, cdpEndpoint: `http://127.0.0.1:${port}` }));
        sessions.set(session.id, { session, child }); return session;
      } catch (error) { await terminateChromiumProcess(child); throw error; }
    },
    async status(id) {
      const owned = sessions.get(id); if (!owned) return undefined;
      if (owned.child.exitCode === null && owned.child.signalCode === null) return owned.session;
      return owned.child.exitCode === 0 && owned.child.signalCode === null ? stopRuntimeSession(owned.session)
        : failRuntimeSession(owned.session, { reason: "crash", code: "MP_RUNTIME_ABNORMAL_EXIT", message: "Native parser process exited abnormally." });
    },
    async observe(session, request) {
      const owned = sessions.get(session.id);
      assert.ok(owned && owned.session.profileId === session.profileId && owned.session.planId === session.planId
        && owned.session.processId === session.processId && owned.child.exitCode === null && owned.child.signalCode === null);
      return collectChromiumBrowserSnapshot(owned.session, request);
    },
    async shutdown(id, at) {
      const owned = sessions.get(id); assert.ok(owned, "Only this fixture's actual process can be closed.");
      await closeChromiumProcess(owned.child, owned.session);
      sessions.delete(id); return stopRuntimeSession(owned.session, at);
    }
  };
}
