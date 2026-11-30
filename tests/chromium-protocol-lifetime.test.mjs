import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { WebSocketServer } from "ws";
import { register } from "tsx/esm/api";
import { connectChromiumWebSocket } from "./helpers/chromium-cdp.mjs";
register();
const {connectChromiumEndpoint,ChromiumCommandError,createChromiumReaderContext}=await import("../src/runtime-adapter/chromium-connection.ts");
const {createChromiumConfigurationCleanup}=await import("../src/runtime-adapter/chromium-process.ts");
const {RuntimeCookieEncodingUnsupportedError}=await import("../src/runtime-adapter/model.ts");

test("only the correlated Native Cookie encoding refusal becomes a safe typed error", async () => {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 }); await once(server, "listening");
  let connection;
  server.on("connection", socket => socket.on("message", bytes => {
    const request = JSON.parse(String(bytes));
    socket.send(JSON.stringify({ id: request.id, error: {
      code: request.params?.fixtureCase === "wrong-code" ? -32603 : -32000,
      message: request.params?.fixtureCase === "private-message" ? "private-cookie-sentinel" : "Cookie encoding cannot be represented losslessly."
    } }));
  }));
  try {
    const origin = new URL(`http://127.0.0.1:${server.address().port}`);
    connection = await connectChromiumEndpoint(origin, `ws://127.0.0.1:${server.address().port}/devtools/browser/encoding`, "browser");
    await assert.rejects(connection.send("Storage.getCookies"), error => error instanceof RuntimeCookieEncodingUnsupportedError
      && error.code === "MP_RUNTIME_COOKIE_ENCODING_UNSUPPORTED");
    for (const [method, params] of [["Runtime.evaluate", {}], ["Storage.getCookies", { fixtureCase: "wrong-code" }], ["Storage.getCookies", { fixtureCase: "private-message" }]]) {
      await assert.rejects(connection.send(method, params), error => error instanceof ChromiumCommandError
        && !JSON.stringify(error).includes("private-cookie-sentinel") && !error.message.includes("private-cookie-sentinel"));
    }
  } finally { connection?.close(); for (const socket of server.clients) socket.terminate(); await new Promise(done => server.close(done)); }
});

function cleanupGate() {
  let resolve, reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

test("fixture transport observer receives the actual socket and observes native transport closure", async () => {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 }); await once(server, "listening");
  let observed, helper;
  server.on("connection", socket => socket.on("message", bytes => {
    const request = JSON.parse(String(bytes));
    socket.send(JSON.stringify({ id: request.id, result: { observedByServer: true } }));
  }));
  try {
    helper = await connectChromiumWebSocket(`ws://127.0.0.1:${server.address().port}/devtools/page/observer`, { observeTransport: socket => { observed = socket; } });
    assert.ok(observed); assert.equal(observed.readyState, 1);
    assert.deepEqual(await helper.send("Runtime.enable"), { observedByServer: true });
    const closed = new Promise(done => observed.addEventListener("close", done, { once: true }));
    for (const socket of server.clients) socket.close();
    await closed;
    await assert.rejects(helper.send("Runtime.enable"), /closed/u);
  } finally { helper?.close(); for (const socket of server.clients) socket.terminate(); await new Promise(done => server.close(done)); }
});

test("concurrent configuration cleanup waits for one actual release and permits a later fresh release", async () => {
  const gate = cleanupGate(), calls = [];
  const cleanup = createChromiumConfigurationCleanup(async id => { calls.push(id); await gate.promise; });
  const first = cleanup("owned"), second = cleanup("owned");
  let completed = 0;
  const outcomes = Promise.all([first, second]).then(() => { completed++; });
  try {
    await Promise.resolve();
    assert.deepEqual(calls, ["owned"], "Native exit and explicit Stop must share one in-flight file release");
    assert.equal(completed, 0, "A pending release cannot acknowledge completion");
  } finally { gate.resolve(); await outcomes; }
  assert.equal(completed, 1);
  await cleanup("owned");
  assert.deepEqual(calls, ["owned", "owned"], "Completed cleanup must not permanently cache an old path snapshot");
});

test("configuration cleanup for an independent session does not wait for another session", { timeout: 5000 }, async () => {
  const gate = cleanupGate(), calls = [];
  const cleanup = createChromiumConfigurationCleanup(async id => { calls.push(id); if (id === "held") await gate.promise; });
  const held = cleanup("held");
  try { await cleanup("independent"); assert.deepEqual(calls, ["held", "independent"]); }
  finally { gate.resolve(); await held; }
});

test("configuration cleanup preserves the actual failure for every waiter and allows a genuine retry", async () => {
  const gate = cleanupGate(), failure = Object.assign(new Error("Owned file is unavailable"), { code: "EPERM" });
  let calls = 0, unavailable = true;
  const cleanup = createChromiumConfigurationCleanup(async () => { calls++; if (unavailable) await gate.promise; });
  const outcomes = Promise.allSettled([cleanup("owned"), cleanup("owned")]);
  try { await Promise.resolve(); assert.equal(calls, 1); }
  finally { gate.reject(failure); }
  const rejected = await outcomes;
  assert.equal(rejected.length, 2);
  for (const result of rejected) { assert.equal(result.status, "rejected"); assert.equal(result.reason, failure); }
  unavailable = false;
  await cleanup("owned");
  assert.equal(calls, 2, "A failed operation must release its slot so retained files can actually be retried");
});

test("synchronous configuration cleanup failures reject normally and do not poison later release", async () => {
  const failure = new Error("Synchronous owned cleanup failure"); let calls = 0;
  const cleanup = createChromiumConfigurationCleanup(() => { if (++calls === 1) throw failure; return Promise.resolve(); });
  let pending;
  assert.doesNotThrow(() => { pending = cleanup("owned"); });
  await assert.rejects(pending, error => error === failure);
  await cleanup("owned");
  assert.equal(calls, 2);
});

test("fixture CDP errors preserve the correlated method without exposing request parameters", async () => {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 }); await once(server, "listening");
  const requests = []; let helper;
  server.on("connection", socket => socket.on("message", bytes => {
    requests.push(JSON.parse(String(bytes)));
    if (requests.length === 2) for (const request of [...requests].reverse()) socket.send(JSON.stringify({ id: request.id, error: { code: -32603, message: "Internal error" } }));
  }));
  try {
    helper = await connectChromiumWebSocket(`ws://127.0.0.1:${server.address().port}/devtools/page/owned`);
    const methods = ["Runtime.evaluate", "Page.navigate"];
    const results = await Promise.allSettled(methods.map(method => helper.send(method, { privateSentinel: "must-not-appear-in-error" })));
    for (const [index, result] of results.entries()) {
      assert.equal(result.status, "rejected"); assert.equal(result.reason.method, methods[index]); assert.equal(result.reason.protocolCode, -32603); assert.equal(result.reason.protocolMessage, "Internal error");
      assert.ok(result.reason.message.startsWith(methods[index] + ":")); assert.ok(!result.reason.message.includes("must-not-appear-in-error"));
      assert.ok(result.reason.stack.includes("chromium-protocol-lifetime.test.mjs"), "The sending callsite remains available for actual native failure diagnosis");
    }
  } finally { helper?.close(); for (const socket of server.clients) socket.terminate(); await new Promise(done => server.close(done)); }
});

for(const kind of ["renderer-crashed","target-detached","child-target-crash","child-session-crash"]){
  test(`protocol lifetime ${kind} preserves cause and endpoint scope`,async()=>{
    const server=new WebSocketServer({host:"127.0.0.1",port:0});await once(server,"listening");
    const origin=new URL(`http://127.0.0.1:${server.address().port}`),target=kind.startsWith("child-")?"browser":"page";
    const endpoint=`ws://127.0.0.1:${server.address().port}/devtools/${target}/owned`;
    server.on("connection",socket=>socket.on("message",data=>{
      const message=JSON.parse(String(data));socket.send(JSON.stringify({...(kind==="child-session-crash"?{sessionId:"child-scope"}:{}),method:(kind==="renderer-crashed"||kind==="child-session-crash")?"Inspector.targetCrashed":kind==="target-detached"?"Inspector.detached":"Target.targetCrashed",params:{reason:"private-native-reason",targetId:"child"}}));
      if(kind==="child-session-crash")socket.send(JSON.stringify({id:message.id,sessionId:"child-scope",result:{wrong:true}}));
      if(kind.startsWith("child-"))socket.send(JSON.stringify({id:message.id,result:{ok:true}}));
    }));
    let connection,helper;
    try{
      connection=await connectChromiumEndpoint(origin,endpoint,target);let events=0;
      connection.on((kind==="renderer-crashed"||kind==="child-session-crash")?"Inspector.targetCrashed":kind==="target-detached"?"Inspector.detached":"Target.targetCrashed",()=>events++);
      if(kind.startsWith("child-")){
        assert.deepEqual(await connection.send("Runtime.evaluate"),{ok:true});assert.equal(connection.isClosed(),false);
        assert.deepEqual(await connection.send("Browser.getVersion"),{ok:true});
        if(kind==="child-session-crash"){
          helper=await connectChromiumWebSocket(endpoint);assert.equal(helper.endpoint,endpoint);assert.deepEqual(await helper.send("Browser.getVersion"),{ok:true});
          await assert.rejects(helper.send("Runtime.evaluate",{},"child-scope"),/renderer crashed/u);
          assert.deepEqual(await helper.send("Browser.getVersion"),{ok:true});
        }
      }else{
        const expected=error=>error instanceof ChromiumCommandError&&error.reason==="context-unavailable"&&error.contextLoss===kind&&!error.message.includes("private-native-reason");
        await assert.rejects(connection.send("Runtime.evaluate"),expected);
        await assert.rejects(connection.send("Runtime.evaluate"),expected);
        helper=await connectChromiumWebSocket(endpoint);assert.equal(helper.endpoint,endpoint);
        await assert.rejects(helper.send("Runtime.evaluate"),/renderer crashed|target was detached/u);
        await assert.rejects(helper.send("Runtime.evaluate"),/renderer crashed|target was detached/u);
      }
      assert.equal(events,kind==="child-session-crash"?0:kind==="child-target-crash"?2:1);
    }finally{connection?.close();helper?.close();for(const socket of server.clients)socket.terminate();await new Promise(done=>server.close(done));}
  });
}

test("read-only context initializes native Inspector and preserves unavailable errors before frame commands",async()=>{
  const calls=[];const connection={send:async(method)=>{calls.push(method);if(method==="Page.getFrameTree")return{frameTree:{frame:{id:"owned-frame"}}};if(method==="Page.createIsolatedWorld")return{executionContextId:17};return{};}};
  assert.equal(await createChromiumReaderContext(connection),17);
  assert.deepEqual(calls,["Inspector.enable","Page.getFrameTree","Page.createIsolatedWorld"]);
  for(const loss of ["renderer-crashed","target-detached"]){
    const error=new ChromiumCommandError("context-unavailable",undefined,loss),attempts=[];
    await assert.rejects(createChromiumReaderContext({send:async(method)=>{attempts.push(method);throw error;}}),actual=>actual===error);
    assert.deepEqual(attempts,["Inspector.enable"]);
  }
  const invalid=[];
  await assert.rejects(createChromiumReaderContext({send:async(method)=>{invalid.push(method);return{};}}),/readable page context is unavailable/u);
  assert.deepEqual(invalid,["Inspector.enable","Page.getFrameTree"]);
});
