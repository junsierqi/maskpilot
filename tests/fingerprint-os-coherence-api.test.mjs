import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeApiFixture, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";

test("actual API rejects known OS contradictions before persistence or native launch and preserves inspectable history", { timeout: 90000 }, async () => {
  const prefix = "maskpilot-os-coherence-", root = await mkdtemp(join(tmpdir(), prefix));
  const file = join(root, "persistence/fingerprints.json");
  const route = "/v1/fingerprints/fingerprint-1";
  let api, failure;
  const call = async (path, method = "GET", body, status = 200) => {
    const result = await api.request(path, { method, body });
    assert.equal(result.status, status, JSON.stringify(result.body)); return result.body;
  };
  try {
    api = await startLocalApi(root, { ipc: true });
    const mac = { browser: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5_0) Chrome/126.0.0.0", clientHintsPlatform: "macOS" }, hardware: { platform: "MacIntel" } };
    await call(route, "PATCH", { fingerprint: { schema: mac } });
    for (const clientHintsPlatform of ["constructor", "__proto__", "CONSTRUCTOR", "__PROTO__"]) {
      await call(route, "PATCH", { fingerprint: { schema: { browser: { clientHintsPlatform } } } });
      assert.equal((await call("/v1/fingerprints")).fingerprints.find(row => row.id === "fingerprint-1").schema.browser.clientHintsPlatform, clientHintsPlatform);
    }
    const opaqueBytes = await readFile(file);
    await api.shutdown(); api = await startLocalApi(root, { ipc: true });
    assert.equal((await call("/v1/fingerprints")).fingerprints.find(row => row.id === "fingerprint-1").schema.browser.clientHintsPlatform, "__PROTO__");
    assert.deepEqual(await readFile(file), opaqueBytes);
    await call(route, "PATCH", { fingerprint: { schema: mac } });
    const bytes = await readFile(file);
    for (const schema of [
      { browser: { clientHintsPlatform: "Windows" } }, { hardware: { platform: "Win32" } },
      { browser: { userAgent: "Windows NT 10.0; Linux" } }, { browser: { clientHintsPlatform: "Android" } }
    ]) {
      await call(route, "PATCH", { fingerprint: { schema } }, 400);
      assert.deepEqual(await readFile(file), bytes);
      await call("/v1/fingerprints", "POST", { fingerprint: { id: "invalid-os", name: "Invalid OS", schema: { ...mac, ...schema } } }, 400);
      assert.deepEqual(await readFile(file), bytes);
    }
    assert.equal((await api.request(route, { method: "PATCH", token: "invalid", body: { fingerprint: { schema: mac } } })).status, 401);
    assert.deepEqual(await readFile(file), bytes);
    await api.shutdown(); api = await startLocalApi(root, { ipc: true });
    assert.equal((await call("/v1/fingerprints")).fingerprints.find(row => row.id === "fingerprint-1").schema.hardware.platform, "MacIntel");
    assert.deepEqual(await readFile(file), bytes);
    await api.shutdown();
    // Direct mutation sets up incompatible historical data; it is not a user edit.
    const records = JSON.parse(bytes.toString("utf8"));
    records.find(row => row.id === "fingerprint-1").data.schema.browser.clientHintsPlatform = "Windows";
    await writeFile(file, JSON.stringify(records)); const historical = await readFile(file);
    api = await startLocalApi(root, { ipc: true });
    assert.equal((await call("/v1/fingerprints")).fingerprints.find(row => row.id === "fingerprint-1").schema.browser.clientHintsPlatform, "Windows");
    assert.deepEqual(await readFile(file), historical, "Listing history must not repair it implicitly.");
    await call(route, "PATCH", { fingerprint: { name: "Unrelated edit" } }, 400);
    const rejected = await call("/v1/profiles/profile-1/launch", "POST", {}, 503);
    assert.equal(rejected.profile.status, "failed");
    assert.deepEqual(await readFile(file), historical);
    await assert.rejects(stat(join(root, "profiles")), { code: "ENOENT" });
    await assertNativeFixtureRootAbsent(root);
    await call(route, "PATCH", { fingerprint: { schema: { browser: { clientHintsPlatform: "macOS" } } } });
    assert.equal((await call("/v1/fingerprints")).fingerprints.find(row => row.id === "fingerprint-1").schema.browser.clientHintsPlatform, "macOS");
    await api.shutdown();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "authenticated Local API -> Fingerprint Core -> persistence and Profile prelaunch refusal", invalidWriteStatus: 400, historicalLaunchStatus: 503,
      rejectedWritesPreserveBytes: true, historicalReadsNonmutating: true, explicitRepair: true, nativeProfileDirectoryAllocated: false, normalServiceExit: 0,
      nativePositiveModeOrFormalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally { await cleanupNativeApiFixture({ root, prefix, api, failure }); }
});
