import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { once } from "node:events";
import { WebSocketServer } from "ws";
import { connectChromiumWebSocket } from "./helpers/chromium-cdp.mjs";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { nativeHistogramCount } from "./helpers/native-histogram-observation.mjs";

test("native counter observation accepts explicit absence and rejects transport or malformed evidence", async () => {
  const name = "MaskPilot.Geolocation.Request";
  const connection = result => ({ send: async (method, params) => {
    assert.equal(method, "Browser.getHistogram"); assert.deepEqual(params, { name, delta: false });
    if (result instanceof Error) throw result; return result;
  } });
  assert.equal(await nativeHistogramCount(connection({ histogram: { count: 7 } }), name), 7);
  const protocolError = (fields = {}) => Object.assign(new Error("Correlated native protocol response"), {
    method: "Browser.getHistogram", protocolCode: -32602, protocolMessage: `Cannot find histogram: ${name}`, ...fields
  });
  assert.equal(await nativeHistogramCount(connection(protocolError()), name), 0);
  for (const error of [new Error("CDP diagnostic timed out"), new Error("Product Chromium closed the diagnostic connection."),
    new Error(JSON.stringify({ code: -32602, message: `Cannot find histogram: ${name}` })),
    protocolError({ protocolCode: -32000 }), protocolError({ method: "Runtime.evaluate" }),
    protocolError({ protocolMessage: undefined }), protocolError({ protocolMessage: "Cannot find histogram: Other.Counter" })]) {
    await assert.rejects(nativeHistogramCount(connection(error), name), observed => observed === error);
  }
  for (const result of [undefined, {}, { histogram: {} }, ...[null, -1, 0.5, Number.MAX_SAFE_INTEGER + 1].map(count => ({ histogram: { count } }))]) {
    await assert.rejects(nativeHistogramCount(connection(result), name), /well-formed/);
  }
});

test("fixture native counter reader composes correlated CDP errors without treating failures as absence", async () => {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 }); await once(server, "listening");
  const name = "MaskPilot.Geolocation.Request", requests = [], replies = [
    { error: { code: -32602, message: `Cannot find histogram: ${name}` } },
    { error: { code: -32000, message: `Cannot find histogram: ${name}` } },
    { error: { code: -32602, message: "Cannot find histogram: Other.Counter" } },
    { result: { histogram: { count: 7 } } }, { result: { histogram: { count: 0.5 } } }, null
  ];
  server.on("connection", socket => socket.on("message", bytes => {
    const request = JSON.parse(String(bytes)); requests.push(request); const response = replies.shift();
    if (response === null) socket.close(); else socket.send(JSON.stringify({ id: request.id, ...response }));
  }));
  let connection;
  try {
    connection = await connectChromiumWebSocket(`ws://127.0.0.1:${server.address().port}/devtools/browser/counter-fixture`);
    assert.equal(await nativeHistogramCount(connection, name), 0);
    await assert.rejects(nativeHistogramCount(connection, name), error => error.protocolCode === -32000 && error.method === "Browser.getHistogram");
    await assert.rejects(nativeHistogramCount(connection, name), error => error.protocolMessage === "Cannot find histogram: Other.Counter");
    assert.equal(await nativeHistogramCount(connection, name), 7);
    await assert.rejects(nativeHistogramCount(connection, name), /well-formed/);
    await assert.rejects(nativeHistogramCount(connection, name), /closed the diagnostic connection/);
    assert.equal(replies.length, 0); assert.equal(requests.length, 6);
    assert.ok(requests.every(request => request.method === "Browser.getHistogram" && request.params.name === name && request.params.delta === false));
  } finally {
    connection?.close(); for (const socket of server.clients) socket.terminate(); await new Promise(done => server.close(done));
  }
});

test("fixed location Core contract preserves native defaults, validates boundaries and never repairs explicit invalid data implicitly", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint,updateFingerprint,deserializeFingerprint,serializeFingerprint,validateFingerprint,FingerprintValidationError,fingerprintSchemaMetadataFields} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {buildChromiumRuntimeConfiguration} from "./src/browser-carriers/chromium-runtime-config.ts";
    const base=createFingerprint({id:"location",name:"Location"});assert.deepEqual(base.schema.location,{mode:"native"});
    const old=structuredClone(serializeFingerprint(base));delete old.schema.location;
    assert.deepEqual(deserializeFingerprint(old).schema.location,{mode:"native"});assert.equal(Object.hasOwn(old.schema,"location"),false);
    for(const location of [null,[],false,3,"invalid",{mode:"invalid"},{mode:"override"},{mode:"native",latitude:0},
      ...["latitude","longitude","accuracy"].flatMap(key=>[null,false,"0",{},NaN,Infinity,-Infinity].map(value=>({mode:"override",latitude:0,longitude:0,accuracy:0,[key]:value}))),
      {mode:"override",latitude:90.01,longitude:0,accuracy:0},{mode:"override",latitude:-90.01,longitude:0,accuracy:0},
      {mode:"override",latitude:0,longitude:180.01,accuracy:0},{mode:"override",latitude:0,longitude:-180.01,accuracy:0},{mode:"override",latitude:0,longitude:0,accuracy:-0.001}]) {
      assert.throws(()=>updateFingerprint(base,{schema:{location}}),error=>error instanceof FingerprintValidationError&&error.issues.some(issue=>issue.path.startsWith("schema.location")));
    }
    for(const [latitude,longitude,accuracy]of [[0,0,0],[90,180,0],[-90,-180,0.125],[-33.865143,151.2099,12.5]]) {
      const configured=updateFingerprint(base,{schema:{location:{mode:"override",latitude,longitude,accuracy}}});
      assert.deepEqual(configured.schema.location,{mode:"override",latitude,longitude,accuracy});assert.deepEqual(fingerprintSchemaMetadataFields(configured.schema),[]);
      const plan=createExecutionPlan({profileId:"profile",fingerprint:configured,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      assert.deepEqual(plan.requirements.find(row=>row.id==="locale.geolocation").expectedValue,configured.schema.location);
      assert.deepEqual(buildChromiumRuntimeConfiguration(plan).fingerprint.location,configured.schema.location);
      assert.deepEqual(updateFingerprint(configured,{schema:{location:{mode:"native"}}}).schema.location,{mode:"native"});
      assert.equal(updateFingerprint(configured,{schema:{location:{accuracy:1}}}).schema.location.latitude,latitude);
      assert.throws(()=>updateFingerprint(configured,{schema:{location:{mode:"native",latitude:0}}}),FingerprintValidationError);
    }
    for(const location of [null,[],false,{mode:"override",latitude:0}]) {
      const invalid={...base,schema:{...base.schema,location}};
      assert.ok(validateFingerprint(invalid).length);assert.throws(()=>updateFingerprint(invalid,{name:"Unrelated"}),FingerprintValidationError);
      assert.deepEqual(updateFingerprint(invalid,{schema:{location:{mode:"native"}}}).schema.location,{mode:"native"});
    }
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});

test("passive location reads require a native fixed gate and acknowledged grant; Diagnostics keeps skipped and mismatched facts distinct", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";import vm from "node:vm";
    import {chromiumSnapshotExpression} from "./src/runtime-adapter/browser-snapshot-probes.ts";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {observationsFromBrowserSnapshot} from "./src/diagnostics-center/browser-evidence.ts";
    let calls=0,queries=0;
    const scope={setTimeout,clearTimeout,URL,Blob,origin:"https://example.test",document:{visibilityState:"visible"},location:{origin:"https://example.test"},navigator:{permissions:{query:async()=>{queries++;return {state:"granted"};}},geolocation:{getCurrentPosition:success=>{calls++;success({coords:{latitude:1.25,longitude:-2.5,accuracy:0},timestamp:Date.now()});}}}};
    const grant=[["https://example.test","granted"]],read=async safety=>(await vm.runInNewContext(chromiumSnapshotExpression({},safety),scope)).values.geolocation;
    for(const safety of [{},{fixedGeolocation:false,geolocationPermissions:grant},{fixedGeolocation:true},{fixedGeolocation:true,geolocationPermissions:[["https://other.test","granted"]]},{fixedGeolocation:true,geolocationPermissions:[["*","granted"],["https://example.test","denied"]]}]) {
      const result=await read(safety);assert.equal(typeof result.skipped,"string");assert.equal(calls,0);assert.equal(queries,0);
    }
    const position=await read({fixedGeolocation:true,geolocationPermissions:grant});assert.equal(calls,1);assert.equal(queries,1);assert.equal(position.latitude,1.25);
    scope.document.visibilityState="hidden";assert.match((await read({fixedGeolocation:true,geolocationPermissions:grant})).skipped,/not visible/);assert.equal(calls,1);assert.equal(queries,1);scope.document.visibilityState="visible";
    scope.location.origin="null";assert.equal((await read({fixedGeolocation:true,geolocationPermissions:grant})).latitude,1.25);assert.equal(calls,2);assert.equal(queries,2);
    delete scope.origin;assert.match((await read({fixedGeolocation:true,geolocationPermissions:[["*","granted"]]})).skipped,/security origin is unavailable/);assert.equal(calls,2);assert.equal(queries,2);
    Object.defineProperty(scope,"origin",{configurable:true,get(){throw Error("Unavailable native origin")}});
    assert.match((await read({fixedGeolocation:true,geolocationPermissions:[["*","granted"]]})).skipped,/security origin is unavailable/);assert.equal(calls,2);assert.equal(queries,2);
    Object.defineProperty(scope,"origin",{configurable:true,writable:true,value:"https://example.test"});
    const fp=createFingerprint({id:"location",name:"Location",schema:{location:{mode:"override",latitude:1.25,longitude:-2.5,accuracy:0}}});
    const plan=mode=>createExecutionPlan({profileId:"profile",fingerprint:mode?createFingerprint({id:"native",name:"Native"}):fp,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
    const observe=(value,mode=false,world="isolated-reader")=>observationsFromBrowserSnapshot(plan(mode),{profileId:"profile",sessionId:"session",planId:"running",collectedAt:new Date().toISOString(),world,values:{geolocation:value},unavailable:{}}).find(row=>row.requirementId==="locale.geolocation");
    assert.equal(observe(position).status,"passed");assert.equal(observe({...position,latitude:2}).status,"failed");
    assert.equal(observe({fixedProvider:false,skipped:"Native preserved"}).status,"failed");
    assert.equal(observe({fixedProvider:true,skipped:"No retained grant"}).status,"partial");
    assert.equal(observe({skipped:"No native gate"}).status,"unverified");assert.equal(observe(position,false,"main").status,"unverified");
    assert.equal(observe(position,true).status,"failed");assert.equal(observe({fixedProvider:false},true).status,"partial");
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});

test("actual location API preserves bytes for rejected inputs and historical reads, coordinates survive atomic writes and restart", { timeout: 60000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-location-contract-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-location-contract-"));
  let a, b;
  try {
    a = await startLocalApi(root); b = await startLocalApi(root);
    const path = join(root, "persistence", "fingerprints.json"), endpoint = "/v1/fingerprints/fingerprint-1";
    const read = async api => { const response = await api.request("/v1/fingerprints"); assert.equal(response.status, 200); return response.body.fingerprints.find(row => row.id === "fingerprint-1"); };
    const stored = JSON.parse(await readFile(path, "utf8")); delete stored.find(row => row.id === "fingerprint-1").data.schema.location;
    const historical = Buffer.from(JSON.stringify(stored)); await writeFile(path, historical);
    assert.deepEqual((await read(a)).schema.location, { mode: "native" }); assert.deepEqual(await readFile(path), historical);
    assert.equal((await a.request(endpoint, { method: "PATCH", body: { fingerprint: { schema: { location: {} } } } })).status, 200);
    for (const location of [null, [], false, { mode: "other" }, { mode: "override" }, { mode: "native", latitude: 1 }, { mode: "override", latitude: 91, longitude: 0, accuracy: 0 }, { mode: "override", latitude: 0, longitude: -181, accuracy: 0 }, { mode: "override", latitude: 0, longitude: 0, accuracy: -1 }, { mode: "override", latitude: "private-coordinate", longitude: 0, accuracy: 0 }]) {
      const bytes = await readFile(path), rejected = await a.request(endpoint, { method: "PATCH", body: { fingerprint: { schema: { location } } } });
      assert.equal(rejected.status, 400, JSON.stringify(rejected.body)); assert.match(rejected.body.error.details.field, /^schema.location/);
      assert.equal(JSON.stringify(rejected.body).includes("private-coordinate"), false); assert.deepEqual(await readFile(path), bytes);
    }
    const location = { mode: "override", latitude: -33.865143, longitude: 151.2099, accuracy: 12.5 };
    const results = await Promise.all([
      a.request(endpoint, { method: "PATCH", body: { fingerprint: { schema: { location } } } }),
      b.request(endpoint, { method: "PATCH", body: { fingerprint: { schema: { display: { width: 1440 } } } } })
    ]); assert.deepEqual(results.map(row => row.status), [200, 200]);
    const saved = await read(a); assert.deepEqual(saved.schema.location, location); assert.equal(saved.schema.display.width, 1440);
    const bytes = await readFile(path);
    assert.equal((await a.request(endpoint, { method: "PATCH", token: null, body: { fingerprint: { schema: { location: { mode: "native" } } } } })).status, 401);
    assert.deepEqual(await readFile(path), bytes);
    await a.stop(); a = await startLocalApi(root); assert.deepEqual((await read(a)).schema.location, location);
    assert.equal((await a.request(endpoint, { method: "PATCH", body: { fingerprint: { schema: { location: { mode: "native" } } } } })).status, 200);
    assert.deepEqual((await read(b)).schema.location, { mode: "native" });
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Fingerprint/Core/persistence", nativeBrowserOrDesktopProven: false, historicalReadNoWrite: true, rejectedBytesPreserved: true, atomicAndRestart: true, nativeReset: true }));
  } finally {
    await b?.stop(); await a?.stop(); assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-location-contract-"));
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});
