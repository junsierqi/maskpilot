import "../scripts/artifacts/environment.mjs";
import { parse } from "acorn";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { cleanupNativeFixture,assertProfileStopped,assertProfileStopAcknowledged,releaseNativeResources,releaseNativeParserChild,cleanupNativeApiFixture,assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";
import { spawn } from "node:child_process";

test("native fixture cleanup attempts every release, retains uncertain data and preserves the original failure", async () => {
  const prefix = "maskpilot-cleanup-fixture-", root = await mkdtemp(join(tmpdir(), prefix));
  const file = join(root, "browser-data"), failure = new Error("Original assertion"), releaseError = new Error("Stop unavailable");
  await writeFile(file, "preserved"); const observed = [];
  try {
    await assert.rejects(cleanupNativeFixture({ root, prefix, failure, operations: [
      () => { observed.push("stop"); throw releaseError; }, () => { observed.push("sidecar"); }, () => { observed.push("server"); }
    ] }), error => error instanceof AggregateError && error.errors[0] === failure && error.errors[1] === releaseError);
    assert.deepEqual(observed, ["stop", "sidecar", "server"]); assert.equal(await readFile(file, "utf8"), "preserved");
    await cleanupNativeFixture({ root, prefix, operations: [], retainReason: "parser-acceptance-unconfirmed" });
    assert.equal(await readFile(file, "utf8"), "preserved");
    await cleanupNativeFixture({ root, prefix, failure, operations: [() => { observed.push("released-after-failure"); }] });
    assert.equal(await readFile(file, "utf8"), "preserved");
    await assert.rejects(cleanupNativeFixture({ root, prefix: "maskpilot-other-fixture-", operations: [] }));
    assert.equal(await readFile(file, "utf8"), "preserved");
    await cleanupNativeFixture({ root, prefix, operations: [() => { observed.push("confirmed"); }] });
    await assert.rejects(readFile(file), error => error.code === "ENOENT");
  } finally { await rm(root, { recursive: true, force: true }); }
});


test("native fixture ownership and uncertain launch acceptance are governed by the testing owner", async () => {
  const policy=await readFile("docs/engineering/04-testing-and-acceptance.md","utf8");
  for(const requirement of ["track launch uncertainty before awaiting a launch response", "attempt each owned Profile Stop", "preserve the original failure alongside cleanup failures", "primary assertion or transport error", "require acknowledged browser release before deleting browser data", "Retain the verified task-owned temporary root", "real owned-browser lost-response control", "must use distinct actual Profile IDs", "do not weaken inspection or serialize away the collision"]) {
    assert.ok(policy.includes(requirement),requirement);
  }
});


test("accepted failed or foreign Stop receipts cannot authorize native fixture data deletion",async()=>{
  const prefix="maskpilot-stop-ack-fixture-",root=await mkdtemp(join(tmpdir(),prefix)),file=join(root,"browser-data");await writeFile(file,"preserved");
  const original=new Error("Lost launch receipt");let independentReleased=0;
  try{
    assertProfileStopAcknowledged({status:202,body:{profile:{id:"owned",status:"stopped"}}},"owned");
    assertProfileStopped({id:"owned",status:"stopped"},"owned");
    for(const response of [undefined,{status:503},{status:202},{status:202,body:null},{status:202,body:{profile:{id:"owned",status:"failed"}}},{status:202,body:{profile:{id:"foreign",status:"stopped"}}},{status:202,body:{profile:{id:"owned",status:"stopping"}}}]){
      await assert.rejects(cleanupNativeFixture({root,prefix,failure:original,operations:[()=>assertProfileStopAcknowledged(response,"owned"),()=>{independentReleased++;}]}),error=>error instanceof AggregateError&&error.errors[0]===original);
      assert.equal(await readFile(file,"utf8"),"preserved");
    }
    assert.equal(independentReleased,7);
  }finally{await cleanupNativeFixture({root,prefix,operations:[]});}
});


test("nested native parser cleanup preserves original and independent release failures",async()=>{
  const failure=new Error("Original parser assertion"),first=new Error("Page close unavailable"),second=new Error("Native shutdown unavailable"),seen=[];
  await assert.rejects(releaseNativeResources({failure,operations:[()=>{seen.push('page');throw first;},()=>{seen.push('shutdown');throw second;},()=>{seen.push('other');}]}),error=>error instanceof AggregateError&&error.errors[0]===failure&&error.errors[1]===first&&error.errors[2]===second);
  assert.deepEqual(seen,['page','shutdown','other']);
});

test("native parser reader disposal is independent of successful main-process exit", { timeout: 10000 }, async () => {
  const child = spawn(process.execPath, ["-e", `
    const {spawn}=require('node:child_process');
    const descendant=spawn(process.execPath,['-e','setTimeout(()=>{},1500)'],{windowsHide:true,stdio:['ignore','ignore',2]});
    descendant.unref();process.stdin.on('data',()=>process.exit(0));
  `], { windowsHide: true, stdio: ["pipe", "ignore", "pipe"] });
  child.stderr.on("data", () => {});
  const observation = {};
  await releaseNativeParserChild({ child, observation, close: async () => { child.stdin.end("close"); } });
  assert.equal(observation.normalExit, true);
  assert.equal(observation.nativeExitConfirmed, true);
  assert.equal(observation.exitCode, 0);
  assert.equal(observation.diagnosticReaderDisposed, true);
  assert.equal(observation.forcedRecovery, undefined);
});

test("native parser timeout recovery remains a failure and preserves original plus archive errors", { timeout: 10000 }, async () => {
  const child = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const original = new Error("Original parser mismatch"), archive = new Error("Archive unavailable"), closeError = new Error("Close command rejected");
  const observation = {}, seen = [];
  await assert.rejects(releaseNativeResources({ failure: original, operations: [
    () => { seen.push("archive"); throw archive; },
    () => releaseNativeParserChild({ child, observation, normalExitMs: 30, close: async () => { throw closeError; } }),
    () => { seen.push("independent-release"); }
  ] }), error => error instanceof AggregateError && error.errors[0] === original && error.errors[1] === archive && /did not exit normally/u.test(error.errors[2].message));
  assert.deepEqual(seen, ["archive", "independent-release"]);
  assert.equal(observation.forcedRecovery, true);
  assert.equal(observation.normalExit, undefined);
  assert.equal(observation.nativeExitConfirmed, true);
  assert.equal(observation.diagnosticReaderDisposed, true);
  assert.equal(observation.closeError.message, closeError.message);
});

test("high-signal acceptance covers every caller and cannot delete failed parser evidence", async () => {
  const source = await readFile("tests/local-api-high-signal-product.mjs", "utf8");
  assert.equal((source.match(/await cleanupNativeFixture\(/gu) ?? []).length, 3);
  assert.doesNotMatch(source, /\bawait rm\(/u);
  assert.match(source, /releaseNativeParserChild\(\{child,observation:row/u);
  assert.match(source, /assertNativeProfileAbsent\(\{profileId:id/u);
  const policy = await readFile("docs/engineering/04-testing-and-acceptance.md", "utf8");
  assert.ok(policy.includes("audit every case and affected shared caller"));
  assert.ok(policy.includes("diagnostic reader disposal is not native exit evidence"));
});

test("media-device acceptance retains both failed callers and tracks launch uncertainty", async () => {
  const source = await readFile("tests/local-api-media-devices-product.mjs", "utf8");
  assert.equal((source.match(/await cleanupNativeFixture\(/gu) ?? []).length, 2);
  assert.doesNotMatch(source, /\bawait rm\(|\.catch\(\(\) => \{\}\)/u);
  assert.ok(source.indexOf("running.add(profile.id)") < source.indexOf("const result = await api.request(`/v1/profiles/${profile.id}/launch`"));
  assert.match(source, /assertProfileStopAcknowledged\(stopped, profile.id\)/u);
  assert.match(source, /const owned=session\?\?await adapter.status\(id\)/u);
  assert.match(source, /row.absence=await assertNativeProfileAbsent/u);
});

test("initial-Cookie acceptance retains failed data and owns every pending launch", async () => {
  const source = await readFile("tests/local-api-initial-cookies-product.mjs", "utf8");
  assert.match(source, /cleanupNativeFixture\(\{root,prefix:"maskpilot-initial-product-",failure/u);
  assert.doesNotMatch(source, /await rm\(root|\.catch\(\(\) => \{\}\)/u);
  assert.equal((source.match(/api.request\(`\/v1\/profiles\/\$\{id\}\/launch`/gu) ?? []).length, 1);
  assert.ok(source.indexOf("running.add(id)") < source.indexOf("const response = await api.request(`/v1/profiles/${id}/launch`"));
  assert.match(source, /assertProfileStopAcknowledged\(response, id\)/u);
  assert.match(source, /row.absence = await assertNativeFixtureRootAbsent\(root\)/u);
  assert.match(source, /const nativeAbsence = await absence\(id\)/u);
});


test("native release observer never treats unknown evidence as absence and preserves each observation", async () => {
  const { assertNativeProfileAbsent } = await import("./helpers/native-fixture-cleanup.mjs");
  const current = { state: "unavailable", source: "native-process-list", reason: "process-unavailable" }; let calls = 0;
  const observations = await assertNativeProfileAbsent({}, { timeoutMs: 100, pollIntervalMs: 1, inspect: async () => {
    if (calls++) { current.state = "absent"; delete current.reason; } return current;
  } });
  assert.equal(observations[0].state, "unavailable"); assert.equal(observations.at(-1).state, "absent");
  await assert.rejects(assertNativeProfileAbsent({}, { timeoutMs: 5, pollIntervalMs: 1, inspect: async () => ({ state: "unavailable", reason: "process-unavailable" }) }), /absence was not confirmed/);
  await assert.rejects(assertNativeProfileAbsent({}, { inspect: async () => ({ state: "unavailable", reason: "ambiguous-binding" }) }), /absence was not confirmed/);
});


test("repeated native observation setup initializes its TypeScript loader once without fabricating unavailable evidence", { timeout: 15000 }, async () => {
  const { execFileSync } = await import("node:child_process");
  execFileSync(process.execPath, ["--input-type=module", "-e", `
    import assert from 'node:assert/strict';import {mkdtemp,rm,readdir} from 'node:fs/promises';import {tmpdir} from 'node:os';import {basename,dirname,join,resolve} from 'node:path';
    import {assertNativeProfileAbsent} from './tests/helpers/native-fixture-cleanup.mjs';
    const root=await mkdtemp(join(tmpdir(),'maskpilot-loader-fixture-'));assert.equal(dirname(root),resolve(tmpdir()));assert.ok(basename(root).startsWith('maskpilot-loader-fixture-'));
    try {for(let index=0;index<10;index++)await assert.rejects(assertNativeProfileAbsent({profileId:'loader-fixture',executablePath:process.execPath,userDataRoot:root}),/absence was not confirmed/);assert.deepEqual(await readdir(root),[]);}
    finally {await rm(root,{recursive:true,force:true});}
  `], { timeout: 10000, windowsHide: true, stdio: "pipe" });
});


test("fixture-root observation preserves unknown and busy snapshots instead of declaring native absence", async () => {
  const prefix = "maskpilot-root-observer-fixture-", root = await mkdtemp(join(tmpdir(), prefix));
  const snapshot = { known: true, pids: [12345] }; let calls = 0;
  try {
    const rows = await assertNativeFixtureRootAbsent(root, { timeoutMs: 100, pollIntervalMs: 1, inspect: async () => {
      if (calls++) snapshot.pids.length = 0; return snapshot;
    } });
    assert.deepEqual(rows[0].pids, [12345]); assert.deepEqual(rows.at(-1).pids, []);
    await assert.rejects(assertNativeFixtureRootAbsent(root, { timeoutMs: 5, pollIntervalMs: 1,
      inspect: async () => ({ known: false, pids: [] }) }), /absence was not confirmed/u);
    await assert.rejects(assertNativeFixtureRootAbsent(root, { timeoutMs: 5, pollIntervalMs: 1,
      inspect: async () => ({ known: true, pids: [12345] }) }), /absence was not confirmed/u);
    await assert.rejects(assertNativeFixtureRootAbsent(tmpdir(), { inspect: async () => ({ known: true, pids: [] }) }));
  } finally { await cleanupNativeFixture({ root, prefix, operations: [] }); }
});

test("API fixture shutdown and observation failures retain data and still release every independent resource", async () => {
  const prefix = "maskpilot-api-release-fixture-", root = await mkdtemp(join(tmpdir(), prefix)), file = join(root, "preserved");
  const primary = new Error("Unconfirmed launch"), closing = new Error("Shutdown unavailable"), calls = [];
  await writeFile(file, "owned data");
  try {
    await assert.rejects(cleanupNativeApiFixture({ root, prefix, failure: primary,
      api: { async shutdown() { calls.push("normal"); throw closing; }, async stop() { calls.push("fallback"); } },
      before: [() => calls.push("connection")], after: [() => calls.push("server")],
      observeRoot: target => assertNativeFixtureRootAbsent(target, { timeoutMs: 5, pollIntervalMs: 1,
        inspect: async () => ({ known: false, pids: [] }) })
    }), error => error instanceof AggregateError && error.errors[0] === primary && error.errors.includes(closing) &&
      error.errors.some(value => /absence was not confirmed/u.test(value.message)));
    assert.deepEqual(calls, ["connection", "normal", "fallback", "server"]);
    assert.equal(await readFile(file, "utf8"), "owned data");
    await cleanupNativeApiFixture({ root, prefix, failure: primary,
      api: { async shutdown() {}, async stop() {} }, observeRoot: async () => [] });
    assert.equal(await readFile(file, "utf8"), "owned data", "A released failed trial is still evidence");
  } finally { await cleanupNativeFixture({ root, prefix, operations: [] }); }
});


test("current Native callers preserve failures and close the producer before deleting fixture evidence", async () => {
  const names = ["audio", "automation-diagnostics", "browser-control", "chromium", "cookie-transfer", "fingerprint-schema",
    "hardware", "launch-bindings", "network", "pdf", "profile-directories", "proxy-auth", "recovery", "runtime-settings", "speech", "timezone"];
  const files = names.map(name => `tests/local-api-${name}-product.mjs`);
  files.push("tests/profile-resource-management.test.mjs");
  function walk(node, visit) {
    if (!node || typeof node !== "object") return;
    visit(node);
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(child => walk(child, visit));
      else if (value && typeof value === "object") walk(value, visit);
    }
  }
  for (const file of files) {
    let source = await readFile(file, "utf8");
    if (file.endsWith("profile-resource-management.test.mjs")) source = source.slice(source.indexOf('test("a missing configured Proxy'));
    const ast = parse(source, { ecmaVersion: "latest", sourceType: "module" });
    let protectedCases = 0;
    walk(ast, node => {
      if (node.type === "CallExpression" && node.callee.name === "startLocalApi") {
        assert.ok(node.arguments[1]?.properties.some(property => property.key.name === "ipc" && property.value.value === true), file);
      }
      if (node.type !== "TryStatement" || !node.finalizer) return;
      const finalizer = source.slice(node.finalizer.start, node.finalizer.end);
      assert.doesNotMatch(finalizer, /await rm\(root\s*,/u, file + ": outer Native fixture data must use confirmed cleanup");
      if (!finalizer.includes("cleanupNativeApiFixture(")) return;
      protectedCases++;
      assert.ok(node.handler, file + ": preserve the original failure");
      assert.match(source.slice(node.handler.start, node.handler.end), /throw error/u, file);
      let cleanup;
      walk(node.finalizer, child => { if (child.type === "CallExpression" && child.callee.name === "cleanupNativeApiFixture") cleanup = child; });
      assert.ok(cleanup.arguments[0].properties.some(property => property.key.name === "failure"), file);
      assert.doesNotMatch(finalizer, /\.catch\(\(\)\s*=>\s*\{\s*\}\)/u, file + ": do not hide cleanup failures");
    });
    assert.ok(protectedCases > 0, file);
  }
});
