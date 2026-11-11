/** Execute native browser APIs against controlled endpoints; no request API is replaced. */
export async function observeLocalPorts(targets, report = () => {}) {
  const result = {
    nativeFetch: Function.prototype.toString.call(fetch).includes("[native code]"),
    webSocketAvailable: typeof WebSocket === "function",
    requests: []
  };
  if (result.webSocketAvailable) result.nativeWebSocket = Function.prototype.toString.call(WebSocket).includes("[native code]");
  report({phase:"before-invalid-fetch"});
  try { await fetch("http://["); } catch (error) { result.invalidFetch = error.name; }
  if (result.webSocketAvailable) {
    try { const socket=new WebSocket("ws://["); socket.close(); result.invalidWebSocket="created"; } catch (error) { result.invalidWebSocket = error.name; }
  }
  report({phase:"invalid-inputs-complete"});
  result.requests = await Promise.all(targets.map(async target => {
    if (!target.url.startsWith("ws")) {
      try {
        const response = await fetch(target.url, { cache: "no-store", signal: AbortSignal.timeout(4000) });
        return { id: target.id, applicable: true, status: response.status, acknowledged: response.ok && (await response.json()).marker === "controlled-local-port" };
      } catch (error) { return { id: target.id, applicable: true, acknowledged: false, error: error.name }; }
    }
    if (!result.webSocketAvailable) return { id: target.id, applicable: false, reason: "Native WebSocket is absent in this context." };
    return new Promise(complete => {
      const socket = new WebSocket(target.url);
      // Chromium may delay repeated failed handshakes by up to five seconds.
      const timeout = setTimeout(() => finish({ acknowledged: false, error: "timeout" }), 8000);
      let settled = false;
      function finish(value) {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        socket.close();
        complete({ id: target.id, applicable: true, ...value });
      }
      socket.onopen = () => socket.send("native-port-payload");
      socket.onmessage = event => finish({ acknowledged: event.data === "ack:native-port-payload" });
      socket.onerror = () => finish({ acknowledged: false, error: "native-error" });
      socket.onclose = () => finish({ acknowledged: false, error: "closed" });
    });
  }));
  return result;
}

export async function observePortContext(context, source, targets, tag) {
  const expression = `(${source})(${JSON.stringify(targets)})`;
  const probeTimeoutMs = 10000;
  if (context === "page") return eval(expression);
  if (context === "popup") {
    const popup = window.open("about:blank", "_blank");
    if (!popup) throw new Error("Controlled native popup unavailable.");
    try { return await popup.eval(expression); } finally { popup.close(); }
  }
  if (context === "iframe") {
    const frame = document.createElement("iframe");
    try {
      const loaded = new Promise(complete => { frame.onload = complete; });
      frame.srcdoc = "<!doctype html><title>Controlled port frame</title>";
      document.body.append(frame);
      await loaded;
      return await frame.contentWindow.eval(expression);
    } finally { frame.remove(); }
  }
  if (context === "service-worker") {
    if (!navigator.serviceWorker) return { applicable: false, reason: "Native ServiceWorker is absent." };
    const registration = await navigator.serviceWorker.register(`/port-service.js?tag=${encodeURIComponent(tag)}`, { scope: `/port-worker-${encodeURIComponent(tag)}/` });
    const worker = registration.installing ?? registration.waiting ?? registration.active;
    if (!worker) throw new Error("Controlled service worker unavailable.");
    try {
      if (worker.state !== "activated") await new Promise((complete, reject) => {
        const timeout = setTimeout(() => reject(new Error("Controlled service worker activation timed out.")), 3000);
        worker.addEventListener("statechange", () => { if (worker.state === "activated") { clearTimeout(timeout); complete(); } });
      });
      const channel = new MessageChannel();
      try {
        return await new Promise((complete, reject) => {
          const timeout = setTimeout(() => reject(new Error("Controlled service worker probe timed out.")), probeTimeoutMs);
          channel.port1.onmessage = event => { clearTimeout(timeout);if(event.data.probeError)reject(new Error("Native port service-worker probe failed: "+JSON.stringify(event.data.probeError)));else complete(event.data.value); };
          worker.postMessage({ targets }, [channel.port2]);
        });
      } finally { channel.port1.close(); channel.port2.close(); }
    } finally { await registration.unregister(); }
  }
  const progress={context,tag,events:[]};globalThis.__maskpilotPortProbe=progress;
  const shared = context === "shared-worker";
  if (typeof (shared ? globalThis.SharedWorker : globalThis.Worker) !== "function") return { applicable: false, reason: "Native worker constructor is absent." };
  const workerExpression=`(${source})(${JSON.stringify(targets)},value=>${shared?"port":"self"}.postMessage({progress:value}))`;
  const script = shared
    ? `onconnect=event=>{const port=event.ports[0];port.onmessage=async()=>{try{port.postMessage({value:await ${workerExpression}});}catch(error){port.postMessage({probeError:{name:error.name,message:error.message,stack:error.stack}});}finally{port.close();close();}};port.start();};`
    : `onmessage=async()=>{try{postMessage({value:await ${workerExpression}});}catch(error){postMessage({probeError:{name:error.name,message:error.message,stack:error.stack}});}finally{close();}};`;
  const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
  const worker = shared ? new SharedWorker(url) : new Worker(url);
  const port = shared ? worker.port : worker;
  try {
    return await new Promise((complete, reject) => {
      const timeout = setTimeout(() => reject(new Error("Controlled worker probe timed out.")), probeTimeoutMs);
      port.onmessage = event => { if(event.data.progress){progress.events.push(event.data.progress);return;}clearTimeout(timeout);if(event.data.probeError)reject(new Error("Native port worker probe failed: "+JSON.stringify(event.data.probeError)));else complete(event.data.value); };
      worker.onerror = () => { clearTimeout(timeout); reject(new Error("Controlled worker probe failed.")); };
      if (shared) port.start();
      port.postMessage("run");
    });
  } finally {
    if (shared) port.close(); else worker.terminate();
    URL.revokeObjectURL(url);
  }
}
