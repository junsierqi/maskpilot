import { CHROMIUM_MOBILE_OBSERVATION_EXPRESSION } from "./chromium-mobile-observation.js";

/** Neutral native-read selection; no fingerprint schema, policy merge or mutation commands. */
export interface RuntimeBrowserObservationRequest {
  readonly fontFamilies?: readonly string[];
  readonly permissionNames?: readonly string[];
  readonly sample?: {
    readonly canvas: { readonly width: number; readonly height: number; readonly rgba: readonly number[] };
    readonly audio: { readonly length: number; readonly sampleRate: number; readonly value: number };
  };
}

function selection(values: readonly string[] | undefined, maximum: number) {
  const unique = Array.isArray(values) ? [...new Set(values)] : [];
  const valid = unique.filter(value => typeof value === "string" && value.trim() && value.length <= 256);
  return { items: valid.slice(0, maximum), requested: unique.length,
    truncated: valid.length !== unique.length || valid.length > maximum || values !== undefined && !Array.isArray(values) };
}

export function chromiumSnapshotExpression(request: RuntimeBrowserObservationRequest = {}, safety: {
  readonly fixedGeolocation?: boolean;
  readonly geolocationPermissions?: readonly (readonly [string, string])[];
} = {}): string {
  const canvas = request.sample?.canvas, audio = request.sample?.audio;
  const valid = canvas && Number.isSafeInteger(canvas.width) && canvas.width > 0 && canvas.width <= 32 &&
    Number.isSafeInteger(canvas.height) && canvas.height > 0 && canvas.height <= 32 && Array.isArray(canvas.rgba) &&
    canvas.rgba.length === 4 && canvas.rgba.every(value => Number.isSafeInteger(value) && value >= 0 && value <= 255) &&
    audio && Number.isSafeInteger(audio.length) && audio.length > 0 && audio.length <= 1024 &&
    Number.isSafeInteger(audio.sampleRate) && audio.sampleRate >= 8000 && audio.sampleRate <= 96000 && Number.isFinite(audio.value) && Math.abs(audio.value) <= 1;
  return `(${reader})(${JSON.stringify({ sample: valid ? request.sample : undefined, fixedGeolocation: safety.fixedGeolocation,
    geolocationPermissions: safety.geolocationPermissions ?? [], fonts: selection(request.fontFamilies, 16),
    permissions: selection(request.permissionNames, 32), workerScript })})`;
}

// A fresh worker keeps private WebGL allocations out of the user's main-thread context quota.
const workerScript = `self.onmessage = async event => {
  const values = {}, unavailable = {}, sample = event.data.sample;
  const hash = bytes => { let value = 2166136261; for (const byte of bytes) value = Math.imul(value ^ byte, 16777619); return (value >>> 0).toString(16).padStart(8, "0"); };
  try {
    values.workerContext = { userAgent: navigator.userAgent, languages: Array.from(navigator.languages), platform: navigator.platform,
      concurrency: navigator.hardwareConcurrency, deviceMemory: navigator.deviceMemory };
  } catch { unavailable.workerContext = "Native owned-worker identity/hardware subset is unavailable."; }
  try {
    const canvas = new OffscreenCanvas(sample.canvas.width, sample.canvas.height), context = canvas.getContext("2d");
    if (!context) throw new Error();
    const image = context.createImageData(canvas.width, canvas.height);
    for (let offset = 0; offset < image.data.length; offset += 4) image.data.set(sample.canvas.rgba, offset);
    context.putImageData(image, 0, 0);
    values.canvas = { sampleHash: hash(context.getImageData(0, 0, canvas.width, canvas.height).data),
      repeatHash: hash(context.getImageData(0, 0, canvas.width, canvas.height).data), scope: "owned-worker" };
  } catch { unavailable.canvas = "Native private worker RGBA canvas readback is unavailable."; }
  values.graphicsConstraints = {};
  let gl;
  try {
    gl = new OffscreenCanvas(1, 1).getContext("webgl", { antialias: false });
    if (!gl) throw new Error();
    values.graphicsConstraints.webgl = { limits: Object.fromEntries(["MAX_TEXTURE_SIZE", "MAX_CUBE_MAP_TEXTURE_SIZE", "MAX_RENDERBUFFER_SIZE"].map(key => [key, gl.getParameter(gl[key])])), extensions: gl.getSupportedExtensions() };
    values.shaderPrecision = [];
    for (const shader of ["VERTEX_SHADER", "FRAGMENT_SHADER"]) for (const format of ["LOW_FLOAT", "MEDIUM_FLOAT", "HIGH_FLOAT", "LOW_INT", "MEDIUM_INT", "HIGH_INT"]) {
      const precision = gl.getShaderPrecisionFormat(gl[shader], gl[format]);
      if (!precision) throw new Error();
      values.shaderPrecision.push({ shader, format, rangeMin: precision.rangeMin, rangeMax: precision.rangeMax, precision: precision.precision });
    }
    const extension = gl.getExtension("WEBGL_debug_renderer_info");
    if (!extension) throw new Error();
    values.webGl = { vendor: gl.getParameter(extension.UNMASKED_VENDOR_WEBGL), renderer: gl.getParameter(extension.UNMASKED_RENDERER_WEBGL), scope: "owned-worker" };
  } catch { unavailable.webGl = "Native worker WebGL or debug renderer information is unavailable under this backend/policy."; }
  finally { try { gl && gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch {} }
  let timer;
  try {
    if (!navigator.gpu) throw new Error();
    const adapter = await Promise.race([navigator.gpu.requestAdapter(), new Promise((_, reject) => { timer = setTimeout(reject, 1000); })]);
    values.webGpu = { adapterAvailable: adapter !== null, scope: "owned-worker" };
    values.graphicsConstraints.webgpu = { adapterAvailable: adapter !== null, ...(adapter ? {
      features: Array.from(adapter.features), limits: Object.fromEntries(["maxTextureDimension1D", "maxTextureDimension2D", "maxTextureDimension3D", "maxTextureArrayLayers", "maxUniformBufferBindingSize", "maxStorageBufferBindingSize", "maxBufferSize"].map(key => [key, adapter.limits[key]]))
    } : {}) };
  } catch { unavailable.webGpu = "Native worker WebGPU requestAdapter is unavailable or exceeded its bounded read."; }
  finally { clearTimeout(timer); }
  self.postMessage({ values, unavailable });
};`;

// This expression runs only in the owned isolated reader world, never in the main world.
const reader = `async request => {
  const values = {}, unavailable = {}, pending = [], cleanup = [];
  const read = (key, getter, reason) => {
    try { const value = getter(); if (value === undefined) throw new Error(); values[key] = value; }
    catch { unavailable[key] = reason || "Native observable is unavailable in this document."; }
  };
  const bounded = async (getter, timeout) => {
    let timer;
    try { return await Promise.race([Promise.resolve().then(getter), new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(), { name: "MaskPilotProbeTimeout" })), timeout); })]); }
    finally { clearTimeout(timer); }
  };
  const readAsync = (key, getter, reason, timeout = 1100) => pending.push(bounded(getter, timeout)
    .then(value => { values[key] = value; }, () => { unavailable[key] = reason; }));
  const hash = bytes => { let value = 2166136261; for (const byte of bytes) value = Math.imul(value ^ byte, 16777619); return (value >>> 0).toString(16).padStart(8, "0"); };
  read("userAgent", () => navigator.userAgent); read("platform", () => navigator.platform);
  read("doNotTrack", () => navigator.doNotTrack);
  read("language", () => navigator.language); read("languages", () => Array.from(navigator.languages));
  read("timezone", () => Intl.DateTimeFormat().resolvedOptions().timeZone);
  read("concurrency", () => navigator.hardwareConcurrency); read("deviceMemory", () => navigator.deviceMemory);
  read("webdriver", () => navigator.webdriver); read("origin", () => globalThis.origin);
  read("optionalHardwareApis", () => Object.fromEntries(["bluetooth", "hid", "serial", "usb"].map(key => [key, key in navigator])));
  read("screen", () => ({ width: screen.width, height: screen.height, deviceScaleFactor: devicePixelRatio }));
  read("mobile", () => ${CHROMIUM_MOBILE_OBSERVATION_EXPRESSION});
  read("viewport", () => ({ innerWidth, innerHeight, outerWidth, outerHeight, deviceScaleFactor: devicePixelRatio }));
  read("clientHintsPlatform", () => navigator.userAgentData?.platform);
  read("clientHintsModelPolicy", () => {
    const policy = document.featurePolicy;
    if (!policy || typeof policy.features !== "function" || !policy.features().includes("ch-ua-model")) return undefined;
    return policy.allowsFeature("ch-ua-model");
  });
  readAsync("clientHints", () => navigator.userAgentData.getHighEntropyValues(["platformVersion", "architecture", "bitness", "uaFullVersion", "fullVersionList", "model"]), "Native Client Hints high entropy values are unavailable in this document.");
  read("plugins", () => Array.from(navigator.plugins, plugin => ({ name: plugin.name, filename: plugin.filename, description: plugin.description })));
  read("pdfViewer", () => navigator.pdfViewerEnabled);
  readAsync("voices", async () => {
    const synthesis = speechSynthesis;
    // Native initialization can deliver normal catalog events; an empty read is not readiness proof.
    await new Promise(complete => setTimeout(complete, 100));
    return synthesis.getVoices().map(voice => ({ name: voice.name, voiceURI: voice.voiceURI, lang: voice.lang, localService: voice.localService, default: voice.default }));
  }, "Native speech voice catalog is unavailable in this document.");
  readAsync("mediaDevices", async () => (await navigator.mediaDevices.enumerateDevices()).map(device => ({ kind: device.kind, deviceId: device.deviceId, groupId: device.groupId, label: device.label })), "Native device enumeration requires an active eligible document and mediaDevices API; it was unavailable or timed out.");
  readAsync("fonts", async () => {
    if (typeof FontFace !== "function" || typeof CSS?.escape !== "function") throw new Error();
    const entries = await Promise.all(request.fonts.items.map(async (family, index) => {
      try { const face = await bounded(() => new FontFace("__maskpilot_probe_" + index, "local(" + CSS.escape(family) + ")").load(), 900); return { family, available: face?.status === "loaded" }; }
      catch (error) { return error?.name === "MaskPilotProbeTimeout" ? { family, unavailable: "Native local font lookup exceeded its bounded read." } : { family, available: false }; }
    }));
    return { entries, requested: request.fonts.requested, truncated: request.fonts.truncated };
  }, "Native local FontFace lookup is unavailable; no fonts or permissions were installed or changed.");
  readAsync("permissions", async () => {
    if (!navigator.permissions) throw new Error();
    const entries = await Promise.all(request.permissions.items.map(async name => {
      try { return { name, state: (await bounded(() => navigator.permissions.query({ name }), 900)).state }; }
      catch { return { name, unavailable: "Native permission query is unsupported or unavailable in this document." }; }
    }));
    return { origin: values.origin, entries, requested: request.permissions.requested, truncated: request.permissions.truncated };
  }, "Native permission queries are unavailable; no permission prompts or grants were requested.");
  unavailable.webRtc = "Routine diagnosis does not create peer connections. Constructor policy and ICE routing require separate controlled active evidence.";
  readAsync("geolocation", async () => {
    const gate = request.fixedGeolocation, permissions = new Map(request.geolocationPermissions), origin = values.origin;
    const override = typeof origin === "string" && permissions.has(origin) ? permissions.get(origin) : permissions.get("*");
    if (gate !== true) return { fixedProvider: gate, skipped: gate === false
      ? "Native location provider is preserved; routine diagnosis does not request physical location."
      : "Native fixed-provider safety gate is unavailable; no location request was made." };
    if (typeof origin !== "string" || !origin) return { fixedProvider: true, skipped: "Native current security origin is unavailable; no authorization or location request was made." };
    if (override !== "granted") return { fixedProvider: true, skipped: "No retained explicit native geolocation grant applies to this origin; no authorization or prompt was requested." };
    if (document.visibilityState !== "visible") return { fixedProvider: true, skipped: "Current document is not visible; native geolocation waits for an eligible visible document, so routine diagnosis skipped the request." };
    const permission = await navigator.permissions.query({ name: "geolocation" });
    if (permission.state !== "granted") return { fixedProvider: true, permissionState: permission.state, skipped: "Native permission is not granted; no location request was made." };
    return new Promise(complete => {
      navigator.geolocation.getCurrentPosition(position => complete({ fixedProvider: true, permissionState: "granted",
        latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy,
        timestamp: position.timestamp, scope: "native-fixed-provider" }), error => complete({ fixedProvider: true, permissionState: "granted", errorCode: error.code }),
        { maximumAge: 0, timeout: 900, enableHighAccuracy: false });
    });
  }, "Native fixed-provider position read is unavailable or timed out; no physical fallback or permission grant was requested.", 1200);
  readAsync("audio", async () => {
    const sample = request.sample.audio, context = new OfflineAudioContext(1, sample.length, sample.sampleRate);
    let source;
    try {
      source = context.createConstantSource(); source.offset.value = sample.value; source.connect(context.destination); source.start(0);
      cleanup.push(() => source.disconnect());
      const buffer = await context.startRendering();
      const digest = () => { const bytes = new DataView(new ArrayBuffer(sample.length * 4)); const data = buffer.getChannelData(0); for (let index = 0; index < data.length; index++) bytes.setFloat32(index * 4, data[index], true); return hash(new Uint8Array(bytes.buffer)); };
      return { sampleHash: digest(), repeatHash: digest() };
    } finally { source?.disconnect(); }
  }, "Native constant-source offline audio read is unavailable or exceeded its bound; no output or capture was opened.");
  pending.push((async () => {
    let worker, url;
    try {
      const result = await bounded(() => new Promise((complete, reject) => {
        url = URL.createObjectURL(new Blob([request.workerScript], { type: "text/javascript" }));
        worker = new Worker(url); worker.onmessage = event => complete(event.data); worker.onerror = () => reject(new Error());
        worker.postMessage({ sample: request.sample });
      }), 1800);
      Object.assign(values, result.values); Object.assign(unavailable, result.unavailable);
    } catch {
      for (const key of ["canvas", "webGl", "webGpu", "workerContext"]) unavailable[key] = "Owned worker probe is unavailable, blocked by document policy, or timed out; no main-thread GPU context was allocated.";
    } finally { worker?.terminate(); if (url) URL.revokeObjectURL(url); }
  })());
  try { await Promise.all(pending); return { values, unavailable }; }
  finally { for (const close of cleanup) { try { close(); } catch {} } }
}`;

export const CHROMIUM_ROOT_GEOMETRY_EXPRESSION = `(() => {
  const root = document.documentElement; if (!root) return undefined;
  const rect = root.getBoundingClientRect(), style = getComputedStyle(root);
  return { rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    eligible: root.tagName === "HTML" && style.transform === "none" && style.zoom === "1" && (!visualViewport || visualViewport.scale === 1) };
})()`;
