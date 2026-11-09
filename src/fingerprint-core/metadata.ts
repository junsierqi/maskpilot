import { type FingerprintFieldDefinition, type FingerprintSurfaceAcceptanceState, type FingerprintSurfaceClosureRecord, type FingerprintSurfaceId, type FingerprintValidationIssue, HIGH_SIGNAL_API_IDS } from "./model.js";
import { requireText } from "./validation.js";

export const fingerprintFieldDefinitions: readonly FingerprintFieldDefinition[] = [
  {
    key: "location",
    type: "object",
    defaultBehavior: "Preserve native location provider and existing permissions.",
    validation: "Mode is native or override; override requires finite WGS84 latitude/longitude and nonnegative horizontal accuracy; native has no coordinates.",
    migrationStrategy: "Restore an omitted supported location group as native without background writes; never promote opaque metadata.",
    coherenceRules: ["capabilities.permissions", "locale.timezone", "network.proxy"],
    diagnosticExpectations: ["native fixed-provider safety gate", "actual W3C positions and errors", "permission, context, watch and lifecycle behavior"]
  },
  {
    key: "browser.userAgent",
    type: "string",
    defaultBehavior: "Use the template browser family and major version.",
    validation: "Must be non-empty; Diagnostics compares the configured major with the observed Chrome/Chromium version token.",
    migrationStrategy: "Preserve explicit user agents; catalog generation owns coherent new defaults.",
    coherenceRules: ["browser.majorVersion", "browser.clientHintsPlatform", "hardware.platform"],
    diagnosticExpectations: ["JavaScript user agent", "request user agent header", "Client Hints"]
  },
  {
    key: "locale.timezone",
    type: "string",
    defaultBehavior: "Use the template locale timezone.",
    validation: "Must be a non-empty IANA timezone identifier.",
    migrationStrategy: "Preserve explicit value; update template defaults only for new fingerprints.",
    coherenceRules: ["locale.locale", "locale.languages"],
    diagnosticExpectations: ["Intl timezone", "Date offset sample"]
  },
  {
    key: "display.deviceScaleFactor",
    type: "number",
    defaultBehavior: "Use the display density from the selected template.",
    validation: "Must be greater than zero.",
    migrationStrategy: "Preserve explicit value across schema migrations.",
    coherenceRules: ["display.width", "display.height"],
    diagnosticExpectations: ["devicePixelRatio", "screen dimensions"]
  },
  {
    key: "graphics.webglRenderer",
    type: "string",
    defaultBehavior: "Use a renderer coherent with the selected browser and platform template.",
    validation: "Must be non-empty.",
    migrationStrategy: "Preserve explicit value unless the selected platform template changes.",
    coherenceRules: ["graphics.webglVendor", "hardware.platform", "browser.browserFamily"],
    diagnosticExpectations: ["WebGL renderer", "WebGL vendor"]
  },
  {
    key: "graphics.canvasNoise",
    type: "string",
    defaultBehavior: "Use stable profile-scoped noise for desktop templates unless disabled by an explicit override.",
    validation: "Must be off or stable.",
    migrationStrategy: "Default old fingerprints to stable and preserve explicit values.",
    coherenceRules: ["graphics.canvasNoiseSeed", "browser.majorVersion"],
    diagnosticExpectations: ["canvas readback hash", "canvas encoding hash"]
  },
  {
    key: "graphics.audioNoise",
    type: "string",
    defaultBehavior: "Use off by default until audio evidence requires profile-scoped perturbation.",
    validation: "Must be off or stable.",
    migrationStrategy: "Default old fingerprints to off and preserve explicit values.",
    coherenceRules: ["browser.majorVersion", "hardware.platform"],
    diagnosticExpectations: ["OfflineAudioContext hash"]
  },
  {
    key: "graphics.webgpu",
    type: "string",
    defaultBehavior: "Use disabled for conservative desktop templates.",
    validation: "Must be disabled or report-only.",
    migrationStrategy: "Default old fingerprints to disabled and preserve explicit values.",
    coherenceRules: ["graphics.webglRenderer", "hardware.platform"],
    diagnosticExpectations: ["WebGPU API presence", "adapter availability"]
  },
  {
    key: "fontText.expectedFamilies",
    type: "string-list",
    defaultBehavior: "Use OS-coherent desktop template families.",
    validation: "Must contain non-empty font family names.",
    migrationStrategy: "Default old fingerprints from the selected device catalog entry.",
    coherenceRules: ["hardware.platform", "locale.locale"],
    diagnosticExpectations: ["font availability", "fallback sample", "text metrics"]
  },
  {
    key: "fontText.clientRects",
    type: "string",
    defaultBehavior: "Use native layout metrics unless an explicit stable-noise policy is selected.",
    validation: "Must be native, stable-noise, or diagnostic-only.",
    migrationStrategy: "Default old fingerprints to native and preserve explicit values.",
    coherenceRules: ["display.deviceScaleFactor", "fontText.expectedFamilies"],
    diagnosticExpectations: ["Element DOMRect", "Range DOMRect"]
  },
  {
    key: "media.plugins",
    type: "string",
    defaultBehavior: "Use native desktop plugin capability unless visibility is explicitly hidden.",
    validation: "Must be real or hidden; provided pluginsEnabled must be boolean.",
    migrationStrategy: "Default missing policy from pluginsEnabled; preserve explicit policy and use real when both fields are absent.",
    coherenceRules: ["media.pdfViewer"],
    diagnosticExpectations: ["navigator.plugins", "MIME types"]
  },
  {
    key: "media.pdfViewer",
    type: "string",
    defaultBehavior: "Use native PDF capability unless visibility is explicitly hidden.",
    validation: "Must be real or hidden; provided pdfViewerEnabled must be boolean.",
    migrationStrategy: "Default missing policy from pdfViewerEnabled; preserve explicit policy and use real when both fields are absent.",
    coherenceRules: ["media.plugins"],
    diagnosticExpectations: ["pdfViewerEnabled", "native PDF navigation"]
  },
  {
    key: "media.mediaDevices",
    type: "string",
    defaultBehavior: "Use real device enumeration for desktop templates.",
    validation: "Must be real, empty, or metadata; provided mediaDevicesEnabled must be boolean.",
    migrationStrategy: "Default missing policy from mediaDevicesEnabled; preserve explicit policy and use real when both fields are absent.",
    coherenceRules: ["media.highSignalApis", "capabilities.permissions"],
    diagnosticExpectations: ["enumerateDevices shape", "permission state"]
  },
  {
    key: "media.highSignalApis",
    type: "string",
    defaultBehavior: "Preserve native Bluetooth, HID, Serial and USB availability unless the profile explicitly hides this optional-device catalog.",
    validation: "Must be real, hidden, or diagnostic-only.",
    migrationStrategy: "Default old fingerprints to real and preserve explicit values.",
    coherenceRules: ["media.mediaDevices", "media.plugins", "media.pdfViewer"],
    diagnosticExpectations: [...HIGH_SIGNAL_API_IDS.map(id => `navigator.${id}`), "native hidden policy result"]
  },
  {
    key: "network.webRtc",
    type: "string",
    defaultBehavior: "Use default network behavior unless the profile selects block or relay-only.",
    validation: "Must be default, block, or relay-only.",
    migrationStrategy: "Default old fingerprints to default and preserve explicit values.",
    coherenceRules: ["network.portGuard"],
    diagnosticExpectations: ["ICE candidate types", "local address exposure"]
  },
  {
    key: "network.portGuard",
    type: "string",
    defaultBehavior: "Use off unless local port scan protection is explicitly selected.",
    validation: "Must be off or block-localhost.",
    migrationStrategy: "Default old fingerprints to off and preserve explicit values.",
    coherenceRules: ["network.portAllowlist"],
    diagnosticExpectations: ["local port probe behavior", "allowlist behavior"]
  },
  {
    key: "capabilities.permissions",
    type: "object",
    defaultBehavior: "Use an empty list until a profile explicitly owns permission expectations.",
    validation: "Each permission needs a name and a default, granted, denied, or prompt state.",
    migrationStrategy: "Default old fingerprints to an empty permission list.",
    coherenceRules: ["locale.timezone", "media.mediaDevices"],
    diagnosticExpectations: ["permissions API state", "browser prompt behavior"]
  }
];

export const fingerprintSurfaceClosures: readonly FingerprintSurfaceClosureRecord[] = [
  surfaceClosure({
    id: "identity.ua-client-hints",
    label: "User agent, Client Hints, browser version, platform",
    observableCategory: "navigator / request headers",
    schemaPath: "schema.browser, schema.hardware.platform",
    bridgeGroup: "Identity Bridge",
    carrierStrategy: ["patch", "hook", "cdp", "args"],
    runtimeImpact: "Runtime Adapter must preserve profile browser version, launch args, header overrides, and script installation order.",
    diagnosticsExpectations: ["navigator.userAgent", "navigator.userAgentData", "request user agent header", "Client Hints"],
    acceptanceState: "passed",
    reopenCondition: "Reopen when browser version or Client Hints behavior changes, or when worker/header observations diverge from the MaskPilot Chromium runtime evidence."
  }),
  surfaceClosure({
    id: "locale.time",
    label: "Locale, languages, timezone, geolocation permission intent",
    observableCategory: "locale / time / location",
    schemaPath: "schema.locale",
    bridgeGroup: "Locale/Time Bridge",
    carrierStrategy: ["patch", "hook", "cdp", "args"],
    runtimeImpact: "Runtime Adapter must apply timezone, language, and permission controls before page observation.",
    diagnosticsExpectations: ["navigator.language", "navigator.languages", "Accept-Language", "Intl timezone", "Date offset"],
    acceptanceState: "passed",
    reopenCondition: "Reopen when Intl, Date, permission, or Accept-Language observations diverge from the MaskPilot Chromium runtime evidence."
  }),
  surfaceClosure({
    id: "display.hardware",
    label: "Screen, viewport, DPR, CPU, memory",
    observableCategory: "screen / hardware",
    schemaPath: "schema.display, schema.hardware",
    bridgeGroup: "Config Bridge",
    carrierStrategy: ["patch", "hook", "cdp", "args"],
    runtimeImpact: "Browser Bridge separates native logical screen metadata from native window and device-scale launch configuration; actual content viewport remains native.",
    diagnosticsExpectations: ["screen dimensions", "viewport dimensions", "devicePixelRatio", "hardwareConcurrency", "deviceMemory"],
    acceptanceState: "unverified",
    reopenCondition: "Native logical screen, device media queries and DPR have bounded page/frame/popup evidence in headless and headful modes. Full display acceptance still requires broader headful window manager and context behavior beyond these native viewport observations and existing CPU/memory evidence."
  }),
  surfaceClosure({
    id: "graphics.rendering",
    label: "WebGL, WebGPU, canvas, audio",
    observableCategory: "graphics / audio",
    schemaPath: "schema.graphics",
    bridgeGroup: "Graphics Bridge",
    carrierStrategy: ["patch", "hook", "diagnostic-only"],
    runtimeImpact: "Runtime Adapter must install graphics hooks early and preserve native patch evidence when available.",
    diagnosticsExpectations: ["WebGL vendor", "WebGL renderer", "WebGL parameters", "WebGPU exposure", "canvas hash", "audio hash"],
    acceptanceState: "unverified",
    reopenCondition: "Bounded native WebGL, Canvas, generated audio buffer/analyser policy and headless WebGPU adapter-policy observations are recorded. General GPU/rendering identity coherence remains unverified; the controlled software backend establishes adapter policy behavior only."
  }),
  surfaceClosure({
    id: "font-text.metrics",
    label: "Fonts, fallback, text metrics, ClientRects",
    observableCategory: "font / layout",
    schemaPath: "schema.fontText",
    bridgeGroup: "Font/Text Bridge",
    carrierStrategy: ["patch", "hook", "diagnostic-only"],
    runtimeImpact: "Runtime Adapter must preserve installed-font reality and text metrics probe context.",
    diagnosticsExpectations: ["font availability", "fallback samples", "text metrics", "Element DOMRect", "Range DOMRect"],
    acceptanceState: "unverified",
    reopenCondition: "Broader font, script, platform, fallback and text-metric coherence remains unverified beyond bounded native geometry and installed Latin-font observations."
  }),
  surfaceClosure({
    id: "media.capabilities",
    label: "Plugins, PDF viewer, media devices, speech, permissions, high-signal APIs",
    observableCategory: "media / capability",
    schemaPath: "schema.media",
    bridgeGroup: "Capability Bridge",
    carrierStrategy: ["patch", "hook", "cdp", "diagnostic-only"],
    runtimeImpact: "Runtime Adapter must apply permission and document-start capability controls before page scripts run.",
    diagnosticsExpectations: ["plugins", "mimeTypes", "pdfViewerEnabled", "mediaDevices", "speech voices", "permissions", "high-signal API presence"],
    acceptanceState: "unverified",
    reopenCondition: "Bounded native speech catalog, plugin/MIME/PDF and empty device enumeration observations are recorded. Controlled camera/microphone permissions additionally govern native requests and decoded video frames under a synthetic single-camera backend. Controlled synthetic input also delivers finite nonzero PCM through native AudioWorklet, with track silence/restoration, live permission snapshots, normal API Stop and recapture evidence. Bluetooth, HID, Serial and USB have bounded native visibility evidence on the configured desktop runtime. Custom device metadata, custom speech, permission prompts, physical media/capture, simultaneous camera sharing, rendered PDF/Desktop workflows, broader optional-device/platform coverage and capability coherence remain unverified."
  }),
  surfaceClosure({
    id: "network.identity",
    label: "WebRTC, proxy consistency, HTTP/TLS/DNS evidence",
    observableCategory: "network",
    diagnosticOnlyReason: "Network transport claims require endpoint-backed evidence before native browser changes are justified.",
    bridgeGroup: "Network Identity Bridge",
    carrierStrategy: ["args", "proxy", "hook", "diagnostic-only"],
    runtimeImpact: "Runtime Adapter must preserve proxy settings, WebRTC policy arguments, and endpoint evidence collection.",
    diagnosticsExpectations: ["ICE candidates", "proxy route evidence", "exit IP", "DNS resolver evidence", "HTTP headers", "TLS/ALPN when available"],
    acceptanceState: "unverified",
    reopenCondition: "Requires endpoint-backed WebRTC, proxy exit, DNS, TLS, QUIC, and HTTP evidence before network identity can pass."
  }),
  surfaceClosure({
    id: "context.propagation",
    label: "Iframe, worker, shared worker, service worker, worklet propagation",
    observableCategory: "context propagation",
    diagnosticOnlyReason: "Some contexts are evidence-gated until runtime or native propagation is proven.",
    bridgeGroup: "Context Propagation Bridge",
    carrierStrategy: ["patch", "inject", "hook", "diagnostic-only"],
    runtimeImpact: "Runtime Adapter must install context propagation payloads early and preserve context-specific evidence labels.",
    diagnosticsExpectations: ["iframe sample", "dedicated worker sample", "shared worker sample", "service worker sample", "worklet capability sample"],
    acceptanceState: "unverified",
    reopenCondition: "Navigator, locale/time and hardware evidence covers applicable contexts, including exposed AudioWorklet time fields. WebGL and Canvas observations cover page, iframe, dedicated/shared workers and applicable service-worker APIs; context-specific display and capability expectations remain unverified. AudioWorklet navigator is not applicable."
  }),
  surfaceClosure({
    id: "automation.indicators",
    label: "Automation indicators and controlled browser actions",
    observableCategory: "automation",
    diagnosticOnlyReason: "Automation side-channel handling is diagnostics-first until a product runtime path is concrete.",
    bridgeGroup: "Capability Bridge",
    carrierStrategy: ["args", "inject", "hook", "diagnostic-only"],
    runtimeImpact: "Runtime Adapter and Automation API must keep Browser Control attached to running MaskPilot profiles only.",
    diagnosticsExpectations: ["navigator.webdriver", "automation-related command line", "browser control audit", "runtime control events"],
    acceptanceState: "unverified",
    reopenCondition: "Current-page native webdriver and conditionally readable command-line flag names are observed without new fingerprint expectations. Broader automation side-channel and controlled-browser evidence still requires acceptance."
  })
];

export function findFingerprintSurfaceClosure(id: FingerprintSurfaceId): FingerprintSurfaceClosureRecord | undefined {
  return fingerprintSurfaceClosures.find((surface) => surface.id === id);
}

export function fingerprintSurfaceClosuresByAcceptance(
  state: FingerprintSurfaceAcceptanceState
): readonly FingerprintSurfaceClosureRecord[] {
  return fingerprintSurfaceClosures.filter((surface) => surface.acceptanceState === state);
}

export function validateFingerprintSurfaceClosures(
  records: readonly FingerprintSurfaceClosureRecord[] = fingerprintSurfaceClosures
): readonly FingerprintValidationIssue[] {
  const issues: FingerprintValidationIssue[] = [];
  const ids = new Set<FingerprintSurfaceId>();

  for (const record of records) {
    if (ids.has(record.id)) {
      issues.push({ path: `surface.${record.id}`, message: "surface id must be unique" });
    }
    ids.add(record.id);

    requireText(issues, `surface.${record.id}.label`, record.label);
    requireText(issues, `surface.${record.id}.bridgeGroup`, record.bridgeGroup);
    requireText(issues, `surface.${record.id}.runtimeImpact`, record.runtimeImpact);
    requireText(issues, `surface.${record.id}.reopenCondition`, record.reopenCondition);

    if (!record.schemaPath && !record.diagnosticOnlyReason) {
      issues.push({ path: `surface.${record.id}.schemaPath`, message: "schema path or diagnostic-only reason is required" });
    }

    if (record.carrierStrategy.length === 0) {
      issues.push({ path: `surface.${record.id}.carrierStrategy`, message: "at least one carrier strategy is required" });
    }

    if (record.diagnosticsExpectations.length === 0) {
      issues.push({ path: `surface.${record.id}.diagnosticsExpectations`, message: "at least one diagnostics expectation is required" });
    }
  }

  return issues;
}

export function surfaceClosure(record: FingerprintSurfaceClosureRecord): FingerprintSurfaceClosureRecord {
  return record;
}
