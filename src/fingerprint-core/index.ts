export const fingerprintCoreModule = "Fingerprint Core";

export type FingerprintId = string;
export type FingerprintTemplateId = string;
export type FingerprintStatus = "draft" | "ready" | "archived";
export type FingerprintFieldType = "string" | "number" | "boolean" | "string-list" | "object";
export type DeviceFamily = "desktop" | "android" | "ios";
export type DeviceProfileAvailability = "available" | "future";
export type DeviceProfileOs = "Windows" | "macOS" | "Linux" | "Android" | "iOS";
export type FingerprintSurfaceId =
  | "identity.ua-client-hints"
  | "locale.time"
  | "display.hardware"
  | "graphics.rendering"
  | "font-text.metrics"
  | "media.capabilities"
  | "network.identity"
  | "context.propagation"
  | "automation.indicators";
export type FingerprintSurfaceAcceptanceState = "passed" | "failed" | "unverified" | "config-only" | "planned" | "deferred";
export type FingerprintSurfaceCarrierStrategy = "patch" | "hook" | "inject" | "cdp" | "args" | "proxy" | "config-only" | "diagnostic-only";
export type VisibilityPolicy = "real" | "hidden";
export type NoisePolicy = "off" | "stable";
export type WebGpuPolicy = "disabled" | "report-only";
export type WebRtcPolicy = "default" | "block" | "relay-only";
export type PortGuardPolicy = "off" | "block-localhost";
export type MediaDevicesPolicy = "real" | "empty" | "metadata";
export type SpeechVoicesPolicy = "real" | "empty" | "custom";
export type PermissionPolicyState = "default" | "granted" | "denied" | "prompt";
export type HighSignalApiPolicy = "real" | "hidden" | "diagnostic-only";
export const HIGH_SIGNAL_API_IDS = Object.freeze(["bluetooth", "hid", "serial", "usb"] as const);
export type HighSignalApiId = typeof HIGH_SIGNAL_API_IDS[number];
export type ClientRectsPolicy = "native" | "stable-noise" | "diagnostic-only";

export interface BrowserVersionProfile {
  readonly browserFamily: "chromium";
  readonly majorVersion: number;
  readonly userAgent: string;
  readonly clientHintsPlatform: string;
  readonly clientHintsPlatformVersion?: string;
  readonly clientHintsArchitecture?: "" | "x86" | "arm";
  readonly clientHintsBitness?: "" | "32" | "64";
  readonly clientHintsMobile?: boolean;
  readonly clientHintsBrands?: readonly { readonly brand: string; readonly version: string }[];
}

export function resolveClientHints(schema: FingerprintSchema) {
  const browser = schema.browser;
  return {
    brands: browser.clientHintsBrands?.length ? browser.clientHintsBrands : [
      { brand: "Chromium", version: String(browser.majorVersion) },
      { brand: "Not A(Brand", version: "99" }
    ],
    platform: browser.clientHintsPlatform,
    platformVersion: browser.clientHintsPlatformVersion ?? "",
    architecture: browser.clientHintsArchitecture ?? (/Win|Intel|x86/iu.test(schema.hardware.platform) ? "x86" : ""),
    bitness: browser.clientHintsBitness ?? (/Win64|WOW64|x86_64|x64|Macintosh/iu.test(browser.userAgent) ? "64" : ""),
    mobile: browser.clientHintsMobile ?? false
  };
}

export interface LocaleProfile {
  readonly locale: string;
  readonly languages: readonly string[];
  readonly timezone: string;
}

export interface DisplayProfile {
  // Logical screen dimensions in CSS pixels; content viewport remains native.
  readonly width: number;
  readonly height: number;
  readonly deviceScaleFactor: number;
}

export interface HardwareProfile {
  readonly concurrency: number;
  readonly deviceMemory: number;
  readonly platform: string;
}

export interface GraphicsProfile {
  // GPU driver identity exposed by WEBGL_debug_renderer_info.
  readonly webglVendor: string;
  readonly webglRenderer: string;
  readonly canvasNoiseSeed?: string;
  readonly canvasNoise: NoisePolicy;
  readonly audioNoise: NoisePolicy;
  readonly webgpu: WebGpuPolicy;
}

export interface MediaProfile {
  readonly pluginsEnabled: boolean;
  readonly pdfViewerEnabled: boolean;
  readonly mediaDevicesEnabled: boolean;
  readonly plugins: VisibilityPolicy;
  readonly pdfViewer: VisibilityPolicy;
  readonly mediaDevices: MediaDevicesPolicy;
  readonly speechVoices: SpeechVoicesPolicy;
  readonly highSignalApis: HighSignalApiPolicy;
}

export interface FontTextProfile {
  readonly expectedFamilies: readonly string[];
  readonly clientRects: ClientRectsPolicy;
}

export interface NetworkProfile {
  readonly webRtc: WebRtcPolicy;
  readonly portGuard: PortGuardPolicy;
  readonly portAllowlist: readonly number[];
}

export interface PermissionProfile {
  readonly name: string;
  readonly state: PermissionPolicyState;
  readonly origin?: string;
}

export interface CapabilityProfile {
  readonly permissions: readonly PermissionProfile[];
}

export interface FingerprintSchema {
  readonly browser: BrowserVersionProfile;
  readonly locale: LocaleProfile;
  readonly display: DisplayProfile;
  readonly hardware: HardwareProfile;
  readonly graphics: GraphicsProfile;
  readonly fontText: FontTextProfile;
  readonly media: MediaProfile;
  readonly network: NetworkProfile;
  readonly capabilities: CapabilityProfile;
}

export interface DeviceProfileCatalogEntry {
  readonly id: FingerprintTemplateId;
  readonly label: string;
  readonly availability: DeviceProfileAvailability;
  readonly deviceFamily: DeviceFamily;
  readonly os: DeviceProfileOs;
  readonly browserMajorVersion?: number;
  readonly schema?: FingerprintSchema;
  readonly diagnosticExpectations: readonly string[];
  readonly gates: readonly string[];
}

export interface Fingerprint {
  readonly id: FingerprintId;
  readonly name: string;
  readonly status: FingerprintStatus;
  readonly templateId?: FingerprintTemplateId;
  readonly schemaVersion: 1;
  readonly schema: FingerprintSchema;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateFingerprintInput {
  readonly id: FingerprintId;
  readonly name: string;
  readonly schema?: PartialFingerprintSchema;
  readonly templateId?: FingerprintTemplateId;
  readonly status?: FingerprintStatus;
  readonly now?: Date;
}

export interface GenerateFingerprintFromDeviceProfileInput {
  readonly id: FingerprintId;
  readonly name: string;
  readonly profileId: string;
  readonly catalogEntryId: FingerprintTemplateId;
  readonly schema?: PartialFingerprintSchema;
  readonly salt?: string;
  readonly now?: Date;
}

export interface UpdateFingerprintInput {
  readonly name?: string;
  readonly schema?: PartialFingerprintSchema;
  readonly templateId?: FingerprintTemplateId;
  readonly status?: FingerprintStatus;
  readonly now?: Date;
}

export interface FingerprintRepository {
  readonly create: (fingerprint: Fingerprint) => Promise<void>;
  readonly read: (id: FingerprintId) => Promise<Fingerprint | undefined>;
  readonly update: (fingerprint: Fingerprint) => Promise<void>;
  readonly delete: (id: FingerprintId) => Promise<void>;
}

export interface FingerprintFieldDefinition {
  readonly key: string;
  readonly type: FingerprintFieldType;
  readonly defaultBehavior: string;
  readonly validation: string;
  readonly migrationStrategy: string;
  readonly coherenceRules: readonly string[];
  readonly diagnosticExpectations: readonly string[];
}

export interface FingerprintValidationIssue {
  readonly path: string;
  readonly message: string;
}

export interface FingerprintSurfaceClosureRecord {
  readonly id: FingerprintSurfaceId;
  readonly label: string;
  readonly observableCategory: string;
  readonly schemaPath?: string;
  readonly diagnosticOnlyReason?: string;
  readonly bridgeGroup: string;
  readonly carrierStrategy: readonly FingerprintSurfaceCarrierStrategy[];
  readonly runtimeImpact: string;
  readonly diagnosticsExpectations: readonly string[];
  readonly acceptanceState: FingerprintSurfaceAcceptanceState;
  readonly reopenCondition: string;
}

export type PartialFingerprintSchema = {
  readonly [Group in keyof FingerprintSchema]?: Partial<FingerprintSchema[Group]>;
};

export class FingerprintValidationError extends Error {
  constructor(
    message: string,
    readonly issues: readonly FingerprintValidationIssue[]
  ) {
    super(message);
    this.name = "FingerprintValidationError";
  }
}

export const fingerprintFieldDefinitions: readonly FingerprintFieldDefinition[] = [
  {
    key: "browser.userAgent",
    type: "string",
    defaultBehavior: "Use the template browser family and major version.",
    validation: "Must be non-empty and coherent with browser major version.",
    migrationStrategy: "Recompute from the selected browser template when major version changes.",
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

const defaultSchema: FingerprintSchema = {
  browser: {
    browserFamily: "chromium",
    majorVersion: 126,
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    clientHintsPlatform: "Windows"
  },
  locale: {
    locale: "en-US",
    languages: ["en-US", "en"],
    timezone: "America/Denver"
  },
  display: {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1
  },
  hardware: {
    concurrency: 8,
    deviceMemory: 8,
    platform: "Win32"
  },
  graphics: {
    webglVendor: "Google Inc.",
    webglRenderer: "ANGLE",
    canvasNoise: "stable",
    audioNoise: "off",
    webgpu: "disabled"
  },
  fontText: {
    expectedFamilies: ["Arial", "Calibri", "Consolas", "Segoe UI", "Times New Roman"],
    clientRects: "native"
  },
  media: {
    pluginsEnabled: true,
    pdfViewerEnabled: true,
    mediaDevicesEnabled: true,
    plugins: "real",
    pdfViewer: "real",
    mediaDevices: "real",
    speechVoices: "real",
    highSignalApis: "real"
  },
  network: {
    webRtc: "default",
    portGuard: "off",
    portAllowlist: []
  },
  capabilities: {
    permissions: []
  }
};

const desktopWindowsChromeUsSchema: FingerprintSchema = defaultSchema;

const desktopMacosChromeUsSchema: FingerprintSchema = {
  browser: {
    browserFamily: "chromium",
    majorVersion: 126,
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    clientHintsPlatform: "macOS"
  },
  locale: {
    locale: "en-US",
    languages: ["en-US", "en"],
    timezone: "America/Los_Angeles"
  },
  display: {
    width: 1512,
    height: 982,
    deviceScaleFactor: 2
  },
  hardware: {
    concurrency: 8,
    deviceMemory: 16,
    platform: "MacIntel"
  },
  graphics: {
    webglVendor: "Google Inc. (Apple)",
    webglRenderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)",
    canvasNoise: "stable",
    audioNoise: "off",
    webgpu: "disabled"
  },
  fontText: {
    expectedFamilies: ["Arial", "Helvetica", "Menlo", "SF Pro Text", "Times"],
    clientRects: "native"
  },
  media: {
    pluginsEnabled: true,
    pdfViewerEnabled: true,
    mediaDevicesEnabled: true,
    plugins: "real",
    pdfViewer: "real",
    mediaDevices: "real",
    speechVoices: "real",
    highSignalApis: "real"
  },
  network: {
    webRtc: "default",
    portGuard: "off",
    portAllowlist: []
  },
  capabilities: {
    permissions: []
  }
};

const desktopLinuxChromeUsSchema: FingerprintSchema = {
  browser: {
    browserFamily: "chromium",
    majorVersion: 126,
    userAgent:
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    clientHintsPlatform: "Linux"
  },
  locale: {
    locale: "en-US",
    languages: ["en-US", "en"],
    timezone: "America/Chicago"
  },
  display: {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1
  },
  hardware: {
    concurrency: 8,
    deviceMemory: 8,
    platform: "Linux x86_64"
  },
  graphics: {
    webglVendor: "Google Inc. (Intel)",
    webglRenderer: "ANGLE (Intel, Mesa Intel(R) UHD Graphics, OpenGL)",
    canvasNoise: "stable",
    audioNoise: "off",
    webgpu: "disabled"
  },
  fontText: {
    expectedFamilies: ["Arial", "DejaVu Sans", "Liberation Sans", "Noto Sans", "Ubuntu"],
    clientRects: "native"
  },
  media: {
    pluginsEnabled: true,
    pdfViewerEnabled: true,
    mediaDevicesEnabled: true,
    plugins: "real",
    pdfViewer: "real",
    mediaDevices: "real",
    speechVoices: "real",
    highSignalApis: "real"
  },
  network: {
    webRtc: "default",
    portGuard: "off",
    portAllowlist: []
  },
  capabilities: {
    permissions: []
  }
};

export const deviceProfileCatalog: readonly DeviceProfileCatalogEntry[] = [
  {
    id: "desktop_windows_chrome_us",
    label: "Windows Chrome desktop US",
    availability: "available",
    deviceFamily: "desktop",
    os: "Windows",
    browserMajorVersion: desktopWindowsChromeUsSchema.browser.majorVersion,
    schema: desktopWindowsChromeUsSchema,
    diagnosticExpectations: ["userAgent", "clientHints", "locale", "screen", "hardware", "webgl", "fonts", "media"],
    gates: []
  },
  {
    id: "desktop_macos_chrome_us",
    label: "macOS Chrome desktop US",
    availability: "available",
    deviceFamily: "desktop",
    os: "macOS",
    browserMajorVersion: desktopMacosChromeUsSchema.browser.majorVersion,
    schema: desktopMacosChromeUsSchema,
    diagnosticExpectations: ["userAgent", "clientHints", "locale", "screen", "hardware", "webgl", "fonts", "media"],
    gates: []
  },
  {
    id: "desktop_linux_chrome_us",
    label: "Linux Chrome desktop US",
    availability: "available",
    deviceFamily: "desktop",
    os: "Linux",
    browserMajorVersion: desktopLinuxChromeUsSchema.browser.majorVersion,
    schema: desktopLinuxChromeUsSchema,
    diagnosticExpectations: ["userAgent", "clientHints", "locale", "screen", "hardware", "webgl", "fonts", "media"],
    gates: []
  },
  {
    id: "future_android_chrome",
    label: "Android Chrome future family",
    availability: "future",
    deviceFamily: "android",
    os: "Android",
    diagnosticExpectations: ["mobileViewport", "touch", "deviceScaleFactor", "model", "sensors", "media"],
    gates: ["mobile runtime design", "touch evidence", "sensor evidence", "media behavior evidence"]
  },
  {
    id: "future_ios_webkit",
    label: "iOS WebKit future family",
    availability: "future",
    deviceFamily: "ios",
    os: "iOS",
    diagnosticExpectations: ["mobileViewport", "touch", "deviceScaleFactor", "model", "webkitBehavior", "media"],
    gates: ["webkit runtime design", "touch evidence", "sensor evidence", "media behavior evidence"]
  }
];

export function createFingerprint(input: CreateFingerprintInput): Fingerprint {
  const now = input.now ?? new Date();
  const fingerprint: Fingerprint = {
    id: input.id,
    name: input.name.trim(),
    status: input.status ?? "draft",
    templateId: input.templateId,
    schemaVersion: 1,
    schema: mergeFingerprintSchema(defaultSchema, input.schema),
    createdAt: now,
    updatedAt: now
  };

  assertValidFingerprint(fingerprint);

  return fingerprint;
}

export function generateFingerprintFromDeviceProfile(input: GenerateFingerprintFromDeviceProfileInput): Fingerprint {
  const entry = findDeviceProfileCatalogEntry(input.catalogEntryId);

  if (!entry) {
    throw new FingerprintValidationError("Device profile catalog entry does not exist.", [
      { path: "catalogEntryId", message: "catalog entry must exist" }
    ]);
  }

  if (entry.availability !== "available" || !entry.schema) {
    throw new FingerprintValidationError("Device profile catalog entry is not available.", [
      { path: "catalogEntryId", message: "future device families require runtime design and diagnostics evidence first" }
    ]);
  }

  const schema = mergeFingerprintSchema(stableCatalogSchema(entry, input.profileId, input.salt), input.schema);

  return createFingerprint({
    id: input.id,
    name: input.name,
    templateId: entry.id,
    schema,
    now: input.now
  });
}

export function availableDeviceProfileCatalogEntries(): readonly DeviceProfileCatalogEntry[] {
  return deviceProfileCatalog.filter((entry) => entry.availability === "available");
}

export function findDeviceProfileCatalogEntry(id: FingerprintTemplateId): DeviceProfileCatalogEntry | undefined {
  return deviceProfileCatalog.find((entry) => entry.id === id);
}

export function updateFingerprint(fingerprint: Fingerprint, input: UpdateFingerprintInput): Fingerprint {
  const current = restoreFingerprint(fingerprint);
  const updated: Fingerprint = {
    ...current,
    name: input.name === undefined ? current.name : input.name.trim(),
    status: input.status ?? current.status,
    templateId: input.templateId ?? current.templateId,
    schema: mergeFingerprintSchema(current.schema, input.schema),
    updatedAt: input.now ?? new Date()
  };

  assertValidFingerprint(updated);

  return updated;
}

export function restoreFingerprint(fingerprint: Fingerprint): Fingerprint {
  const media = normalizeMediaPolicies(fingerprint.schema?.media, true);
  if (media === fingerprint.schema?.media) return fingerprint;
  return { ...fingerprint, schema: { ...fingerprint.schema, media: media as MediaProfile } };
}

export function markFingerprintReady(fingerprint: Fingerprint, now = new Date()): Fingerprint {
  return updateFingerprint(fingerprint, { status: "ready", now });
}

export function archiveFingerprint(fingerprint: Fingerprint, now = new Date()): Fingerprint {
  return updateFingerprint(fingerprint, { status: "archived", now });
}

export async function createFingerprintRecord(
  repository: FingerprintRepository,
  input: CreateFingerprintInput
): Promise<Fingerprint> {
  const fingerprint = createFingerprint(input);
  await repository.create(fingerprint);
  return fingerprint;
}

export async function updateFingerprintRecord(
  repository: FingerprintRepository,
  fingerprintId: FingerprintId,
  input: UpdateFingerprintInput
): Promise<Fingerprint> {
  const existing = await repository.read(fingerprintId);

  if (!existing) {
    throw new FingerprintValidationError("Fingerprint does not exist.", [
      { path: "id", message: "fingerprint must exist before update" }
    ]);
  }

  const updated = updateFingerprint(existing, input);
  await repository.update(updated);
  return updated;
}

export async function deleteFingerprintRecord(
  repository: FingerprintRepository,
  fingerprintId: FingerprintId
): Promise<void> {
  await repository.delete(fingerprintId);
}

export function assertValidFingerprint(fingerprint: Fingerprint): void {
  const issues = validateFingerprint(fingerprint);

  if (issues.length > 0) {
    throw new FingerprintValidationError("Fingerprint is invalid.", issues);
  }
}

export function validateFingerprint(fingerprint: Fingerprint): readonly FingerprintValidationIssue[] {
  const issues: FingerprintValidationIssue[] = [];

  requireText(issues, "id", fingerprint.id);
  requireText(issues, "name", fingerprint.name);
  requireOneOf(issues, "status", fingerprint.status, ["draft", "ready", "archived"]);
  if (!validateSchemaShape(issues, fingerprint.schema, false)) return issues;
  requirePositiveInteger(issues, "schema.browser.majorVersion", fingerprint.schema.browser.majorVersion);
  requireText(issues, "schema.browser.userAgent", fingerprint.schema.browser.userAgent);
  requireText(issues, "schema.browser.clientHintsPlatform", fingerprint.schema.browser.clientHintsPlatform);
  validateClientHints(issues, fingerprint.schema.browser);
  requireText(issues, "schema.locale.locale", fingerprint.schema.locale.locale);
  requireStringList(issues, "schema.locale.languages", fingerprint.schema.locale.languages);
  requireText(issues, "schema.locale.timezone", fingerprint.schema.locale.timezone);
  requirePositiveInteger(issues, "schema.display.width", fingerprint.schema.display.width);
  requirePositiveInteger(issues, "schema.display.height", fingerprint.schema.display.height);
  requirePositiveNumber(issues, "schema.display.deviceScaleFactor", fingerprint.schema.display.deviceScaleFactor);
  requirePositiveInteger(issues, "schema.hardware.concurrency", fingerprint.schema.hardware.concurrency);
  requirePositiveNumber(issues, "schema.hardware.deviceMemory", fingerprint.schema.hardware.deviceMemory);
  requireText(issues, "schema.hardware.platform", fingerprint.schema.hardware.platform);
  requireText(issues, "schema.graphics.webglVendor", fingerprint.schema.graphics.webglVendor);
  requireText(issues, "schema.graphics.webglRenderer", fingerprint.schema.graphics.webglRenderer);
  requireOneOf(issues, "schema.graphics.canvasNoise", fingerprint.schema.graphics.canvasNoise, ["off", "stable"]);
  requireOneOf(issues, "schema.graphics.audioNoise", fingerprint.schema.graphics.audioNoise, ["off", "stable"]);
  requireOneOf(issues, "schema.graphics.webgpu", fingerprint.schema.graphics.webgpu, ["disabled", "report-only"]);
  requireStringList(issues, "schema.fontText.expectedFamilies", fingerprint.schema.fontText.expectedFamilies);
  requireOneOf(issues, "schema.fontText.clientRects", fingerprint.schema.fontText.clientRects, ["native", "stable-noise", "diagnostic-only"]);
  requireOneOf(issues, "schema.media.plugins", fingerprint.schema.media.plugins, ["real", "hidden"]);
  requireOneOf(issues, "schema.media.pdfViewer", fingerprint.schema.media.pdfViewer, ["real", "hidden"]);
  for (const { enabled } of mediaBooleanPolicyMappings) {
    if (fingerprint.schema.media[enabled] !== undefined && typeof fingerprint.schema.media[enabled] !== "boolean") {
      issues.push({ path: `schema.media.${enabled}`, message: "must be a boolean" });
    }
  }
  requireOneOf(issues, "schema.media.mediaDevices", fingerprint.schema.media.mediaDevices, ["real", "empty", "metadata"]);
  requireOneOf(issues, "schema.media.speechVoices", fingerprint.schema.media.speechVoices, ["real", "empty", "custom"]);
  requireOneOf(issues, "schema.media.highSignalApis", fingerprint.schema.media.highSignalApis, ["real", "hidden", "diagnostic-only"]);
  requireOneOf(issues, "schema.network.webRtc", fingerprint.schema.network.webRtc, ["default", "block", "relay-only"]);
  requireOneOf(issues, "schema.network.portGuard", fingerprint.schema.network.portGuard, ["off", "block-localhost"]);
  const ports = fingerprint.schema.network.portAllowlist;
  if (!Array.isArray(ports)) {
    issues.push({ path: "schema.network.portAllowlist", message: "must be an array of ports" });
  } else {
    for (const port of ports) {
      if (!Number.isInteger(port) || port <= 0 || port > 65535) {
        issues.push({ path: "schema.network.portAllowlist", message: "ports must be integers from 1 through 65535" });
        break;
      }
    }
  }
  const permissions = fingerprint.schema.capabilities.permissions;
  if (!Array.isArray(permissions)) {
    issues.push({ path: "schema.capabilities.permissions", message: "must be an array of permission records" });
  } else {
    for (const permission of permissions) {
      if (!isSchemaRecord(permission)) {
        issues.push({ path: "schema.capabilities.permissions", message: "must contain permission records" });
        continue;
      }
      requireText(issues, "schema.capabilities.permissions.name", permission.name);
      requireOneOf(issues, "schema.capabilities.permissions.state", permission.state, ["default", "granted", "denied", "prompt"]);
      if (permission.origin !== undefined && (typeof permission.origin !== "string" || !permission.origin.trim())) {
        issues.push({ path: "schema.capabilities.permissions.origin", message: "origin must be non-empty when provided" });
      }
    }
  }

  return issues;
}

function validateClientHints(issues: FingerprintValidationIssue[], browser: BrowserVersionProfile): void {
  if (browser.clientHintsPlatformVersion !== undefined && (typeof browser.clientHintsPlatformVersion !== "string" || !/^(?:\d+(?:\.\d+){0,2})?$/u.test(browser.clientHintsPlatformVersion))) {
    issues.push({ path: "schema.browser.clientHintsPlatformVersion", message: "must be an empty string or a numeric platform version" });
  }
  if (browser.clientHintsArchitecture !== undefined) requireOneOf(issues, "schema.browser.clientHintsArchitecture", browser.clientHintsArchitecture, ["", "x86", "arm"]);
  if (browser.clientHintsBitness !== undefined) requireOneOf(issues, "schema.browser.clientHintsBitness", browser.clientHintsBitness, ["", "32", "64"]);
  if (browser.clientHintsMobile !== undefined && typeof browser.clientHintsMobile !== "boolean") {
    issues.push({ path: "schema.browser.clientHintsMobile", message: "must be a boolean" });
  }
  if (browser.clientHintsBrands !== undefined && (!Array.isArray(browser.clientHintsBrands) || browser.clientHintsBrands.some((item) => !item || typeof item.brand !== "string" || !item.brand.trim() || typeof item.version !== "string" || !item.version.trim()))) {
    issues.push({ path: "schema.browser.clientHintsBrands", message: "must be an array of nonempty brand and version strings" });
  }
}

function mergeFingerprintSchema(
  base: FingerprintSchema,
  override: PartialFingerprintSchema | undefined
): FingerprintSchema {
  if (override === undefined) {
    return base;
  }

  const issues: FingerprintValidationIssue[] = [];
  if (!validateSchemaShape(issues, override, true)) {
    throw new FingerprintValidationError("Fingerprint is invalid.", issues);
  }

  return {
    browser: { ...base?.browser, ...override.browser },
    locale: {
      ...base?.locale,
      ...override.locale,
      languages: override.locale?.languages === undefined ? base?.locale?.languages : override.locale.languages
    },
    display: { ...base?.display, ...override.display },
    hardware: { ...base?.hardware, ...override.hardware },
    graphics: { ...base?.graphics, ...override.graphics },
    fontText: {
      ...base?.fontText,
      ...override.fontText,
      expectedFamilies: override.fontText?.expectedFamilies === undefined ? base?.fontText?.expectedFamilies : override.fontText.expectedFamilies
    },
    media: { ...base?.media, ...normalizeMediaPolicies(override.media) },
    network: {
      ...base?.network,
      ...override.network,
      portAllowlist: override.network?.portAllowlist === undefined ? base?.network?.portAllowlist : override.network.portAllowlist
    },
    capabilities: {
      ...base?.capabilities,
      ...override.capabilities,
      permissions: override.capabilities?.permissions === undefined ? base?.capabilities?.permissions : override.capabilities.permissions
    }
  };
}

function isSchemaRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateSchemaShape(issues: FingerprintValidationIssue[], schema: unknown, partial: boolean): boolean {
  if (!isSchemaRecord(schema)) {
    issues.push({ path: "schema", message: "must be an object" });
    return false;
  }
  let valid = true;
  for (const group of Object.keys(defaultSchema)) {
    if (partial && schema[group] === undefined) continue;
    if (!isSchemaRecord(schema[group])) {
      issues.push({ path: `schema.${group}`, message: "must be an object" });
      valid = false;
    }
  }
  return valid;
}

const mediaBooleanPolicyMappings = [
  { enabled: "pluginsEnabled", policy: "plugins", disabled: "hidden" },
  { enabled: "pdfViewerEnabled", policy: "pdfViewer", disabled: "hidden" },
  { enabled: "mediaDevicesEnabled", policy: "mediaDevices", disabled: "empty" }
] as const;

function normalizeMediaPolicies(media: Partial<MediaProfile> | undefined, defaultWhenMissing = false): Partial<MediaProfile> | undefined {
  if (!media || typeof media !== "object" || Array.isArray(media)) return media;
  let normalized = media;
  for (const { enabled, policy, disabled } of mediaBooleanPolicyMappings) {
    if (Object.hasOwn(media, policy)) continue;
    const value = media[enabled];
    if (value === undefined && !defaultWhenMissing) continue;
    if (value !== undefined && typeof value !== "boolean") continue;
    normalized = { ...normalized, [policy]: value === false ? disabled : "real" };
  }
  return normalized;
}

function stableCatalogSchema(
  entry: DeviceProfileCatalogEntry,
  profileId: string,
  salt: string | undefined
): FingerprintSchema {
  const schema = entry.schema ?? defaultSchema;
  const seed = `${profileId}:${entry.id}:${salt ?? "default"}`;

  return {
    ...schema,
    graphics: {
      ...schema.graphics,
      canvasNoiseSeed: `canvas-${stableNumber(seed, 100000, 999999)}`
    },
    fontText: schema.fontText,
    media: schema.media,
    network: schema.network,
    capabilities: schema.capabilities
  };
}

function stableNumber(seed: string, min: number, max: number): number {
  const range = max - min + 1;
  return min + (hashString(seed) % range);
}

function hashString(value: string): number {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

function requireText(issues: FingerprintValidationIssue[], path: string, value: unknown): void {
  if (typeof value !== "string" || !value.trim()) {
    issues.push({ path, message: "must be a non-empty string" });
  }
}

function requireStringList(issues: FingerprintValidationIssue[], path: string, value: unknown): void {
  if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== "string" || !item.trim())) {
    issues.push({ path, message: "must contain non-empty strings" });
  }
}

function requirePositiveInteger(issues: FingerprintValidationIssue[], path: string, value: number): void {
  if (!Number.isInteger(value) || value <= 0) {
    issues.push({ path, message: "must be a positive integer" });
  }
}

function requirePositiveNumber(issues: FingerprintValidationIssue[], path: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    issues.push({ path, message: "must be a positive number" });
  }
}

function requireOneOf(
  issues: FingerprintValidationIssue[],
  path: string,
  value: unknown,
  allowedValues: readonly string[]
): void {
  if (typeof value !== "string" || !allowedValues.includes(value)) {
    issues.push({ path, message: `must be one of ${allowedValues.join(", ")}` });
  }
}

function surfaceClosure(record: FingerprintSurfaceClosureRecord): FingerprintSurfaceClosureRecord {
  return record;
}
