import assert from "node:assert/strict";
import { createServer } from "node:http";
import { navigateChromiumFixture } from "./chromium-cdp.mjs";

/** Passive cross-origin permission queries; this fixture never requests a position. */
export async function createPassivePermissionScopeServer() {
  const servers = [], origins = [], reports = [];
  const close = async () => {
    const results = await Promise.allSettled(servers.map(server => Promise.resolve().then(async () => {
      server.closeAllConnections();
      await new Promise((complete, reject) => server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : complete()));
    })));
    const errors = results.filter(result => result.status === "rejected").map(result => result.reason);
    if (errors.length) throw new AggregateError(errors, "Passive permission servers did not close.");
  };
  try {
    for (let index = 0; index < 2; index++) {
      const server = createServer(async (request, response) => {
        if (request.url === "/scope-facts") {
          let body = "";
          for await (const chunk of request) { body += chunk; if (body.length > 2048) { response.writeHead(413); response.end(); return; } }
          try { reports.push(JSON.parse(body)); response.writeHead(204); } catch { response.writeHead(400); }
          response.end(); return;
        }
        response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store", "permissions-policy": "geolocation=*" });
        response.end(`<!doctype html><title>Passive native permission scope</title><script>
          addEventListener('message',event=>{if(event.origin!==${JSON.stringify(origins[0])}||event.data?.command!=='read-controlled-permission')return;
            navigator.permissions.query({name:'geolocation'}).then(value=>fetch('/scope-facts',{method:'POST',body:JSON.stringify({requestId:event.data.requestId,state:value.state,native:value instanceof PermissionStatus})}));
          });</script>`);
      });
      servers.push(server); await new Promise((complete, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", complete); });
      origins.push(`http://127.0.0.1:${server.address().port}`);
    }
    return { origins, reports, close };
  } catch (error) {
    try { await close(); } catch (cleanup) { throw new AggregateError([error, cleanup], "Passive permission setup and release failed."); }
    throw error;
  }
}

export async function preparePassivePermissionScope(page, fixture) {
  await navigateChromiumFixture(page, `${fixture.origins[0]}/parent`);
  await page.evaluate(`new Promise(done=>{const frame=document.createElement('iframe');frame.id='scope-child';frame.allow='geolocation';frame.src=${JSON.stringify(fixture.origins[1] + "/child")};frame.onload=done;document.body.append(frame);})`);
}

export async function readPassivePermissionScope(page, fixture, requestId) {
  await page.evaluate(`document.getElementById('scope-child').contentWindow.postMessage({command:'read-controlled-permission',requestId:${JSON.stringify(requestId)}},${JSON.stringify(fixture.origins[1])})`);
  const deadline = Date.now() + 12000;
  let child;
  while (!(child = fixture.reports.find(row => row.requestId === requestId)) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 40));
  assert.ok(child, "Native child permission query must return."); assert.equal(child.native, true);
  return { parent: await page.evaluate('(async()=> (await navigator.permissions.query({name:"geolocation"})).state)()'), child: child.state };
}

function permissionSnapshot(authorize) {
  return (async () => {
    const pending = navigator.permissions.query({ name: "geolocation" }), status = await pending;
    const notifications = await navigator.permissions.query({ name: "notifications" });
    let receiver, descriptor;
    try { await navigator.permissions.query.call({}, { name: "geolocation" }); } catch (error) { receiver = error.name; }
    try { await navigator.permissions.query({ name: "maskpilot-invalid" }); } catch (error) { descriptor = error.name; }
    const result = { state: status.state, notificationState: notifications.state, secure: isSecureContext, origin: location.origin,
      cookie: document.cookie, storage: localStorage.getItem("permission-state"),
      contracts: { queryPromise: pending instanceof Promise, statusBrand: Object.prototype.toString.call(status) === "[object PermissionStatus]",
        nativeQuery: navigator.permissions.query.toString().includes("[native code]"), receiver: receiver === "TypeError", descriptor: descriptor === "TypeError" } };
    if (authorize && ["granted", "denied"].includes(status.state)) {
      result.authorization = await new Promise(done => navigator.geolocation.getCurrentPosition(
        position => done({ status: "success", latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy,
          nativePosition: Object.prototype.toString.call(position) === "[object GeolocationPosition]" }),
        error => done({ status: "error", code: error.code }), { timeout: 2000, maximumAge: 0 }));
    }
    result.worker = await new Promise(done => {
      const worker = new Worker("/worker.js");
      const timeout = setTimeout(() => { worker.terminate(); done({ error: "timeout" }); }, 3000);
      worker.onmessage = event => { clearTimeout(timeout); worker.terminate(); done(event.data); };
      worker.onerror = () => { clearTimeout(timeout); worker.terminate(); done({ error: "worker failed" }); };
    });
    return result;
  })();
}

export async function createPermissionObservationServer() {
  const reports = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/favicon.ico") { response.writeHead(204); response.end(); return; }
    if (url.pathname === "/report") {
      let body = ""; for await (const chunk of request) { body += chunk; if (body.length > 20000) { response.writeHead(413); response.end(); return; } }
      reports.push(JSON.parse(body)); response.end("ok"); return;
    }
    if (url.pathname === "/facts") { response.writeHead(200, { "Content-Type": "application/json" }); response.end(JSON.stringify(reports.filter(row => row.tag === url.searchParams.get("tag")))); return; }
    if (url.pathname === "/worker.js") {
      response.writeHead(200, { "Content-Type": "text/javascript" });
      response.end(`(async()=>{if(!navigator.permissions){postMessage({notApplicable:'WorkerNavigator.permissions is unavailable'});return;}
        try{const pending=navigator.permissions.query({name:'geolocation'});const value=await pending;
          postMessage({state:value.state,nativeQuery:navigator.permissions.query.toString().includes('[native code]'),queryPromise:pending instanceof Promise});
        }catch(error){postMessage({error:error.name});}})()`); return;
    }
    const tag = url.searchParams.get("tag"), context = url.pathname.slice(1) || "page", authorize = url.searchParams.get("authorize") === "1";
    const query = `?tag=${encodeURIComponent(tag)}`;
    const frames = context === "page" && url.searchParams.get("frames") === "1"
      ? `<iframe allow="geolocation *" src="/same${query}"></iframe><iframe allow="geolocation *" src="http://localhost:${server.address().port}/cross${query}"></iframe>` : "";
    response.writeHead(200, { "Content-Type": "text/html" });
    response.end(`<!doctype html><title>Native permission state</title><button id="popup">Open window</button><script>
      document.getElementById('popup').addEventListener('click',()=>window.open('/popup?tag='+encodeURIComponent(${JSON.stringify(tag)}),'permission-popup'));
      const snapshot=${permissionSnapshot.toString()};const report=async phase=>fetch('/report',{method:'POST',body:JSON.stringify({tag:${JSON.stringify(tag)},context:${JSON.stringify(context)},phase,...await snapshot(${authorize})})});
      report('early');addEventListener('load',()=>report('settled'));</script>${frames}`);
  });
  await new Promise(done => server.listen(0, "0.0.0.0", done));
  return {
    server, reports, origin: `http://127.0.0.1:${server.address().port}`,
    async observed(tag, context = "page", phase = "settled") {
      const deadline = Date.now() + 10000;
      while (!reports.some(row => row.tag === tag && row.context === context && row.phase === phase) && Date.now() < deadline) await new Promise(done => setTimeout(done, 50));
      const row = reports.find(value => value.tag === tag && value.context === context && value.phase === phase);
      assert.ok(row, `${tag} missing ${context}/${phase}`); assert.equal(row.secure, true); assert.ok(Object.values(row.contracts).every(Boolean), JSON.stringify(row.contracts));
      if (row.worker.state !== undefined) { assert.equal(row.worker.nativeQuery, true); assert.equal(row.worker.queryPromise, true); assert.equal(row.worker.state, row.state); }
      else assert.ok(row.worker.notApplicable || row.worker.error === "TypeError", JSON.stringify(row.worker));
      return row;
    },
    async close() { await new Promise(done => server.close(done)); }
  };
}
