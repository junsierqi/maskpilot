import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { ChildProcess } from "node:child_process";
import { WebSocket } from "undici";
import { access, mkdtemp, readFile, writeFile, realpath } from "node:fs/promises";
import { readFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { register } from "tsx/esm/api";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
register();
const { captureNativeProfile, capturePortableProfileStorage, restorePortableProfileStorage, discardNativeProfileTransfer } = await import("../src/runtime-adapter/index.ts");
const { createProfileStorageTransferPlan, createProfileStorageInspectionPlan, createPortableProfileStorageImportPlan } = await import("../src/browser-bridge/index.ts");
const { createFingerprint } = await import("../src/fingerprint-core/index.ts");
const { createProxyConfig, toProxyBridgeInput } = await import("../src/proxy-core/index.ts");
const { createRuntimeSettings, toRuntimeSettingsBridgeInput } = await import("../src/runtime-settings/index.ts");
const { protectWindowsDirectory, transformWindowsProtectedData } = await import("../src/persistence/index.ts");
const protection = { protect: value => transformWindowsProtectedData("protect", value, Buffer.alloc(0)), unprotect: value => transformWindowsProtectedData("unprotect", value, Buffer.alloc(0)), secureDirectory: protectWindowsDirectory };

for (const mode of ["capture", "target"]) test("owned portable " + mode + " helper preserves data on unconfirmed release and recovers only after exit", { timeout: 180000 }, async context => {
  assert.equal(process.env.MASKPILOT_PORTABLE_RELEASE_ACCEPTANCE, "1"); assert.ok(process.env.MASKPILOT_CHROMIUM_PATH);
  const prefix = "maskpilot-portable-release-", root = await mkdtemp(join(tmpdir(), prefix)), id = "release-source-" + randomUUID();
  const originalSpawn = ChildProcess.prototype.spawn, originalKill = ChildProcess.prototype.kill, originalSend = WebSocket.prototype.send;
  const report = { mode, validationType: "real owned Native helper with scoped actual-consumer command/termination fault injection; product API setup", formalDesktopProven: false, phases: [] };
  const evidenceErrors = [];
  let api, failure, owned, targetRequest, targetRecovered = false, ownerBefore, ownerPath, layoutBefore, layoutPath, commandFaults = 0, refusedKills = 0, armed = false;
  const record = async (phase, values) => { report.phases.push({ phase, ...values }); await writeFile(join(root, "portable-release-acceptance.json"), JSON.stringify(report, null, 2)); };
  const activation = phase => appendFileSync(join(root, "portable-release-activation.jsonl"), JSON.stringify({ phase, commandFaults, refusedKills, pid: owned?.child.pid, at: new Date().toISOString() }) + "\n", { mode: 0o600 });
  const restoreHooks = () => { armed = false; ChildProcess.prototype.spawn = originalSpawn; ChildProcess.prototype.kill = originalKill; WebSocket.prototype.send = originalSend; };
  let releasing;
  const releaseOwned = () => releasing ??= (async () => {
    restoreHooks();
    if (!owned) return;
    try {
      if (owned.child.exitCode === null && owned.child.signalCode === null) {
        await new Promise((done, reject) => {
          const finish = error => { clearTimeout(timer); owned.child.off("exit", onExit); error ? reject(error) : done(); };
          const onExit = () => finish();
          const timer = setTimeout(() => finish(Error("Exact faulted child release unavailable")), 10000);
          owned.child.once("exit", onExit);
          try { originalKill.call(owned.child); } catch (error) { finish(error); }
        });
      }
    } finally {
      // Diagnostic pipe disposal is separate from acknowledged main-process release.
      owned.child.stderr?.destroy(); owned.child.unref();
    }
  })();
  const abortRelease = () => { try { activation("timeout-cancellation"); } catch (error) { evidenceErrors.push(error); } void releaseOwned().catch(error => { evidenceErrors.push(error); }); };
  context.signal.addEventListener("abort", abortRelease, { once: true });
  const call = async (path, method = "GET", body, expected = 200) => { const response = await api.request(path, { method, body, timeoutMs: 60000 }); assert.equal(response.status, expected, path + ": " + (response.body.error?.message ?? "")); return response.body; };
  try {
    await protectWindowsDirectory(root); api = await startLocalApi(root, { ipc: true });
    await call("/v1/profiles", "POST", { profile: { id, name: id, fingerprintId: id + "-fp", browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs" } }, 201);
    await call("/v1/runtime-settings/" + id + "-rs", "PATCH", { runtimeSettings: { mode: "headless" } });
    await call("/v1/profiles/" + id + "/launch", "POST", {}, 202);
    assertProfileStopAcknowledged(await api.request("/v1/profiles/" + id + "/stop", { method: "POST", body: {} }), id);
    const configuration = { profileId: id, fingerprint: createFingerprint({ id: id + "-fp", name: id }), browserStorage: { id: id + "-bs" }, proxy: toProxyBridgeInput(createProxyConfig({ id: id + "-proxy", type: "direct", host: "", port: 0 })), runtimeSettings: toRuntimeSettingsBridgeInput(createRuntimeSettings({ id: id + "-rs", paths: { userDataRoot: join(root, "profiles"), downloadRoot: join(root, "downloads") } })), requestedAt: new Date() };
    const plan = createProfileStorageTransferPlan(configuration, "export"), request = { plan, inspectionPlan: createProfileStorageInspectionPlan(plan, randomUUID()), executablePath: resolve(process.env.MASKPILOT_CHROMIUM_PATH), userDataRoot: join(root, "profiles"), protection };
    const native = mode === "capture" ? await captureNativeProfile(request) : undefined;
    const targetId = "release-target-" + randomUUID();
    targetRequest = { ...request, inspectionPlan: undefined, userDataRoot: join(root, "target-profiles"), plan: createPortableProfileStorageImportPlan({ ...configuration, profileId: targetId, browserStorage: { id: targetId + "-bs" } }, randomUUID()) };
    const helperId = mode === "capture" ? request.inspectionPlan.profileId : targetRequest.plan.profileId;
    ChildProcess.prototype.spawn = function (options) {
      const result = originalSpawn.call(this, options);
      if (armed && resolve(options.file).toLowerCase() === request.executablePath.toLowerCase() && options.args?.some(value => value === "--maskpilot-profile-id=" + helperId)) {
        assert.ok(!owned, "Only the exact prepared helper child may be faulted");
        const directory = options.args.find(value => value.startsWith("--user-data-dir="))?.slice("--user-data-dir=".length);
        const port = options.args.find(value => value.startsWith("--remote-debugging-port="))?.split("=")[1];
        assert.ok(directory && port && this.pid); owned = { child: this, directory, port };
      }
      return result;
    };
    ChildProcess.prototype.kill = function (...args) { if (armed && this === owned?.child) { refusedKills++; activation("exact-child-kill-refused"); return false; } return originalKill.apply(this, args); };
    WebSocket.prototype.send = function (payload) {
      let command; try { command = typeof payload === "string" ? JSON.parse(payload) : undefined; } catch {}
      if (armed && owned && new URL(this.url).port === owned.port && command?.method === "Storage.getCookies") {
        commandFaults++; ownerPath = join(owned.directory, ".maskpilot-owner.json"); ownerBefore = readFileSync(ownerPath); layoutPath = join(dirname(owned.directory), ".layout.json"); layoutBefore = readFileSync(layoutPath);
        activation("actual-storage-command-fault");
        throw Error("Scoped actual helper command fault");
      }
      return originalSend.call(this, payload);
    };
    armed = true;
    let rejected; try { if (mode === "capture") await capturePortableProfileStorage(request, native); else await restorePortableProfileStorage(targetRequest, { format: "maskpilot.browser-storage/v1", cookies: [], localStorage: [] }); } catch (error) { rejected = error; }
    assert.equal(rejected?.code, "MP_RUNTIME_STORAGE_RELEASE_UNCONFIRMED", "The actual helper must report its unconfirmed release"); assert.equal(commandFaults, 1, "Actual command fault must be acknowledged"); assert.ok(refusedKills >= 1, "Actual owned child termination refusal must be acknowledged");
    assert.equal(owned.child.exitCode, null); assert.equal(owned.child.signalCode, null);
    let ownerAfter, layoutAfter; try { ownerAfter = await readFile(ownerPath); } catch {} try { layoutAfter = await readFile(layoutPath); } catch {}
    await record("fault-observed", { commandFaults, refusedKills, childStillLive: true, ownerMarkerPreserved: !!ownerAfter && ownerAfter.equals(ownerBefore), layoutMarkerPreserved: !!layoutAfter && layoutAfter.equals(layoutBefore), directory: await realpath(owned.directory).catch(() => null) });
    assert.ok(ownerAfter && ownerAfter.equals(ownerBefore) && layoutAfter && layoutAfter.equals(layoutBefore), "Unconfirmed native release must preserve the complete owned marker/data instead of deleting the live helper directory");
    await access(join(owned.directory, "Local State"));
    if (mode === "target") {
      const { inspectChromiumProfileAtDirectory } = await import("../src/runtime-adapter/profile-inspection.ts");
      assert.equal((await inspectChromiumProfileAtDirectory({ profileId: helperId, executablePath: request.executablePath, directory: owned.directory })).state, "active");
      await assert.rejects(discardNativeProfileTransfer(targetRequest), error => error.reason === "runtime-active");
      assert.deepEqual(await readFile(ownerPath), ownerBefore);
      await record("live-stage-recovery-refused", { exactDirectoryObservedActive: true, ownerPreserved: true });
      await releaseOwned();
      await discardNativeProfileTransfer(targetRequest);
      await assert.rejects(access(owned.directory), error => error.code === "ENOENT");
      targetRecovered = true;
      await record("released-stage-recovered", { exactChildReleased: true, taggedStageRemovedOnlyAfterExit: true });
    }
    await record("accepted", { exactFaultConsumerAcknowledged: true, protectedOwnedDataRetained: true, targetRecovered });
  } catch (error) { failure = error; try { await record("failed", { name: error.name, message: error.message, code: error.code, reason: error.reason, stack: error.stack?.split("\n").slice(0, 8) }); } catch (evidenceError) { evidenceErrors.push(evidenceError); } }
  finally {
    restoreHooks();
    const errors = [...evidenceErrors];
    try { await releaseOwned(); } catch (error) { errors.push(error); }
    context.signal.removeEventListener("abort", abortRelease);
    if (mode === "target" && targetRequest && !targetRecovered) try { await discardNativeProfileTransfer(targetRequest); } catch (error) { errors.push(error); }
    if (api) try { await cleanupNativeApiFixture({ api, root, prefix, failure, retainReason: "portable-release-fault-evidence" }); } catch (error) { errors.push(error); }
    try { await record("cleanup", { exactChildReleased: !owned || owned.child.exitCode !== null || owned.child.signalCode !== null, hooksRestored: ChildProcess.prototype.kill === originalKill && WebSocket.prototype.send === originalSend }); } catch (error) { errors.push(error); }
    if (failure) errors.unshift(failure); if (errors.length === 1) throw errors[0]; if (errors.length) throw new AggregateError(errors, "Native release validation and cleanup failed");
  }
});
