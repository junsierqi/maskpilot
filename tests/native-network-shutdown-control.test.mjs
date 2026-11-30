import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { tsImport } from "tsx/esm/api";
import { createNetworkShutdownPause } from "./helpers/native-network-shutdown-control.mjs";
import { readNativeHeartbeat } from "./helpers/native-heartbeat.mjs";

test("Windows Network Service delay fixture rejects foreign scope and restores its exact native thread increments", { skip: process.platform !== "win32", timeout: 60000 }, async () => {
  const { protectWindowsDirectory } = await tsImport("../src/persistence/index.ts", import.meta.url);
  const root = await mkdtemp(join(tmpdir(), "maskpilot-network-pause-owner-")), data = join(root, "data"), wrong = join(root, "wrong"), heartbeat = join(root, "heartbeat");
  await mkdir(data); await mkdir(wrong); await protectWindowsDirectory(root, "data", false);
  console.log(JSON.stringify({ validationType: "fixture-only native control evidence", fixtureRoot: root }));
  const broker = spawn(process.execPath, [fileURLToPath(new URL("./helpers/native-network-shutdown-broker.mjs", import.meta.url)),
    "--maskpilot-profile-id=pause-owner", "--user-data-dir=" + data, "--heartbeat=" + heartbeat], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  broker.stderr.resume();
  const brokerExit = once(broker, "exit"), controls = [];
  let other, text = "";
  const wait = milliseconds => new Promise(done => setTimeout(done, milliseconds));
  const count = async (file = heartbeat) => { for (let i = 0; i < 50; i++) { try { const value = readNativeHeartbeat(await readFile(file, "utf8")); if (value !== undefined) return value; } catch (error) { if (error.code !== "ENOENT") throw error; } await wait(20); } throw new Error("Owned heartbeat is unavailable"); };
  const advanced = async (before, phase) => {
    const start = performance.now(), deadline = start + 1000;
    await wait(150);
    let observed = await count();
    const initial = { observed, elapsedMs: performance.now() - start };
    while (observed <= before && performance.now() < deadline) {
      await wait(Math.min(25, Math.max(0, deadline - performance.now())));
      observed = await count();
    }
    const evidence = { phase, before, initial, observed, elapsedMs: performance.now() - start, fixtureObservationBudgetMs: 1000 };
    console.log(JSON.stringify({ validationType: "fixture-only native thread/heartbeat control", heartbeatObservation: evidence }));
    assert.ok(observed > before && evidence.elapsedMs <= 1000, "Owned heartbeat did not advance within its fixture observation deadline: " + JSON.stringify(evidence));
  };
  try {
    const owner = await new Promise((done, reject) => {
      const timer = setTimeout(() => reject(new Error("Owned broker readiness is unavailable")), 10000);
      broker.once("error", reject);
      broker.stdout.on("data", bytes => { text += String(bytes); if (text.includes("\n")) { clearTimeout(timer); done(JSON.parse(text.split("\n")[0])); } });
    });
    const invoke = async (networkPid, fixture, holdMs = 1200) => {
      const control = await createNetworkShutdownPause({ mainPid: owner.mainPid, networkPid, executablePath: process.execPath, profileId: "pause-owner", root: fixture, holdMs });
      controls.push(control.completed); return control;
    };
    await count();
    const rejected = await invoke(owner.childPid, wrong);
    await assert.rejects(rejected.activated, /did not activate/u);
    const rejection = await rejected.completed;
    assert.equal(rejection.code, 1); assert.equal(rejection.events.at(-1).suspended, 0);
    assert.equal(rejection.events.at(-1).errorStage, "main-directory");
    const before = await count(); await advanced(before, "unpaused");
    other = spawn(process.execPath, [fileURLToPath(new URL("./helpers/native-network-shutdown-worker.mjs", import.meta.url)),
      "--type=utility", "--utility-sub-type=network.mojom.NetworkService", "--heartbeat=" + join(root, "other-heartbeat")], { windowsHide: true, stdio: "ignore" });
    await once(other, "spawn");
    await count(join(root, "other-heartbeat"));
    assert.equal(other.exitCode, null);
    const foreign = await invoke(other.pid, root); await assert.rejects(foreign.activated, /did not activate/u);
    assert.equal((await foreign.completed).events.at(-1).suspended, 0);
    assert.equal((await foreign.completed).events.at(-1).errorStage, "child-command");
    const positive = await invoke(owner.childPid, root), activation = await positive.activated;
    assert.equal(activation.mainPid, owner.mainPid); assert.equal(activation.childPid, owner.childPid);
    const paused = await count(); await wait(350); assert.equal(await count(), paused);
    const completed = await positive.completed, release = completed.events.at(-1);
    assert.equal(completed.code, 0); assert.equal(completed.invalid, false);
    assert.equal(release.resumed, release.suspended); assert.equal(release.alreadyExited, 0); assert.equal(release.error, null);
    await advanced(paused, "short-pause-released");
    const excessive = await invoke(owner.childPid, root, 12001);
    await assert.rejects(excessive.activated, /did not activate/u);
    assert.equal((await excessive.completed).events.at(-1).suspended, 0);
    assert.equal((await excessive.completed).events.at(-1).errorStage, "arguments");
    const extended = await invoke(owner.childPid, root, 11500), extendedActivation = await extended.activated;
    assert.equal(extendedActivation.holdMs, 11500);
    const extendedPaused = await count(), extendedStart = performance.now();
    await assert.rejects(advanced(extendedPaused, "held-pause-negative"), /Owned heartbeat did not advance/u);
    await wait(350); assert.equal(await count(), extendedPaused);
    const extendedResult = await extended.completed, extendedRelease = extendedResult.events.at(-1);
    assert.ok(performance.now() - extendedStart > 10000);
    assert.equal(extendedResult.code, 0); assert.equal(extendedResult.invalid, false);
    assert.equal(extendedRelease.resumed, extendedRelease.suspended); assert.equal(extendedRelease.alreadyExited, 0); assert.equal(extendedRelease.error, null);
    await advanced(extendedPaused, "extended-pause-released");
  } finally {
    await Promise.allSettled(controls);
    if (other && other.exitCode === null && other.signalCode === null) { const exit = once(other, "exit"); other.kill(); await exit; }
    broker.stdin.end("quit\n"); assert.equal((await brokerExit)[0], 0);
    const workerExit = JSON.parse(await readFile(heartbeat + ".worker-exit.json", "utf8"));
    console.log(JSON.stringify({ validationType: "fixture-only owned worker exit evidence", workerExit }));
    assert.equal(workerExit.stderr, "", "Owned heartbeat worker failed: " + JSON.stringify(workerExit));
    assert.equal(workerExit.stopRequested, true);
  }
});
