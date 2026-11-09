import { chromiumPermissionCommands } from "../browser-carriers/index.js";
import type { ChromiumDiagnosticExpectations } from "./chromium-diagnostic-samples.js";
import { createBrowserObservation, type BrowserObservation, type BrowserObservationProbe } from "./index.js";

interface FingerprintObservationInput {
  readonly probe: BrowserObservationProbe;
  readonly values: Readonly<Record<string, unknown>>;
  readonly unavailable: Readonly<Record<string, string>>;
  readonly source: string;
  readonly calibration?: ChromiumDiagnosticExpectations;
}

const fields: Readonly<Record<string, string>> = {
  "locale.geolocation": "geolocation", "display.viewport": "viewport", "graphics.webgl": "webGl", "graphics.canvasNoise": "canvas", "graphics.audioNoise": "audio",
  "graphics.webgpu": "webGpu", "fontText.expectedFamilies": "fonts", "fontText.clientRects": "clientRects",
  "media.plugins": "plugins", "media.pdfViewer": "pdfViewer", "media.mediaDevices": "mediaDevices", "media.speechVoices": "voices",
  "capabilities.permissions": "permissions", "network.portGuard": "origin", "context.propagation": "workerContext"
};

export function fingerprintObservation(input: FingerprintObservationInput): BrowserObservation | undefined {
  const { probe, values, unavailable, calibration } = input;
  const source = input.source;
  const missing = (message: string) => createBrowserObservation(probe, { status: "unverified", evidenceSource: source, message });
  const partial = (actualValue: unknown, message: string) => createBrowserObservation(probe, { actualValue, status: "partial", evidenceSource: source, message });
  const compare = (expectedValue: unknown, actualValue: unknown, message: string, collection = source) =>
    createBrowserObservation({ ...probe, expectedValue }, { actualValue, evidenceSource: collection, message });
  if (probe.requirementId === "runtime.launch") return missing("Launch intent and owned process lifetime belong to carrier/operational evidence; no page heuristic is treated as process proof.");
  if (probe.requirementId === "network.proxy") return missing("Proxy egress, DNS, TLS and QUIC require configured controlled endpoint observations; passive diagnosis sends no unconfigured external traffic.");
  if (probe.requirementId === "network.webRtc") return missing(unavailable.webRtc ?? "Routine diagnosis does not create peer connections. Constructor policy and ICE routing require separate controlled active evidence.");
  if (!Object.hasOwn(fields, probe.requirementId)) return undefined;
  const key = fields[probe.requirementId], actual = values[key];
  if (actual === undefined) return missing(unavailable[key] ?? `Native ${key} observation was not returned by this reader.`);
  const data = record(actual);
  switch (probe.requirementId) {
    case "locale.geolocation": {
      const intent = record(probe.expectedValue);
      if (!data || typeof data.fixedProvider !== "boolean") return missing(typeof data?.skipped === "string" ? data.skipped : "Native fixed-provider safety gate is unavailable.");
      if (intent?.mode === "native") return data.fixedProvider
        ? compare({ fixedProvider: false }, { fixedProvider: true }, "Running native fixed-provider mode differs from the current saved native-provider intent.")
        : partial(actual, "Native provider mode is preserved. Routine diagnosis does not request physical location or establish physical coordinates.");
      if (intent?.mode !== "override") return missing("Location expectation is unsupported.");
      if (!data.fixedProvider) return compare({ fixedProvider: true }, { fixedProvider: false }, "Running native provider mode differs from the current saved fixed-provider intent; no physical location request was made.");
      if (typeof data.skipped === "string") return partial(data, data.skipped);
      if (!["latitude", "longitude", "accuracy", "timestamp"].every(key => finite(data[key])) || Number(data.timestamp) <= 0) return missing("Native W3C position was not returned; permission, context or provider availability requires separate controlled evidence.");
      return compare({ latitude: intent.latitude, longitude: intent.longitude, accuracy: intent.accuracy },
        { latitude: data.latitude, longitude: data.longitude, accuracy: data.accuracy },
        "Actual native W3C position under a fixed-provider gate and retained explicit permission. Physical location, other origins and motion are not established.");
    }
    case "display.viewport":
      if (!data || !["innerWidth", "innerHeight", "outerWidth", "outerHeight", "deviceScaleFactor"].every(name => finite(data[name]))) return missing("Native viewport/window measurements are incomplete.");
      return partial(data, "Current native viewport/window values are observed. Initial window intent does not freeze the content viewport or user resizing.");
    case "graphics.webgl":
      if (!data || typeof data.vendor !== "string" || typeof data.renderer !== "string") return missing("Native worker WebGL identity was not returned as strings.");
      return compare(probe.expectedValue, { vendor: data.vendor, renderer: data.renderer }, "Native unmasked WebGL identity from a private owned worker; no main-thread GPU context was allocated.", source + "; owned worker WebGL");
    case "graphics.canvasNoise":
    case "graphics.audioNoise": {
      const expected = probe.requirementId === "graphics.canvasNoise" ? calibration?.canvasHash : calibration?.audioHash;
      if (!["off", "stable"].includes(String(record(probe.expectedValue)?.policy))) return missing("Noise expectation is unsupported by this calibrated diagnostic.");
      if (!expected) return missing("Fixed native sample expectation is unavailable for this execution plan.");
      if (!data || !digest(data.sampleHash) || !digest(data.repeatHash)) return missing("Native fixed-sample readback is incomplete.");
      return compare({ sampleHash: expected, repeatHash: expected }, { sampleHash: data.sampleHash, repeatHash: data.repeatHash },
        probe.requirementId === "graphics.canvasNoise" ? "Fixed private worker RGBA readback and repeatability compared with the configured native sample; no page canvas content was read."
          : "Fixed constant-source offline PCM and repeatability compared with the configured native sample; no audio output or capture was opened.", source + (key === "canvas" ? "; owned worker RGBA sample" : "; private offline PCM sample"));
    }
    case "graphics.webgpu":
      if (!data || typeof data.adapterAvailable !== "boolean") return missing("Native worker adapter availability was not returned.");
      if (probe.expectedValue === "disabled") return compare({ adapterAvailable: false }, { adapterAvailable: data.adapterAvailable }, "Native owned-worker requestAdapter availability is compared with disabled policy; this does not identify physical GPU hardware.", source + "; owned worker WebGPU");
      if (probe.expectedValue !== "report-only") return missing("WebGPU expectation is unsupported by this diagnostic.");
      return partial({ adapterAvailable: data.adapterAvailable }, "Native owned-worker adapter availability is observed; report-only does not force a usable adapter or override its identity.");
    case "fontText.expectedFamilies": return fontObservation(input, data);
    case "fontText.clientRects": return geometryObservation(input, data);
    case "media.plugins":
    case "media.mediaDevices":
    case "media.speechVoices": {
      if (!Array.isArray(actual)) return missing("Native catalog was not returned as an array.");
      const valid = actual.every(value => {
        const item = record(value); if (!item) return false;
        if (key === "plugins") return ["name", "filename", "description"].every(name => typeof item[name] === "string");
        if (key === "voices") return ["name", "voiceURI", "lang"].every(name => typeof item[name] === "string") && typeof item.localService === "boolean" && typeof item.default === "boolean";
        return ["audioinput", "audiooutput", "videoinput"].includes(String(item.kind)) && ["deviceId", "groupId", "label"].every(name => typeof item[name] === "string");
      });
      if (!valid) return missing("Native catalog entries are malformed; their contents are not treated as valid capability evidence.");
      const hidden = probe.requirementId === "media.plugins" ? "hidden" : "empty";
      if (key === "voices" && probe.expectedValue === "empty" && actual.length === 0) return partial(actual,
        "The current native voice list is empty. Native catalog loading is asynchronous; this alone does not establish configured filtering or absence of backend voices.");
      if (probe.expectedValue === hidden) return compare([], actual, "Current native catalog is compared with the configured empty/hidden policy; no physical device or playback claim is made.");
      if (probe.expectedValue === "real") return partial(actual, "Current native catalog is observed under its existing permissions/backend; real mode does not fabricate devices, voices or plugins.");
      return createBrowserObservation(probe, { actualValue: actual, status: "unverified", evidenceSource: source,
        message: "This custom catalog mode lacks a complete owned payload/execution contract; native catalog facts do not establish its implementation." });
    }
    case "media.pdfViewer":
      if (typeof actual !== "boolean") return missing("Native PDF viewer exposure is unavailable.");
      if (probe.expectedValue === "hidden") return compare(false, actual, "Native PDF viewer exposure is compared with effective hidden policy.");
      return probe.expectedValue === "real" ? partial(actual, "Native PDF preference is observed; real mode preserves existing native availability.") : missing("PDF viewer expectation is unsupported.");
    case "capabilities.permissions": return permissionObservation(input, data);
    case "network.portGuard":
      return typeof actual === "string" ? partial({ currentOrigin: actual }, "Current document origin only. Allowed/denied port enforcement requires controlled endpoints and is not inferred from page existence.") : missing("Current native origin is unavailable; no port probe was sent.");
    case "context.propagation": {
      const intent = record(probe.expectedValue);
      if (!data || typeof data.userAgent !== "string" || typeof data.platform !== "string" || !Array.isArray(data.languages) || !data.languages.every(value => typeof value === "string") || !finite(data.concurrency)) return missing("Native owned-worker fingerprint subset is incomplete.");
      const matches = data.userAgent === intent?.identity && JSON.stringify(data.languages) === JSON.stringify(intent?.locale) &&
        data.platform === values.platform && data.concurrency === values.concurrency && data.deviceMemory === values.deviceMemory;
      return { ...createBrowserObservation(probe, { actualValue: { scope: "owned-dedicated-worker", ...data }, status: matches ? "partial" : "failed", evidenceSource: source + "; private trusted worker fingerprint",
        message: matches ? "Owned dedicated-worker UA/language/platform/hardware subset matches the planned/parent observations. Frames, popups, shared/service and user-owned workers are not sampled by this passive comparison."
          : "Owned dedicated-worker fingerprint subset differs from the planned UA/languages or native parent platform/hardware. This is not a complete cross-context census." }), comparison: matches ? "provided" : "mismatch" };
    }
  }
}

function fontObservation(input: FingerprintObservationInput, data: Record<string, unknown> | undefined): BrowserObservation {
  const { probe, source } = input;
  const expected = Array.isArray(probe.expectedValue) && probe.expectedValue.every(name => typeof name === "string") ? [...new Set(probe.expectedValue)] : undefined;
  const entries = Array.isArray(data?.entries) ? data.entries.map(record) : undefined;
  if (!expected || !entries || entries.some(entry => !entry || typeof entry.family !== "string" || typeof entry.available !== "boolean" && typeof entry.unavailable !== "string")) {
    return createBrowserObservation(probe, { status: "unverified", evidenceSource: source, message: "Native configured local-font samples are unavailable or malformed." });
  }
  const accessible = entries.filter(entry => entry!.available === true).map(entry => entry!.family);
  const missing = entries.some(entry => entry!.available === false);
  const incomplete = data?.truncated === true || entries.some(entry => entry!.unavailable) || expected.some(name => !entries.some(entry => entry!.family === name));
  if (incomplete && !missing) return createBrowserObservation(probe, { actualValue: entries, status: "partial", evidenceSource: source,
    message: "Only the bounded available local-font samples were observed; truncated or timed-out families are not passed." });
  return createBrowserObservation({ ...probe, expectedValue: expected }, { actualValue: accessible, evidenceSource: source,
    message: "Configured local family accessibility is compared through native FontFace lookup, without installing fonts or changing document fonts; complete physical font identity is not established." });
}

function geometryObservation(input: FingerprintObservationInput, data: Record<string, unknown> | undefined): BrowserObservation {
  const { probe, source, calibration } = input, rect = record(data?.rect), baseline = record(data?.baseline);
  if (!rect || !["x", "y", "width", "height"].every(key => finite(rect[key]))) return createBrowserObservation(probe, { status: "unverified", evidenceSource: source, message: "Current native public root geometry is unavailable." });
  if (!baseline || !calibration || !["x", "y", "width", "height"].every(key => finite(baseline[key]))) return createBrowserObservation(probe, {
    actualValue: { rect }, status: "partial", evidenceSource: source,
    message: typeof data?.reason === "string" ? data.reason : "Current public geometry is observed without a stable independent native box baseline." });
  const policy = record(probe.expectedValue)?.policy;
  if (!["native", "stable-noise", "diagnostic-only"].includes(String(policy))) return createBrowserObservation(probe, { status: "unverified", evidenceSource: source, message: "Rectangle expectation is unsupported." });
  const scale = calibration.clientRectsScale;
  const expected = { x: Number(baseline.x) * scale.x, y: Number(baseline.y) * scale.y, width: Number(baseline.width) * scale.x, height: Number(baseline.height) * scale.y };
  const matches = Object.entries(expected).every(([key, value]) => Math.abs(Number(rect[key]) - value) <= 0.0000001 + Math.abs(value) * 0.000000001);
  return { ...createBrowserObservation({ ...probe, expectedValue: expected }, { actualValue: rect, evidenceSource: source + "; stable native inspector box calibration",
    status: matches ? "passed" : "failed", message: "Current stable HTML-root geometry is compared with native box data and configured axis factors. Other DOM/Range layouts and physical font identity require separate evidence." }), comparison: matches ? "match" : "mismatch" };
}

function permissionObservation(input: FingerprintObservationInput, data: Record<string, unknown> | undefined): BrowserObservation {
  const { probe, source } = input;
  const entries = Array.isArray(data?.entries) ? data.entries.map(record) : undefined;
  if (!data || typeof data.origin !== "string" || !entries || entries.some(entry => !entry || typeof entry.name !== "string" || typeof entry.unavailable !== "string" && !["granted", "denied", "prompt"].includes(String(entry.state)))) return createBrowserObservation(probe, { status: "unverified", evidenceSource: source, message: "Native current-origin permission states are unavailable." });
  let commands: ReturnType<typeof chromiumPermissionCommands>;
  try { commands = chromiumPermissionCommands(probe.expectedValue); }
  catch { return createBrowserObservation(probe, { status: "unverified", evidenceSource: source, message: "Permission expectations are invalid for native comparison." }); }
  const applicable = new Map<string, string>();
  for (const command of commands.filter(command => command.origin === undefined)) applicable.set(command.permission.name, command.setting);
  for (const command of commands.filter(command => command.origin === data.origin)) applicable.set(command.permission.name, command.setting);
  const expected = Object.fromEntries(applicable), actual: Record<string, string> = {};
  let missing = data.truncated === true, mismatch = false;
  for (const [name, state] of applicable) {
    const observed = entries.find(entry => entry!.name === name)?.state;
    if (!["granted", "denied", "prompt"].includes(String(observed))) { missing = true; continue; }
    actual[name] = String(observed); if (observed !== state) mismatch = true;
  }
  if (!applicable.size || !mismatch && (missing || commands.some(command => command.origin !== undefined && command.origin !== data.origin))) return createBrowserObservation(probe, {
    actualValue: { origin: data.origin, entries }, status: "partial", evidenceSource: source,
    message: "Current-origin states are observed without prompts/grants. Default, other-origin, unsupported or truncated expectations are not treated as verified overrides." });
  return createBrowserObservation({ ...probe, expectedValue: expected }, { actualValue: actual, evidenceSource: source,
    message: "Applicable explicit permission states are compared at the current native origin, without requesting authorization or changing permission choices." });
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
function finite(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value); }
function digest(value: unknown): value is string { return typeof value === "string" && /^[a-f0-9]{8}$/u.test(value); }
