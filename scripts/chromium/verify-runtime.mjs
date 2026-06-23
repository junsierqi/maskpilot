import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";

const chromePath = process.argv[2];
if (!chromePath) {
  console.error("Usage: node scripts/chromium/verify-runtime.mjs <chrome.exe>");
  process.exit(2);
}
const verifyCanvasNative = process.argv.includes("--canvas-native");
const verifyCanvasFloat = process.argv.includes("--canvas-float");
const verifyWebGlNative = process.argv.includes("--webgl-native");
const verifyFontsNative = process.argv.includes("--fonts-native");
const verifyWorkerNative = process.argv.includes("--worker-native");

class CdpConnection {
  nextId = 1;
  pending = new Map();

  static async connect(endpoint) {
    const socket = new WebSocket(endpoint);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", () => reject(new Error("CDP WebSocket connection failed.")), { once: true });
    });
    return new CdpConnection(socket);
  }

  constructor(socket) {
    this.socket = socket;
    this.socket.addEventListener("message", (event) => this.handleMessage(String(event.data)));
    this.socket.addEventListener("close", () => {
      for (const { reject } of this.pending.values()) reject(new Error("CDP socket closed."));
      this.pending.clear();
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId;
    this.nextId += 1;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify(payload));
    });
  }

  handleMessage(raw) {
    const message = JSON.parse(raw);
    if (!message.id) return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    if (message.error) {
      pending.reject(new Error(JSON.stringify(message.error)));
    } else {
      pending.resolve(message.result);
    }
  }

  close() {
    this.socket.close();
  }
}

const profileId = "maskpilot_chromium_runtime_verify";
const runtimeRoot = await mkdtemp(join(tmpdir(), "maskpilot-chromium-runtime-"));
const userDataDir = join(runtimeRoot, "user-data");
const runtimeConfigPath = join(runtimeRoot, "runtime-config.json");
const cdpPort = await getFreePort();
const echo = await startEchoServer();

const fingerprint = {
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.6261.112 Safari/537.36 MaskPilotVerify/1.0",
  clientHints: {
    brands: [
      { brand: "MaskPilotBrand", version: "122" },
      { brand: "Chromium", version: "122" },
      { brand: "Not A(Brand", version: "99" }
    ],
    platform: "Windows",
    platformVersion: "10.0.0",
    architecture: "x86",
    bitness: "64",
    mobile: false
  },
  locale: {
    language: "fr-FR",
    languages: ["fr-FR", "fr", "en-US", "en"],
    timezone: "America/New_York"
  },
  hardware: {
    cpuCores: 8,
    memoryGb: 16
  },
  ...((verifyCanvasNative || verifyCanvasFloat) ? {
    canvas: {
      noiseSeed: 2,
      noiseAmplitude: 1
    }
  } : {}),
  ...(verifyFontsNative ? {
    fonts: {
      expectedFamilies: ["Times New Roman"]
    }
  } : {}),
  ...(verifyWebGlNative ? {
    webgl: {
      expectedParameters: {
        MAX_TEXTURE_SIZE: 8192,
        MAX_CUBE_MAP_TEXTURE_SIZE: 4096,
        VENDOR: "MaskPilot WebGL Vendor"
      }
    }
  } : {})
};

await writeFile(runtimeConfigPath, JSON.stringify({
  profileId,
  fingerprint
}, null, 2));

const chrome = spawn(chromePath, [
  `--user-data-dir=${userDataDir}`,
  `--remote-debugging-port=${cdpPort}`,
  `--maskpilot-profile-id=${profileId}`,
  `--maskpilot-runtime-config=${runtimeConfigPath}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-background-networking",
  "--headless=new",
  "--autoplay-policy=no-user-gesture-required",
  ...(verifyCanvasFloat ? ["--enable-blink-features=CanvasFloatingPoint"] : []),
  "about:blank"
], {
  stdio: ["ignore", "ignore", "pipe"],
  windowsHide: true
});

const stderr = [];
chrome.stderr.on("data", (chunk) => stderr.push(chunk.toString("utf8")));

try {
  const endpoint = await waitForCdpEndpoint(cdpPort);
  const cdp = await CdpConnection.connect(endpoint);
  try {
    await cdp.send("Target.createTarget", { url: `${echo.url}headers` });
    const targets = await cdp.send("Target.getTargets");
    const pageTarget = targets.targetInfos.find((target) => target.type === "page" && target.url.includes("/headers"));
    assert.ok(pageTarget, "Expected a page target for /headers.");
    const attached = await cdp.send("Target.attachToTarget", { targetId: pageTarget.targetId, flatten: true });
    const sessionId = attached.sessionId;
    await cdp.send("Runtime.enable", {}, sessionId);
    await waitForDocumentReady(cdp, sessionId);

    const observed = await evaluate(cdp, sessionId, `(async () => {
      const readWebGl = () => {
        const canvas = document.createElement("canvas");
        const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
        if (!gl) return { apiAvailable: false };
        return {
          apiAvailable: true,
          maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
          maxCubeMapTextureSize: gl.getParameter(gl.MAX_CUBE_MAP_TEXTURE_SIZE),
          vendor: gl.getParameter(gl.VENDOR)
        };
      };
      const blobToHash = async (blob) => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let hash = 2166136261;
        for (let index = 0; index < bytes.length; index += 1) {
          hash ^= bytes[index];
          hash = Math.imul(hash, 16777619);
        }
        return hash >>> 0;
      };
      const readCanvas = async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const context = canvas.getContext("2d");
        if (!context) return { apiAvailable: false };
        context.fillStyle = "rgb(0, 0, 0)";
        context.fillRect(0, 0, 1, 1);
        const data = context.getImageData(0, 0, 1, 1).data;
        const toBlobHash = await new Promise((resolve, reject) => {
          canvas.toBlob(async (blob) => {
            if (!blob) {
              reject(new Error("canvas.toBlob returned null"));
              return;
            }
            resolve(await blobToHash(blob));
          }, "image/png");
        });
        let offscreenBlobHash;
        if (typeof OffscreenCanvas !== "undefined") {
          const offscreen = new OffscreenCanvas(1, 1);
          const offscreenContext = offscreen.getContext("2d");
          if (offscreenContext) {
            offscreenContext.fillStyle = "rgb(0, 0, 0)";
            offscreenContext.fillRect(0, 0, 1, 1);
            offscreenBlobHash = await blobToHash(await offscreen.convertToBlob({ type: "image/png" }));
          }
        }
        return {
          apiAvailable: true,
          rgba: [data[0], data[1], data[2], data[3]],
          dataUrlHash: (${hashString.toString()})(canvas.toDataURL("image/png")),
          toBlobHash,
          offscreenBlobHash
        };
      };
      const readCanvasFloat = () => {
        const readFormat = (storageFormat) => {
          const canvas = document.createElement("canvas");
          canvas.width = 1;
          canvas.height = 1;
          const context = canvas.getContext("2d", { colorSpace: "srgb", pixelFormat: storageFormat === "uint8" ? "uint8" : "float16" });
          if (!context) return { apiAvailable: false };
          context.fillStyle = "rgb(0, 0, 0)";
          context.fillRect(0, 0, 1, 1);
          const imageData = context.getImageData(0, 0, 1, 1, { colorSpace: "srgb", storageFormat });
          return {
            apiAvailable: true,
            storageFormat: imageData.storageFormat,
            colorSpace: imageData.colorSpace,
            dataType: imageData.data.constructor.name,
            sample: Array.from(imageData.data.slice(0, 4))
          };
        };

        try {
          return {
            uint16: readFormat("uint16"),
            float32: readFormat("float32")
          };
        } catch (error) {
          return {
            error: error instanceof Error ? error.message : String(error)
          };
        }
      };
      const readFontsNative = () => {
        try {
          const check = (family) => document.fonts.check("12px " + JSON.stringify(family));
          const canvas = document.createElement("canvas");
          const context = canvas.getContext("2d");
          const measure = (family) => {
            context.font = "12px " + JSON.stringify(family);
            return context.measureText("MaskPilot").width;
          };
          return {
            apiAvailable: typeof document.fonts !== "undefined",
            allowedTimesNewRoman: check("Times New Roman"),
            blockedConsolas: check("Consolas"),
            allowedTimesNewRomanWidth: measure("Times New Roman"),
            blockedConsolasWidth: measure("Consolas"),
            fallbackSansSerifWidth: measure("sans-serif"),
            genericMonospaceWidth: measure("monospace")
          };
        } catch (error) {
          return {
            error: error instanceof Error ? error.message : String(error)
          };
        }
      };
      return {
        userAgent: navigator.userAgent,
        language: navigator.language,
        languages: Array.from(navigator.languages || []),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        winterOffset: new Date("2024-01-15T12:00:00Z").getTimezoneOffset(),
        summerOffset: new Date("2024-07-15T12:00:00Z").getTimezoneOffset(),
        userAgentData: navigator.userAgentData ? navigator.userAgentData.toJSON() : undefined,
        highEntropy: navigator.userAgentData ? await navigator.userAgentData.getHighEntropyValues([
          "architecture",
          "bitness",
          "fullVersionList",
          "platformVersion"
        ]) : undefined,
        canvas: await readCanvas(),
        canvasFloat: ${verifyCanvasFloat ? "readCanvasFloat()" : "undefined"},
        fontsNative: ${verifyFontsNative ? "readFontsNative()" : "undefined"},
        webgl: readWebGl()
      };
    })()`);
    const contexts = await evaluate(cdp, sessionId, `(${collectContextScript.toString()})("${echo.url}")`);
    const headers = await evaluate(cdp, sessionId, "JSON.parse(document.body.textContent)");

    assertContext("main", observed);
    assertContext("iframe", contexts.iframe);
    assertContext("worker", contexts.worker);
    if (verifyWebGlNative) {
      assertWebGlContext("main", observed.webgl);
      assertWebGlContext("iframe", contexts.iframe.webgl);
    }
    if (verifyCanvasNative) {
      assertCanvasContext("main", observed.canvas);
      assertCanvasContext("iframe", contexts.iframe.canvas);
    }
    if (verifyCanvasFloat) {
      assertCanvasFloatContext("main", observed.canvasFloat);
    }
    if (verifyFontsNative) {
      assertFontsNativeContext("main", observed.fontsNative);
    }
    let workerNativeContexts;
    if (verifyWorkerNative) {
      console.error("Verifying Service Worker and AudioWorklet native runtime overrides...");
      workerNativeContexts = await evaluate(cdp, sessionId, `(${collectWorkerNativeContextScript.toString()})("${echo.url}")`);
      assertContext("serviceWorker", workerNativeContexts.service);
      if (contexts.sharedWorker && !contexts.sharedWorker.error) {
        assertContext("sharedWorker", contexts.sharedWorker);
      }
      if (workerNativeContexts.worklet && !workerNativeContexts.worklet.error) {
        assertContext("audioWorklet", workerNativeContexts.worklet);
      }
    }
    assert.ok(headers["user-agent"]?.includes("MaskPilotVerify/1.0"), "HTTP User-Agent should use runtime config.");
    assert.ok(headers["accept-language"]?.startsWith("fr-FR,fr"), "HTTP Accept-Language should use runtime config.");
    assert.ok(headers["sec-ch-ua"]?.includes("MaskPilotBrand"), "Sec-CH-UA should include runtime brand.");
    assert.equal(headers["sec-ch-ua-platform"], "\"Windows\"");

    console.log(JSON.stringify({
      status: "ok",
      checks: {
        userAgent: observed.userAgent,
        acceptLanguage: headers["accept-language"],
        secChUa: headers["sec-ch-ua"],
        timezone: observed.timezone,
        winterOffset: observed.winterOffset,
        summerOffset: observed.summerOffset,
        contexts: Object.keys(contexts),
        workerNativeContexts: workerNativeContexts || undefined,
        canvas: verifyCanvasNative ? observed.canvas : undefined,
        canvasFloat: verifyCanvasFloat ? observed.canvasFloat : undefined,
        fontsNative: verifyFontsNative ? observed.fontsNative : undefined,
        webgl: verifyWebGlNative ? observed.webgl : undefined
      }
    }, null, 2));
  } finally {
    cdp.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  console.error(stderr.join("").slice(-2000));
  process.exitCode = 1;
} finally {
  chrome.kill();
  await waitForProcessExit(chrome).catch(() => {});
  await echo.close();
  await rm(runtimeRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
}

async function waitForDocumentReady(cdp, sessionId) {
  for (let index = 0; index < 80; index += 1) {
    const readyState = await evaluate(cdp, sessionId, "document.readyState").catch(() => undefined);
    if (readyState === "complete") {
      return;
    }
    await sleep(250);
  }
  throw new Error("Timed out waiting for document.readyState=complete.");
}

async function evaluate(cdp, sessionId, expression) {
  const result = await withTimeout(cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true
  }, sessionId), 20000, `Runtime.evaluate timed out: ${expression.slice(0, 120)}`);
  if (result.exceptionDetails) {
    throw new Error(`Runtime.evaluate failed: ${JSON.stringify(result.exceptionDetails)}`);
  }
  return result.result.value;
}

async function waitForCdpEndpoint(port) {
  const url = `http://127.0.0.1:${port}/json/version`;
  for (let index = 0; index < 80; index += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        const body = await response.json();
        if (body.webSocketDebuggerUrl) return body.webSocketDebuggerUrl;
      }
    } catch (_) {}
    await sleep(250);
  }
  throw new Error(`Timed out waiting for CDP endpoint on ${port}.`);
}

async function startEchoServer() {
  const port = await getFreePort();
  const server = createServer((request, response) => {
    if (request.url === "/worker.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(`
        self.onmessage = async () => {
          self.postMessage({
            userAgent: navigator.userAgent,
            language: navigator.language,
            languages: Array.from(navigator.languages || []),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            winterOffset: new Date("2024-01-15T12:00:00Z").getTimezoneOffset(),
            summerOffset: new Date("2024-07-15T12:00:00Z").getTimezoneOffset(),
            userAgentData: navigator.userAgentData ? navigator.userAgentData.toJSON() : undefined,
            highEntropy: navigator.userAgentData ? await navigator.userAgentData.getHighEntropyValues([
              "architecture",
              "bitness",
              "fullVersionList",
              "platformVersion"
            ]) : undefined
          });
        };
      `);
      return;
    }
    if (request.url === "/service-worker.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(`
        self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
        self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
        self.addEventListener("message", async (event) => {
          event.ports[0].postMessage(await (${workerContextSnapshot.toString()})());
        });
      `);
      return;
    }
    if (request.url === "/shared-worker.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(`
        self.onconnect = (event) => {
          const port = event.ports[0];
          port.onmessage = async () => {
            port.postMessage(await (${workerContextSnapshot.toString()})());
          };
          port.start();
        };
      `);
      return;
    }
    if (request.url === "/audio-worklet.js") {
      response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      response.end(`
        class MaskPilotVerifyWorklet extends AudioWorkletProcessor {
          constructor() {
            super();
            this.port.postMessage((${workletContextSnapshot.toString()})());
            this.port.onmessage = () => this.port.postMessage((${workletContextSnapshot.toString()})());
          }
          process() {
            return false;
          }
        }
        registerProcessor("maskpilot-verify-worklet", MaskPilotVerifyWorklet);
      `);
      return;
    }
    if (request.url === "/frame") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end("<!doctype html><title>frame</title>");
      return;
    }
    response.writeHead(200, {
      "content-type": "application/json; charset=utf-8",
      "accept-ch": "Sec-CH-UA-Platform-Version, Sec-CH-UA-Arch, Sec-CH-UA-Bitness, Sec-CH-UA-Full-Version-List"
    });
    response.end(JSON.stringify(request.headers));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  };
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Failed to allocate port.")));
        return;
      }
      const port = address.port;
      server.close(() => resolve(port));
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, ms, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms))
  ]);
}

async function workerContextSnapshot() {
  const highEntropyHints = [
    "architecture",
    "bitness",
    "fullVersionList",
    "platformVersion"
  ];
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    language: navigator.language,
    languages: Array.from(navigator.languages || []),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    winterOffset: new Date("2024-01-15T12:00:00Z").getTimezoneOffset(),
    summerOffset: new Date("2024-07-15T12:00:00Z").getTimezoneOffset(),
    userAgentData: navigator.userAgentData ? navigator.userAgentData.toJSON() : undefined,
    highEntropy: navigator.userAgentData ? await navigator.userAgentData.getHighEntropyValues(highEntropyHints) : undefined,
    hardware: {
      cpuCores: navigator.hardwareConcurrency,
      memoryGb: navigator.deviceMemory
    }
  };
}

function workletContextSnapshot() {
  const capabilities = {
    globalScope: globalThis.constructor?.name,
    navigatorAvailable: typeof navigator !== "undefined",
    intlAvailable: typeof Intl !== "undefined",
    dateAvailable: typeof Date !== "undefined"
  };
  if (typeof navigator === "undefined") {
    return {
      error: "AudioWorklet navigator unavailable.",
      capabilities
    };
  }

  return {
    capabilities,
    userAgent: navigator.userAgent,
    language: navigator.language,
    languages: Array.from(navigator.languages || []),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    winterOffset: new Date("2024-01-15T12:00:00Z").getTimezoneOffset(),
    summerOffset: new Date("2024-07-15T12:00:00Z").getTimezoneOffset(),
    hardware: {
      cpuCores: navigator.hardwareConcurrency,
      memoryGb: navigator.deviceMemory
    }
  };
}

async function collectContextScript(baseUrl) {
  const hashString = (value) => {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  };
  const readWebGl = (target) => {
    if (!target.document) return undefined;
    const canvas = target.document.createElement("canvas");
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (!gl) return { apiAvailable: false };
    return {
      apiAvailable: true,
      maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      maxCubeMapTextureSize: gl.getParameter(gl.MAX_CUBE_MAP_TEXTURE_SIZE),
      vendor: gl.getParameter(gl.VENDOR)
    };
  };
  const blobToHash = async (blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let hash = 2166136261;
    for (let index = 0; index < bytes.length; index += 1) {
      hash ^= bytes[index];
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  };
  const readCanvas = async (target) => {
    if (!target.document) return undefined;
    const canvas = target.document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d");
    if (!context) return { apiAvailable: false };
    context.fillStyle = "rgb(0, 0, 0)";
    context.fillRect(0, 0, 1, 1);
    const data = context.getImageData(0, 0, 1, 1).data;
    const toBlobHash = await new Promise((resolve, reject) => {
      canvas.toBlob(async (blob) => {
        if (!blob) {
          reject(new Error("canvas.toBlob returned null"));
          return;
        }
        resolve(await blobToHash(blob));
      }, "image/png");
    });
    let offscreenBlobHash;
    if (typeof target.OffscreenCanvas !== "undefined") {
      const offscreen = new target.OffscreenCanvas(1, 1);
      const offscreenContext = offscreen.getContext("2d");
      if (offscreenContext) {
        offscreenContext.fillStyle = "rgb(0, 0, 0)";
        offscreenContext.fillRect(0, 0, 1, 1);
        offscreenBlobHash = await blobToHash(await offscreen.convertToBlob({ type: "image/png" }));
      }
    }
    return {
      apiAvailable: true,
      rgba: [data[0], data[1], data[2], data[3]],
      dataUrlHash: hashString(canvas.toDataURL("image/png")),
      toBlobHash,
      offscreenBlobHash
    };
  };
  const read = async (target) => ({
    userAgent: target.navigator.userAgent,
    language: target.navigator.language,
    languages: Array.from(target.navigator.languages || []),
    timezone: target.Intl.DateTimeFormat().resolvedOptions().timeZone,
    winterOffset: new target.Date("2024-01-15T12:00:00Z").getTimezoneOffset(),
    summerOffset: new target.Date("2024-07-15T12:00:00Z").getTimezoneOffset(),
    userAgentData: target.navigator.userAgentData ? target.navigator.userAgentData.toJSON() : undefined,
    highEntropy: target.navigator.userAgentData ? await target.navigator.userAgentData.getHighEntropyValues([
      "architecture",
      "bitness",
      "fullVersionList",
      "platformVersion"
    ]) : undefined,
    canvas: await readCanvas(target),
    webgl: readWebGl(target)
  });
  const iframe = document.createElement("iframe");
  iframe.src = `${baseUrl}frame`;
  document.body.appendChild(iframe);
  await new Promise((resolve, reject) => {
    iframe.onload = resolve;
    iframe.onerror = () => reject(new Error("iframe load failed"));
  });
  const worker = new Worker(`${baseUrl}worker.js`);
  const workerResult = await new Promise((resolve, reject) => {
    worker.onmessage = (event) => resolve(event.data);
    worker.onerror = (event) => reject(new Error(event.message || "worker failed"));
    worker.postMessage("read");
  });
  worker.terminate();
  const sharedWorkerResult = await (async () => {
    if (typeof SharedWorker === "undefined") {
      return { error: "SharedWorker API unavailable." };
    }
    const sharedWorker = new SharedWorker(`${baseUrl}shared-worker.js`);
    return await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("shared worker diagnostic timed out")), 3000);
      sharedWorker.port.onmessage = (event) => {
        clearTimeout(timeout);
        resolve(event.data);
      };
      sharedWorker.port.onmessageerror = () => {
        clearTimeout(timeout);
        reject(new Error("shared worker message error"));
      };
      sharedWorker.port.start();
      sharedWorker.port.postMessage("read");
    }).catch((error) => ({
      error: error instanceof Error ? error.message : String(error)
    }));
  })();
  return {
    iframe: await read(iframe.contentWindow),
    worker: workerResult,
    sharedWorker: sharedWorkerResult
  };
}

async function collectWorkerNativeContextScript(baseUrl) {
  const service = await (async () => {
    if (!navigator.serviceWorker) {
      throw new Error("Service Worker API unavailable.");
    }
    const registration = await navigator.serviceWorker.register(`${baseUrl}service-worker.js`, { scope: "./" });
    try {
      if (registration.installing) {
        await new Promise((resolve) => {
          const timeout = setTimeout(resolve, 3000);
          registration.installing.addEventListener("statechange", () => {
            if (registration.installing?.state === "activated") {
              clearTimeout(timeout);
              resolve(undefined);
            }
          });
        });
      }
      const worker = registration.active || registration.waiting || registration.installing || navigator.serviceWorker.controller;
      if (!worker) {
        throw new Error("Service worker did not activate.");
      }
      return await new Promise((resolve, reject) => {
        const channel = new MessageChannel();
        const timeout = setTimeout(() => reject(new Error("Service worker diagnostic timed out.")), 3000);
        channel.port1.onmessage = (event) => {
          clearTimeout(timeout);
          resolve(event.data);
        };
        worker.postMessage({}, [channel.port2]);
      });
    } finally {
      await registration.unregister();
    }
  })();

  const worklet = await (async () => {
    if (typeof AudioContext === "undefined") {
      throw new Error("AudioContext unavailable.");
    }
    const context = new AudioContext();
    try {
      if (!context.audioWorklet?.addModule) {
        throw new Error("AudioWorklet unavailable.");
      }
      await context.audioWorklet.addModule(`${baseUrl}audio-worklet.js`);
      const node = new AudioWorkletNode(context, "maskpilot-verify-worklet");
      node.connect(context.destination);
      await context.resume().catch(() => {});
      return await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("AudioWorklet diagnostic timed out.")), 3000);
        node.port.onmessage = (event) => {
          clearTimeout(timeout);
          resolve(event.data);
        };
        node.onprocessorerror = () => {
          clearTimeout(timeout);
          reject(new Error("AudioWorklet processor error."));
        };
        node.port.postMessage({});
      });
    } finally {
      await context.close().catch(() => {});
    }
  })().catch((error) => ({
    error: error instanceof Error ? error.message : String(error)
  }));

  return { service, worklet };
}

function assertContext(name, observed) {
  assert.equal(observed.userAgent, fingerprint.userAgent, `${name} userAgent`);
  if (observed.platform !== undefined) {
    assert.equal(observed.platform, "Win32", `${name} platform`);
  }
  assert.equal(observed.language, fingerprint.locale.language, `${name} language`);
  assert.deepEqual(observed.languages, fingerprint.locale.languages, `${name} languages`);
  assert.equal(observed.timezone, fingerprint.locale.timezone, `${name} timezone`);
  if (observed.hardware) {
    assert.equal(observed.hardware.cpuCores, fingerprint.hardware.cpuCores, `${name} hardware.cpuCores`);
    assert.equal(observed.hardware.memoryGb, fingerprint.hardware.memoryGb, `${name} hardware.memoryGb`);
  }
  assert.equal(observed.winterOffset, 300, `${name} winterOffset`);
  assert.equal(observed.summerOffset, 240, `${name} summerOffset`);
  if (observed.userAgentData !== undefined) {
    assert.equal(observed.userAgentData?.platform, "Windows", `${name} userAgentData platform`);
    assert.deepEqual(observed.userAgentData?.brands, fingerprint.clientHints.brands, `${name} userAgentData brands`);
    assert.equal(observed.highEntropy?.architecture, "x86", `${name} high entropy architecture`);
    assert.equal(observed.highEntropy?.bitness, "64", `${name} high entropy bitness`);
    assert.equal(observed.highEntropy?.platformVersion, "10.0.0", `${name} high entropy platformVersion`);
    assert.ok(
      observed.highEntropy?.fullVersionList?.some((brand) => brand.brand === "MaskPilotBrand" && brand.version === "122.0.6261.112"),
      `${name} high entropy fullVersionList should include MaskPilotBrand`
    );
  }
}

function assertCanvasContext(name, canvas) {
  assert.equal(canvas?.apiAvailable, true, `${name} Canvas apiAvailable`);
  assert.deepEqual(canvas.rgba, [1, 0, 0, 255], `${name} Canvas RGBA`);
  assert.equal(canvas.dataUrlHash, 121422056, `${name} Canvas dataUrlHash`);
  assert.equal(canvas.toBlobHash, 1513709569, `${name} Canvas toBlobHash`);
  assert.equal(
    canvas.offscreenBlobHash,
    1513709569,
    `${name} Canvas offscreenBlobHash`
  );
}

function assertCanvasFloatContext(name, canvasFloat) {
  assert.equal(canvasFloat?.uint16?.apiAvailable, true, `${name} Canvas uint16 apiAvailable`);
  assert.equal(canvasFloat.uint16.storageFormat, "uint16", `${name} Canvas uint16 storageFormat`);
  assert.equal(canvasFloat.uint16.dataType, "Uint16Array", `${name} Canvas uint16 dataType`);
  assert.deepEqual(canvasFloat.uint16.sample, [257, 0, 0, 65535], `${name} Canvas uint16 sample`);
  assert.equal(canvasFloat?.float32?.apiAvailable, true, `${name} Canvas float32 apiAvailable`);
  assert.equal(canvasFloat.float32.storageFormat, "float32", `${name} Canvas float32 storageFormat`);
  assert.equal(canvasFloat.float32.dataType, "Float32Array", `${name} Canvas float32 dataType`);
  assert.ok(Math.abs(canvasFloat.float32.sample[0] - (1 / 255)) < 0.000001, `${name} Canvas float32 red sample`);
  assert.equal(canvasFloat.float32.sample[1], 0, `${name} Canvas float32 green sample`);
  assert.equal(canvasFloat.float32.sample[2], 0, `${name} Canvas float32 blue sample`);
  assert.equal(canvasFloat.float32.sample[3], 1, `${name} Canvas float32 alpha sample`);
}

function assertFontsNativeContext(name, fontsNative) {
  assert.equal(fontsNative?.apiAvailable, true, `${name} Fonts API available`);
  assert.equal(fontsNative.allowedTimesNewRoman, true, `${name} allowed Times New Roman`);
  assert.equal(typeof fontsNative.allowedTimesNewRomanWidth, "number", `${name} allowed Times New Roman width`);
  assert.equal(typeof fontsNative.blockedConsolasWidth, "number", `${name} blocked Consolas width`);
  assert.equal(
    fontsNative.blockedConsolasWidth,
    fontsNative.fallbackSansSerifWidth,
    `${name} blocked Consolas falls back to sans-serif`
  );
}

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function assertWebGlContext(name, webgl) {
  assert.equal(webgl?.apiAvailable, true, `${name} WebGL apiAvailable`);
  assert.equal(webgl.maxTextureSize, 8192, `${name} MAX_TEXTURE_SIZE`);
  assert.equal(webgl.maxCubeMapTextureSize, 4096, `${name} MAX_CUBE_MAP_TEXTURE_SIZE`);
  assert.equal(webgl.vendor, "MaskPilot WebGL Vendor", `${name} VENDOR`);
}

function waitForProcessExit(process) {
  if (process.exitCode !== null || process.signalCode !== null) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    process.once("exit", resolve);
    setTimeout(resolve, 5000);
  });
}
