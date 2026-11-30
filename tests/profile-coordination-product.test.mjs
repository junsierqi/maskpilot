import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { assertSafeProfileAcquisitionRefusal } from "./helpers/profile-acquisition-refusal.mjs";

test("actual busy Profile coordination refuses without resource writes and permits explicit retry after release", { timeout: 40000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-coordination-api-"));
  let api, holder, exited;
  try {
    api = await startLocalApi(root);
    const worker = `
      import {createPersistenceRepositories,createPersistenceCoordinator} from './src/persistence/index.ts';
      const repos=createPersistenceRepositories({backend:'file-store',fileStoreRoot:process.env.MASKPILOT_LEASE_ROOT});
      await createPersistenceCoordinator(repos.idempotencyRecords).run('profile-bindings',async()=>{
        process.stdout.write('LEASE_READY\\n');process.stdin.resume();await new Promise(resolve=>process.stdin.once('end',resolve));
      });
    `;
    holder = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", worker], {
      env: { ...process.env, MASKPILOT_LEASE_ROOT: join(root, "persistence") }, stdio: ["pipe", "pipe", "pipe"], windowsHide: true
    });
    exited = once(holder, "exit");
    let stderr = ""; holder.stderr.on("data", chunk => { stderr += chunk; });
    await new Promise((complete, reject) => {
      const timer = setTimeout(() => reject(new Error(`Lease readiness timed out: ${stderr}`)), 10000);
      holder.stdout.on("data", chunk => { if (String(chunk).includes("LEASE_READY")) { clearTimeout(timer); complete(); } });
      holder.once("exit", () => { clearTimeout(timer); reject(new Error(`Lease owner exited: ${stderr}`)); });
      holder.once("error", reject);
    });
    const paths = ["profiles", "fingerprints", "browserStorage", "proxies", "runtimeSettings", "auditEvents"].map(dataset => join(root, "persistence", `${dataset}.json`));
    const before = await Promise.all(paths.map(path => readFile(path).catch(error => error.code === "ENOENT" ? undefined : Promise.reject(error))));
    const body = { profile: { id: "busy-retry", name: "Explicit retry", fingerprintId: "busy-fp", browserStorageId: "busy-storage", proxyId: "busy-proxy", runtimeSettingsId: "busy-settings" } };
    const rejected = await api.request("/v1/profiles", { method: "POST", body });
    await assertSafeProfileAcquisitionRefusal({ response: rejected, api, root, profileId: body.profile.id });
    assert.deepEqual(await Promise.all(paths.map(path => readFile(path).catch(error => error.code === "ENOENT" ? undefined : Promise.reject(error)))), before);
    holder.stdin.end(); assert.equal((await exited)[0], 0); holder = undefined;
    assert.equal((await api.request("/v1/profiles", { method: "POST", body })).status, 201);
    await api.stop(); api = await startLocalApi(root);
    const rows = (await api.request("/v1/profiles")).body.profiles.filter(row => row.id === "busy-retry");
    assert.equal(rows.length, 1); assert.equal(rows[0].name, "Explicit retry");
  } finally {
    if (holder?.exitCode === null) { holder.stdin.end(); await exited; }
    await api?.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
