/** Controlled same-origin work: no external traffic, media permission, or host-setting changes. */
export function installCapacityPage(owner, initialRequestCookie) {
  let database;
  const transaction = (mode, action) => new Promise((resolve, reject) => {
    const tx = database.transaction("state", mode), store = tx.objectStore("state");
    let value; const request = action(store);
    request.onsuccess = () => { value = request.result; };
    tx.oncomplete = () => resolve(value); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error ?? new Error("IDB aborted"));
  });
  window.capacityReady = (async () => {
    database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("capacity-state", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("state");
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    await navigator.serviceWorker.register("/sw.js?owner=" + encodeURIComponent(owner), { scope: "/" });
    await navigator.serviceWorker.ready;
    const local = localStorage.getItem("capacity-owner"), session = sessionStorage.getItem("capacity-owner");
    const indexed = await transaction("readonly", store => store.get("owner"));
    const cache = await caches.open("capacity-owner"), cached = await cache.match("/capacity-owner");
    const workerOwner = await new Promise((resolve, reject) => {
      const channel = new MessageChannel(), timer = setTimeout(() => reject(new Error("Service worker owner timed out")), 3000);
      channel.port1.onmessage = event => { clearTimeout(timer); channel.port1.close(); resolve(event.data); };
      navigator.serviceWorker.getRegistration().then(registration => registration.active.postMessage("owner", [channel.port2])).catch(reject);
    });
    return { owner, local, session, indexed: indexed ? { owner: indexed.owner, revision: indexed.revision, size: indexed.bytes.length, first: indexed.bytes[0], last: indexed.bytes.at(-1) } : null,
      cached: cached ? await cached.text() : null, workerOwner, requestCookie: initialRequestCookie, cookie: document.cookie };
  })();
  window.capacityCycle = async (expectedRevision) => {
    await window.capacityReady;
    if (localStorage.getItem("capacity-owner") !== owner || sessionStorage.getItem("capacity-owner") !== owner)
      throw new Error("Owner storage changed during active workload");
    const previous = await transaction("readonly", store => store.get("owner"));
    if (previous.owner !== owner || previous.revision !== expectedRevision || previous.bytes.length !== 131072 || previous.bytes[0] !== expectedRevision % 251 || previous.bytes.at(-1) !== expectedRevision % 251)
      throw new Error("IndexedDB owner or acknowledged revision changed");
    const cache = await caches.open("capacity-owner");
    if (await (await cache.match("/capacity-owner")).text() !== owner) throw new Error("Cache owner changed");
    const revision = expectedRevision + 1, bytes = new Uint8Array(131072).fill(revision % 251);
    await transaction("readwrite", store => store.put({ owner, revision, bytes }, "owner"));
    await cache.put("/capacity-owner", new Response(owner));
    localStorage.setItem("capacity-payload", owner + ":" + revision + ":" + "x".repeat(32768));
    const canvas = document.createElement("canvas"); canvas.width = 128; canvas.height = 64;
    const context = canvas.getContext("2d");
    for (let index = 0; index < 100; index++) { context.fillStyle = "rgb(" + index + ",80,130)"; context.fillRect(index % 100, index % 50, 19, 11); }
    let canvasHash = 0;
    for (const value of context.getImageData(0, 0, 128, 64).data) canvasHash = (Math.imul(canvasHash, 31) + value) >>> 0;
    const worker = new Worker("/worker.js");
    const workerValue = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Dedicated worker timed out")), 3000);
      worker.onmessage = event => { clearTimeout(timer); resolve(event.data); }; worker.onerror = () => { clearTimeout(timer); reject(new Error("Dedicated worker failed")); };
    }).finally(() => worker.terminate());
    const response = await fetch("/pulse?owner=" + encodeURIComponent(owner), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner, revision, canvasHash }) });
    if (!response.ok) throw new Error("Controlled owner receipt rejected");
    return { owner, revision, canvasHash, worker: workerValue, userAgent: navigator.userAgent, platform: navigator.platform };
  };
  window.capacityInitialize = async (revision) => {
    await window.capacityReady;
    localStorage.setItem("capacity-owner", owner); sessionStorage.setItem("capacity-owner", owner);
    document.cookie = "capacity-script=" + owner + "; Path=/; Max-Age=86400; SameSite=Lax";
    await transaction("readwrite", store => store.put({ owner, revision, bytes: new Uint8Array(131072).fill(revision % 251) }, "owner"));
    await (await caches.open("capacity-owner")).put("/capacity-owner", new Response(owner));
    return true;
  };
}
