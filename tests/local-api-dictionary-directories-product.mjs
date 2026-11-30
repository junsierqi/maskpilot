import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { lstat, mkdtemp, readFile, readdir, realpath, rename, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { register } from "tsx/esm/api";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
register();
const { inspectRuntimeProfileDirectory } = await import("../src/runtime-adapter/profile-directory.ts");

async function inventory(root) {
  const rows = [];
  async function visit(directory, prefix = "") {
    for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(directory, entry.name), key = prefix + entry.name;
      assert.equal(entry.isSymbolicLink(), false);
      if (entry.isDirectory()) { rows.push([key + "/"]); await visit(path, key + "/"); }
      else {
        assert.ok(entry.isFile());
        const hash = createHash("sha256");
        for await (const bytes of createReadStream(path)) hash.update(bytes);
        rows.push([key, hash.digest("hex")]);
      }
    }
  }
  await visit(root); return rows;
}

test("owned Windows dictionary initialization preserves the installation and independent Profile data", { timeout: 300000 }, async () => {
  assert.equal(process.platform, "win32");
  assert.ok(process.env.MASKPILOT_CHROMIUM_PATH);
  const installation = dirname(resolve(process.env.MASKPILOT_CHROMIUM_PATH));
  const before = await inventory(installation);
  const prefix = "maskpilot-dictionary-directories-", root = await mkdtemp(join(tmpdir(), prefix));
  const profiles = new Map(), live = new Set(), requests = [];
  let api, failure;
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://fixture.invalid");
    if (url.pathname === "/favicon.ico") { response.writeHead(204); response.end(); return; }
    const owner = url.searchParams.get("owner"); assert.ok(["primary", "peer"].includes(owner));
    requests.push({ owner, cookie: request.headers.cookie ?? "" });
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store",
      "set-cookie": "dictionary-owner=" + owner + "; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600" });
    response.end('<!doctype html><title>Owned spelling</title><textarea id="editor" spellcheck="true" lang="en-US"></textarea>');
  });
  async function call(path, method = "GET", body, expected = 200) {
    const response = await api.request(path, { method, body, timeoutMs: 60000 });
    assert.equal(response.status, expected, JSON.stringify(response.body)); return response.body;
  }
  const route = id => "/v1/profiles/" + encodeURIComponent(id);
  async function stopAll() {
    for (const id of [...live]) {
      assertProfileStopAcknowledged(await api.request(route(id) + "/stop", { method: "POST", body: {} }), id);
      live.delete(id);
    }
  }
  async function launch(id) {
    live.add(id);
    assert.equal((await call(route(id) + "/launch", "POST", {}, 202)).profile.status, "running");
  }
  async function directoryReady(path) {
    const deadline = Date.now() + 20000;
    do {
      try { const info = await lstat(path); assert.equal(info.isSymbolicLink(), false); if (info.isDirectory()) return; }
      catch (error) { if (error.code !== "ENOENT") throw error; }
      await new Promise(done => setTimeout(done, 100));
    } while (Date.now() < deadline);
    assert.fail("Actual native dictionary initialization did not create the owned Profile directory");
  }
  async function invalidDictionaryRemoved(path) {
    const deadline = Date.now() + 20000;
    do {
      try { await lstat(path); } catch (error) { if (error.code === "ENOENT") return; throw error; }
      await new Promise(done => setTimeout(done, 100));
    } while (Date.now() < deadline);
    assert.fail("Native spelling did not consume and reject the corrupt private fallback dictionary");
  }
  try {
    await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
    const origin = "http://127.0.0.1:" + server.address().port;
    api = await startLocalApi(root, { ipc: true });
    for (const [owner, label] of [["primary", "ASCII"], ["peer", "Unicode-中"]]) {
      const id = "dictionary-" + label + "-" + randomUUID();
      await call("/v1/profiles", "POST", { profile: { id, name: owner, fingerprintId: id + "-fp",
        browserStorageId: id + "-storage", proxyId: id + "-proxy", runtimeSettingsId: id + "-settings" } }, 201);
      await call("/v1/runtime-settings/" + encodeURIComponent(id + "-settings"), "PATCH",
        { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"] } } });
      await launch(id);
      profiles.set(owner, { id, directory: await inspectRuntimeProfileDirectory({ profileId: id, userDataRoot: join(root, "profiles") }) });
    }
    await stopAll();
    // Lower Native fixture preparation only, in new stopped test Profiles. This is not a Desktop preference-edit acceptance.
    for (const value of profiles.values()) {
      const path = join(value.directory, "Default", "Preferences"), preferences = JSON.parse(await readFile(path, "utf8"));
      preferences.browser = { ...preferences.browser, enable_spellchecking: true };
      preferences.spellcheck = { ...preferences.spellcheck, dictionaries: ["en-US", "af", "sq", "vi"], use_spelling_service: false };
      await writeFile(path, JSON.stringify(preferences));
      await launch(value.id);
    }
    assert.notEqual(profiles.get("primary").directory, profiles.get("peer").directory);
    for (const [owner, value] of profiles) {
      await call(route(value.id) + "/browser-control", "POST", { action: "navigate", url: origin + "/state?owner=" + owner });
      await call(route(value.id) + "/browser-control", "POST", { action: "type", selector: "#editor", text: "Spelling initialization" });
      await directoryReady(join(value.directory, "Dictionaries"));
    }
    await stopAll();
    const primary = profiles.get("primary");
    const child = relative(await realpath(root), primary.directory);
    assert.ok(child && !isAbsolute(child) && child !== ".." && !child.startsWith(".." + sep));
    // Retain only this stopped fixture's own directory and exercise native private fallback.
    await rename(join(primary.directory, "Dictionaries"), join(primary.directory, "Dictionaries-acceptance-retained"));
    await writeFile(join(primary.directory, "Dictionaries"), "collision-preserved", { flag: "wx" });
    const invalidDictionary = join(primary.directory, "af-ZA-3-0.bdic");
    await writeFile(invalidDictionary, "BDic-invalid-fixture", { flag: "wx" });
    requests.length = 0;
    for (const [owner, value] of profiles) {
      const dictionary = await lstat(join(value.directory, "Dictionaries"));
      assert.equal(dictionary.isSymbolicLink(), false);
      assert.ok(owner === "primary" ? dictionary.isFile() : dictionary.isDirectory());
      await launch(value.id);
      await call(route(value.id) + "/browser-control", "POST", { action: "navigate", url: origin + "/reopen?owner=" + owner });
      if (owner === "primary") {
        await call(route(value.id) + "/browser-control", "POST", { action: "type", selector: "#editor", text: "Private fallback" });
        await invalidDictionaryRemoved(invalidDictionary);
        assert.equal(await readFile(join(value.directory, "Dictionaries"), "utf8"), "collision-preserved");
      }
      const received = requests.find(row => row.owner === owner); assert.ok(received);
      assert.equal(received.cookie, "dictionary-owner=" + owner);
    }
    await stopAll();
    await api.shutdown();
    assert.equal(api.child.exitCode, 0); assert.equal(api.child.signalCode, null);
    assert.deepEqual(await inventory(installation), before, "Real owned spelling must leave every installation file and directory unchanged");
    console.log(JSON.stringify({ dictionaryDirectories: "accepted", profiles: 2, unicodeProfile: true,
      lowerNativePreferenceFixture: true, externalDnsBlocked: true, normalReopens: 2, installationUnchanged: true,
      childCollisionPreserved: true, corruptPrivateFallbackRefused: true }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeApiFixture({ root, prefix, api, failure, before: [stopAll], after: [async () => {
      server.closeAllConnections(); await new Promise((done, reject) => server.close(error => error ? reject(error) : done()));
    }] });
  }
});
