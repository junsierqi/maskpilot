import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { inspect, promisify } from "node:util";
import { mkdtemp, readFile, writeFile, readdir, rm, realpath, open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, basename, join, resolve } from "node:path";
import { createFileStorePersistenceRepository, createPersistenceRecord, migrateFileStoreSecretProtection } from "../../src/persistence/index.ts";

const mode = process.argv[2], parent = await realpath(tmpdir());
const password = "SYNTHETIC_ONLY_password_\u4e2d\ud83d\ude80", cookie = "SYNTHETIC_ONLY_cookie_\u4e2d\ud83d\ude80";
const fixture = async path => {
  const actual = await realpath(path);
  assert.equal(dirname(actual), parent); assert.ok(basename(actual).startsWith("maskpilot-protection-control-"));
  return actual;
};
if (mode === "restart-read" || mode === "provider-unavailable") {
  const root = await fixture(process.argv[3]);
  if (mode === "restart-read") {
    assert.equal((await createFileStorePersistenceRepository("proxies", root).get("proxy")).data.credentials.password, password);
    assert.equal((await createFileStorePersistenceRepository("browserStorage", root).get("cookies")).data.cookies[0].value, cookie);
    console.log(JSON.stringify({ authorizedRestartRead: true }));
  } else {
    process.env.SystemRoot = join(root, "missing-system-dependency");
    await assert.rejects(migrateFileStoreSecretProtection(root), /unavailable/u);
    console.log(JSON.stringify({ unavailableRejected: true }));
  }
  process.exit(0);
}

const root = await mkdtemp(join(parent, "maskpilot-protection-control-"));
const proxyFile = join(root, "proxies.json"), cookieFile = join(root, "browserStorage.json");
const proxies = createFileStorePersistenceRepository("proxies", root), storage = createFileStorePersistenceRepository("browserStorage", root);
const record = (dataset, id, data) => createPersistenceRecord({ dataset, id, data, now: new Date("2026-01-01T00:00:00.000Z") });
const plain = value => JSON.stringify(value, null, 2) + "\n";
let observedWrites = 0, fileHandlePrototype, originalWriteFile;
const proxyRecord = record("proxies", "proxy", { credentials: { username: "synthetic", password }, endpoint: "proxy.invalid" });
const cookieRecord = record("browserStorage", "cookies", { profileId: "profile", cookies: [{ name: "synthetic", value: cookie, domain: "site.invalid", path: "/" }], localStorage: { token: cookie } });
const child = async childMode => {
  const result = await promisify(execFile)(process.execPath, ["--import", "tsx", resolve("tests/helpers/persistence-protection-controls.mjs"), childMode, root], { encoding: "utf8", windowsHide: true, timeout: 15000 });
  assert.equal(result.stderr.includes(password) || result.stderr.includes(cookie), false);
  return JSON.parse(result.stdout.trim());
};
async function assertProtectedFiles() {
  for (const file of await readdir(root)) {
    const raw = await readFile(join(root, file), "utf8");
    assert.equal(raw.includes(password) || raw.includes(cookie), false, file);
  }
  for (const file of [proxyFile, cookieFile]) {
    const rows = JSON.parse(await readFile(file, "utf8"));
    assert.equal(rows[0].data, undefined); assert.equal(rows[0].protectedData.scheme, "windows-dpapi-current-user");
    assert.ok(rows[0].protectedData.ciphertext.length > 32);
  }
}
try {
  if (mode === "startup-load") {
    const started = Date.now();
    await proxies.put(proxyRecord); await storage.put(cookieRecord);
    assert.equal((await proxies.get("proxy")).data.credentials.password, password);
    assert.equal((await storage.get("cookies")).data.cookies[0].value, cookie);
    await assertProtectedFiles();
    console.log(JSON.stringify({ mode, passed: true, coldProviderAndRoundTripMs: Date.now() - started, validationType: "fixture-only actual Windows ownership and DPAPI under independent native build load" }));
    process.exitCode = 0;
  } else if (mode === "roundtrip") {
    const probe = await open(join(root, "write-observation-probe"), "wx"); fileHandlePrototype = Object.getPrototypeOf(probe);
    originalWriteFile = fileHandlePrototype.writeFile; await probe.close(); await rm(join(root, "write-observation-probe"));
    fileHandlePrototype.writeFile = async function (data, ...options) {
      if (typeof data === "string" && data.includes('"dataset"')) {
        observedWrites++;
        assert.equal(data.includes(password) || data.includes(cookie), false, "Actual temporary-file writes must already be protected.");
        assert.ok(JSON.parse(data).every(row => row.protectedData?.scheme === "windows-dpapi-current-user"));
      }
      return originalWriteFile.call(this, data, ...options);
    };
    await proxies.put(proxyRecord); await storage.put(cookieRecord); await assertProtectedFiles();
    assert.equal(observedWrites, 2);
    const inspected = await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "$ErrorActionPreference='Stop'; @(Get-CimInstance Win32_Process -Filter ('ParentProcessId='+$env:MASKPILOT_PROTECTION_OWNER_PID+\" AND Name='powershell.exe'\") | Where-Object {$_.CommandLine -match '\\s-EncodedCommand\\s+[A-Za-z0-9+/=]+\\s*$'} | Select-Object ProcessId,ParentProcessId,CommandLine) | ConvertTo-Json -Compress"], {
      env: { ...process.env, MASKPILOT_PROTECTION_OWNER_PID: String(process.pid) }, windowsHide: true, encoding: "utf8", timeout: 10000
    });
    const rows = JSON.parse(inspected.stdout.trim()), owners = Array.isArray(rows) ? rows : [rows];
    assert.equal(owners.length, 1); assert.equal(owners[0].ParentProcessId, process.pid);
    assert.equal(inspected.stdout.includes(password) || inspected.stdout.includes(cookie), false);
    assert.equal((await proxies.getRedacted("proxy")).data.credentials.password, "[REDACTED]");
    assert.equal((await storage.listRedacted()).records[0].data.cookies[0].value, "[REDACTED]");
    assert.equal((await child("restart-read")).authorizedRestartRead, true);
    const before = await readFile(proxyFile);
    for (const invalid of [{ id: "" }, { version: 0 }, { data: [] }]) {
      await assert.rejects(proxies.put({ ...proxyRecord, ...invalid }), /unavailable|corrupt|incompatible/u);
      assert.deepEqual(await readFile(proxyFile), before);
    }
    await assert.rejects(proxies.mutate("proxy", () => { throw new Error("rejected transform"); }), /rejected transform/u);
    assert.deepEqual(await readFile(proxyFile), before);
    await proxies.mutate("proxy", current => ({ ...current, data: { ...current.data, credentials: { password: "" } } }));
    assert.equal((await proxies.get("proxy")).data.credentials.password, "");
    assert.equal(JSON.parse(await readFile(proxyFile, "utf8"))[0].data, undefined);
  } else if (mode === "migration") {
    await writeFile(proxyFile, plain([proxyRecord])); await writeFile(cookieFile, plain([cookieRecord]));
    const before = await readFile(proxyFile); assert.equal((await proxies.get("proxy")).data.credentials.password, password);
    assert.deepEqual(await readFile(proxyFile), before, "Compatible reads must not trigger migration.");
    assert.deepEqual((await migrateFileStoreSecretProtection(root)).migratedDatasets.sort(), ["browserStorage", "proxies"]);
    await assertProtectedFiles(); assert.equal((await child("restart-read")).authorizedRestartRead, true);
    const protectedBefore = await Promise.all([proxyFile, cookieFile].map(path => readFile(path)));
    assert.deepEqual((await migrateFileStoreSecretProtection(root)).migratedDatasets, []);
    assert.deepEqual(await Promise.all([proxyFile, cookieFile].map(path => readFile(path))), protectedBefore);
  } else if (mode === "tamper") {
    await proxies.put(proxyRecord); const protectedBefore = await readFile(proxyFile, "utf8"), original = JSON.parse(protectedBefore);
    for (const change of [
      row => { row.id = "other"; }, row => { row.updatedAt = "2026-01-02T00:00:00.000Z"; },
      row => { row.protectedData.ciphertext = Buffer.alloc(48, 7).toString("base64"); },
      row => { row.protectedData.version = 2; }, row => { row.data = { credentials: { password } }; },
      row => { row.dataset = "browserStorage"; }
    ]) {
      const edited = structuredClone(original); change(edited[0]); const corrupted = plain(edited); await writeFile(proxyFile, corrupted);
      for (const operation of [() => proxies.list(), () => proxies.put(proxyRecord), () => proxies.delete("proxy"), () => migrateFileStoreSecretProtection(root)]) {
        await assert.rejects(operation(), error => {
          assert.match(error.message, /unavailable|corrupt|incompatible/u); assert.equal(inspect(error).includes(password), false); return true;
        });
        assert.equal(await readFile(proxyFile, "utf8"), corrupted);
      }
    }
    const malformed = '[{"secret":"' + password + '"'; await writeFile(proxyFile, malformed);
    await assert.rejects(proxies.list(), error => { assert.equal(inspect(error).includes(password), false); return true; });
    assert.equal(await readFile(proxyFile, "utf8"), malformed);
    await writeFile(proxyFile, protectedBefore); assert.equal((await proxies.get("proxy")).data.credentials.password, password);
  } else if (mode === "provider-failure") {
    await writeFile(proxyFile, plain([proxyRecord])); const before = await readFile(proxyFile);
    assert.equal((await child("provider-unavailable")).unavailableRejected, true);
    assert.deepEqual(await readFile(proxyFile), before);
    assert.deepEqual(await readdir(root), ["proxies.json"]);
    await migrateFileStoreSecretProtection(root); assert.equal((await proxies.get("proxy")).data.credentials.password, password);
    assert.equal((await readFile(proxyFile, "utf8")).includes(password), false);
  } else throw new Error("Unknown controlled protection case.");
  if (mode !== "startup-load") console.log(JSON.stringify({ mode, passed: true, validationType: "fixture-only actual Windows current-user DPAPI, filesystem and independent subprocess", realAccountDataUsed: false }));
} finally {
  if (fileHandlePrototype) fileHandlePrototype.writeFile = originalWriteFile;
  await rm(await fixture(root), { recursive: true, force: true });
}
