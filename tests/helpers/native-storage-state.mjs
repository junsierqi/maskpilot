export async function writeSiteState(owner) {
  window.storageWriteProgress = ["begin"];
  localStorage.setItem("isolation-owner", owner); sessionStorage.setItem("isolation-owner", owner);
  document.cookie = `script-owner=${owner}; Path=/; Max-Age=86400; SameSite=Lax`;
  window.storageWriteProgress.push("dom-storage-and-cookie");
  const db = await new Promise((done, reject) => {
    const request = indexedDB.open("isolation-owner", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("state");
    request.onsuccess = () => done(request.result); request.onerror = () => reject(request.error);
  });
  try {
    await new Promise((done, reject) => {
      const transaction = db.transaction("state", "readwrite");
      transaction.oncomplete = done; transaction.onabort = transaction.onerror = () => reject(transaction.error);
      transaction.objectStore("state").put({ owner, bytes: new Uint8Array([0, 127, 255]) }, "owner");
    });
  } finally { db.close(); }
  window.storageWriteProgress.push("indexedDB-transaction-complete");
  const cache = await caches.open("isolation-owner"); await cache.put("/cached-owner", new Response(owner));
  window.storageWriteProgress.push("cacheStorage-put-complete");
  await navigator.serviceWorker.register(`/sw.js?owner=${encodeURIComponent(owner)}`, { scope: "/" });
  await navigator.serviceWorker.ready;
  window.storageWriteProgress.push("serviceWorker-ready");
  return true;
}

export async function readSiteState() {
  const databaseNames = (await indexedDB.databases()).map(database => database.name);
  let indexed = null;
  if (databaseNames.includes("isolation-owner")) {
    const db = await new Promise((done, reject) => {
      const request = indexedDB.open("isolation-owner"); request.onsuccess = () => done(request.result); request.onerror = () => reject(request.error);
    });
    try {
      indexed = await new Promise((done, reject) => {
        const transaction = db.transaction("state", "readonly"), request = transaction.objectStore("state").get("owner");
        transaction.oncomplete = () => done({ owner: request.result.owner, bytes: Array.from(request.result.bytes) });
        transaction.onabort = transaction.onerror = () => reject(transaction.error);
      });
    } finally { db.close(); }
  }
  const cacheNames = await caches.keys(); let cached = null;
  if (cacheNames.includes("isolation-owner")) { const response = await (await caches.open("isolation-owner")).match("/cached-owner"); cached = response ? await response.text() : null; }
  const registration = await navigator.serviceWorker.getRegistration("/"); let worker = null;
  if (registration?.active) {
    worker = await new Promise((done, reject) => {
      const channel = new MessageChannel();
      const release = () => { clearTimeout(timer); channel.port1.close(); channel.port2.close(); };
      const timer = setTimeout(() => { release(); reject(new Error("Native service worker did not acknowledge its owner.")); }, 5000);
      channel.port1.onmessage = event => { const value = event.data; release(); done(value); };
      registration.active.postMessage("read-owner", [channel.port2]);
    });
  }
  return { local: localStorage.getItem("isolation-owner"), session: sessionStorage.getItem("isolation-owner"), indexed, cached, worker,
    documentCookie: document.cookie, requestCookie: window.requestCookie };
}
