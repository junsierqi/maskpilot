import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rename, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

async function temporaryRoot() {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-profile-directories-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  assert.ok(basename(root).startsWith("maskpilot-profile-directories-"));
  return root;
}

async function createProfile(api, id, index) {
  assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
    id, name: id, fingerprintId: `directory-fp-${index}`, browserStorageId: `directory-bs-${index}`,
    proxyId: `directory-proxy-${index}`, runtimeSettingsId: `directory-settings-${index}`
  } } })).status, 201);
  assert.equal((await api.request(`/v1/runtime-settings/directory-settings-${index}`, { method: "PATCH", body: { runtimeSettings: { mode: "headless" } } })).status, 200);
}

const pathFor = id => `/v1/profiles/${encodeURIComponent(id)}`;
const cookie = value => ({ name: "directory-owner", value, url: "https://ownership.example.test/", expires: Math.floor(Date.now() / 1000) + 86400 });

test("opaque and case-only Profile IDs keep independent native jars through Stop and restart", { timeout: 120000 }, async () => {
  const root = await temporaryRoot();
  let api;
  const running = new Set();
  const ids = ["Case-Owner", "case-owner", "../outside"];
  async function launch(id) {
    const result = await api.request(`${pathFor(id)}/launch`, { method: "POST", body: {} });
    if (result.body.profile?.status === "running") running.add(id);
    assert.equal(result.status, 202, JSON.stringify(result.body));
  }
  async function check(index) {
    const exported = await api.request(`/v1/browser-storage/directory-bs-${index}/export-cookies`, { method: "POST", body: {} });
    assert.equal(exported.status, 200);
    assert.equal(exported.body.result.cookies.find(value => value.name === "directory-owner")?.value, `owner-${index}`);
  }
  try {
    await mkdir(join(root, "outside"));
    await writeFile(join(root, "outside", "preserved.txt"), "external existing data remains untouched");
    api = await startLocalApi(root);
    for (const [index, id] of ids.entries()) {
      await createProfile(api, id, index);
      await launch(id);
      const before = await api.request(`/v1/browser-storage/directory-bs-${index}/export-cookies`, { method: "POST", body: {} });
      assert.deepEqual(before.body.result.cookies, [], "A new distinct Profile must not read another Profile's native jar");
      assert.equal((await api.request(`/v1/browser-storage/directory-bs-${index}/import-cookies`, { method: "POST", body: { cookies: [cookie(`owner-${index}`)] } })).status, 202);
    }
    for (const index of ids.keys()) await check(index);
    const logs = await api.request(`${pathFor(ids[2])}/launch-logs`);
    assert.ok(logs.body.launchLogs.some(log => log.status === "running" && /Existing directory was not adopted/iu.test(log.detail)));
    assert.deepEqual(await readdir(join(root, "outside")), ["preserved.txt"]);
    assert.equal(await readFile(join(root, "outside", "preserved.txt"), "utf8"), "external existing data remains untouched");
    for (const id of ids) {
      assert.equal((await api.request(`${pathFor(id)}/stop`, { method: "POST", body: {} })).status, 202);
      running.delete(id);
    }
    await api.stop(); api = await startLocalApi(root);
    for (const [index, id] of ids.entries()) { await launch(id); await check(index); }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API", caseOnlyProfilesIsolated: true,
      opaqueIdConfined: true, externalExistingUntouchedWithNotice: true, independentPersistentCookiesAfterApiRestart: true }));
  } finally {
    for (const id of running) await api?.request(`${pathFor(id)}/stop`, { method: "POST", body: {} }).catch(() => {});
    await api?.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});

test("unambiguous native existing data stays in place while unknown alias ownership fails without writes", { timeout: 90000 }, async () => {
  const root = await temporaryRoot();
  let api, running = false;
  const id = "Existing-Owner";
  const other = process.platform === "win32" ? "existing-owner" : "nested/../Existing-Owner";
  const existing = join(root, "profiles", id);
  try {
    api = await startLocalApi(root);
    await createProfile(api, id, 0);
    const launch = await api.request(`${pathFor(id)}/launch`, { method: "POST", body: {} });
    running = launch.body.profile?.status === "running";
    assert.equal(launch.status, 202);
    assert.equal((await api.request("/v1/browser-storage/directory-bs-0/import-cookies", { method: "POST", body: { cookies: [cookie("existing-native-value")] } })).status, 202);
    assert.equal((await api.request(`${pathFor(id)}/stop`, { method: "POST", body: {} })).status, 202); running = false;
    await api.stop(); api = undefined;
    const container = join(root, "profiles", ".maskpilot-native-v1");
    let owned;
    for (const entry of await readdir(container, { withFileTypes: true })) {
      if (entry.isDirectory() && JSON.parse(await readFile(join(container, entry.name, ".maskpilot-owner.json"), "utf8")).profileId === id) owned = join(container, entry.name);
    }
    assert.ok(owned);
    // Fixture setup recreates the old directory layout using genuine stopped native data.
    for (const path of [owned, existing]) {
      const contained = relative(resolve(root), resolve(path));
      assert.ok(contained && contained !== ".." && !contained.startsWith(`..${sep}`) && !isAbsolute(contained));
    }
    await rename(owned, existing);
    await rm(join(existing, ".maskpilot-owner.json"));
    api = await startLocalApi(root);
    const adopted = await api.request(`${pathFor(id)}/launch`, { method: "POST", body: {} });
    running = adopted.body.profile?.status === "running";
    assert.equal(adopted.status, 202, JSON.stringify(adopted.body));
    const exported = await api.request("/v1/browser-storage/directory-bs-0/export-cookies", { method: "POST", body: {} });
    assert.equal(exported.body.result.cookies.find(value => value.name === "directory-owner")?.value, "existing-native-value");
    assert.equal(JSON.parse(await readFile(join(existing, ".maskpilot-owner.json"), "utf8")).profileId, id);
    assert.equal((await api.request(`${pathFor(id)}/stop`, { method: "POST", body: {} })).status, 202); running = false;
    await createProfile(api, other, 1);
    await api.stop(); api = undefined;
    // Removing the marker models ambiguous data left by the former aliasing layout.
    await rm(join(existing, ".maskpilot-owner.json"));
    const database = join(existing, "Default", "Network", "Cookies");
    const before = await readFile(database);
    api = await startLocalApi(root);
    for (const candidate of [id, other]) {
      const rejected = await api.request(`${pathFor(candidate)}/launch`, { method: "POST", body: {} });
      if (rejected.body.profile?.status === "running") {
        await api.request(`${pathFor(candidate)}/stop`, { method: "POST", body: {} });
      }
      assert.equal(rejected.status, 503, JSON.stringify(rejected.body));
      const logs = await api.request(`${pathFor(candidate)}/launch-logs`);
      assert.ok(logs.body.launchLogs.some(log => /ownership is conflicting or unknown/iu.test(log.detail)));
    }
    assert.deepEqual(await readFile(database), before);
    assert.ok(!(await readdir(existing)).includes(".maskpilot-owner.json"));
    assert.deepEqual(await readdir(join(root, "runtime-configs")), []);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API", existingSetup: "filesystem fixture using stopped native data",
      genuineNativeCookieRetainedInPlace: true, ambiguousOwnersRejected: 2, nativeDatabaseUnchangedOnRejection: true }));
  } finally {
    if (running) await api?.request(`${pathFor(id)}/stop`, { method: "POST", body: {} }).catch(() => {});
    await api?.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});

test("Local API refuses existing ownership shared through different configured roots", { timeout: 30000 }, async () => {
  const root = await temporaryRoot();
  let api, running = false;
  const id = "Shared-Owner";
  const existing = join(root, "profiles", id);
  try {
    await mkdir(existing, { recursive: true });
    await writeFile(join(existing, "preserved.txt"), "unassigned native data");
    api = await startLocalApi(root);
    await createProfile(api, id, 0);
    await createProfile(api, `../${id}`, 1);
    assert.equal((await api.request("/v1/runtime-settings/directory-settings-1", { method: "PATCH", body: { runtimeSettings: {
      paths: { userDataRoot: join(root, "profiles", "missing-child-root") }
    } } })).status, 200);
    const launch = await api.request(`${pathFor(id)}/launch`, { method: "POST", body: {} });
    running = launch.body.profile?.status === "running";
    assert.equal(launch.status, 503, JSON.stringify(launch.body));
    const logs = await api.request(`${pathFor(id)}/launch-logs`);
    assert.ok(logs.body.launchLogs.some(log => /ownership is conflicting or unknown/iu.test(log.detail)));
    assert.deepEqual(await readdir(existing), ["preserved.txt"]);
    assert.equal(await readFile(join(existing, "preserved.txt"), "utf8"), "unassigned native data");
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API negative launch",
      setup: "filesystem fixture for unknown existing data", crossRootAliasRejectedBeforeChild: true, suppliedDataUnchanged: true }));
  } finally {
    if (running) await api?.request(`${pathFor(id)}/stop`, { method: "POST", body: {} }).catch(() => {});
    await api?.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});
