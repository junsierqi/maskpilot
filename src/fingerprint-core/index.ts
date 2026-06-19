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
export type FingerprintSurfaceAcceptanceState = "closed" | "partial" | "diagnostic-only" | "config-only" | "planned" | "deferred";
export type FingerprintSurfaceCarrierStrategy = "patch" | "hook" | "inject" | "cdp" | "args" | "proxy" | "config-only" | "diagnostic-only";

export interface BrowserVersionProfile {
  readonly browserFamily: "chromium";
  readonly majorVersion: number;
  readonly userAgent: string;
  readonly clientHintsPlatform: string;
}

export interface LocaleProfile {
  readonly locale: string;
  readonly languages: readonly string[];
  readonly timezone: string;
}

export interface DisplayProfile {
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
  readonly webglVendor: string;
  readonly webglRenderer: string;
  readonly canvasNoiseSeed?: string;
}

export interface MediaProfile {
  readonly pluginsEnabled: boolean;
  readonly pdfViewerEnabled: boolean;
  readonly mediaDevicesEnabled: boolean;
}

export interface FingerprintSchema {
  readonly browser: BrowserVersionProfile;
  readonly locale: LocaleProfile;
  readonly display: DisplayProfile;
  readonly hardware: HardwareProfile;
  readonly graphics: GraphicsProfile;
  readonly media: MediaProfile;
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
    acceptanceState: "partial",
    reopenCondition: "Reopen when browser version or Client Hints behavior changes, or when worker/header observations diverge."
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
    acceptanceState: "partial",
    reopenCondition: "Reopen when Intl, Date, permission, or header observations diverge from the profile."
  }),
  surfaceClosure({
    id: "display.hardware",
    label: "Screen, viewport, DPR, CPU, memory",
    observableCategory: "screen / hardware",
    schemaPath: "schema.display, schema.hardware",
    bridgeGroup: "Config Bridge",
    carrierStrategy: ["hook", "cdp", "args"],
    runtimeImpact: "Runtime Adapter must keep launch window configuration and runtime script payload coherent.",
    diagnosticsExpectations: ["screen dimensions", "viewport dimensions", "devicePixelRatio", "hardwareConcurrency", "deviceMemory"],
    acceptanceState: "partial",
    reopenCondition: "Reopen when headful window manager behavior or worker hardware observations diverge."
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
    acceptanceState: "partial",
    reopenCondition: "Reopen when new graphics paths bypass runtime hooks or native patch evidence is missing for a promised behavior."
  }),
  surfaceClosure({
    id: "font-text.metrics",
    label: "Fonts, fallback, text metrics, ClientRects",
    observableCategory: "font / layout",
    schemaPath: "future schema.fontText",
    bridgeGroup: "Font/Text Bridge",
    carrierStrategy: ["patch", "hook", "diagnostic-only"],
    runtimeImpact: "Runtime Adapter must preserve installed-font reality and text metrics probe context.",
    diagnosticsExpectations: ["font availability", "fallback samples", "text metrics", "Element DOMRect", "Range DOMRect"],
    acceptanceState: "planned",
    reopenCondition: "Reopen when OS fallback or layout engine evidence contradicts configured expectations."
  }),
  surfaceClosure({
    id: "media.capabilities",
    label: "Plugins, PDF viewer, media devices, speech, permissions, high-signal APIs",
    observableCategory: "media / capability",
    schemaPath: "schema.media",
    bridgeGroup: "Capability Bridge",
    carrierStrategy: ["hook", "cdp", "diagnostic-only"],
    runtimeImpact: "Runtime Adapter must apply permission and document-start capability controls before page scripts run.",
    diagnosticsExpectations: ["plugins", "mimeTypes", "pdfViewerEnabled", "mediaDevices", "speech voices", "permissions", "high-signal API presence"],
    acceptanceState: "partial",
    reopenCondition: "Reopen when real-device passthrough or hidden policy behavior diverges from diagnostics."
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
    acceptanceState: "diagnostic-only",
    reopenCondition: "Reopen only when endpoint evidence proves a browser-owned leak that proxy-layer controls cannot solve."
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
    acceptanceState: "partial",
    reopenCondition: "Reopen when a browser context observes values that differ from the main page expectation."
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
    acceptanceState: "diagnostic-only",
    reopenCondition: "Reopen when product runtime diagnostics detect an automation side channel not explained by the current adapter."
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
    webglRenderer: "ANGLE"
  },
  media: {
    pluginsEnabled: true,
    pdfViewerEnabled: true,
    mediaDevicesEnabled: true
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
    webglRenderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)"
  },
  media: {
    pluginsEnabled: true,
    pdfViewerEnabled: true,
    mediaDevicesEnabled: true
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
    webglRenderer: "ANGLE (Intel, Mesa Intel(R) UHD Graphics, OpenGL)"
  },
  media: {
    pluginsEnabled: true,
    pdfViewerEnabled: true,
    mediaDevicesEnabled: true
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
  const updated: Fingerprint = {
    ...fingerprint,
    name: input.name === undefined ? fingerprint.name : input.name.trim(),
    status: input.status ?? fingerprint.status,
    templateId: input.templateId ?? fingerprint.templateId,
    schema: mergeFingerprintSchema(fingerprint.schema, input.schema),
    updatedAt: input.now ?? new Date()
  };

  assertValidFingerprint(updated);

  return updated;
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
  requirePositiveInteger(issues, "schema.browser.majorVersion", fingerprint.schema.browser.majorVersion);
  requireText(issues, "schema.browser.userAgent", fingerprint.schema.browser.userAgent);
  requireText(issues, "schema.browser.clientHintsPlatform", fingerprint.schema.browser.clientHintsPlatform);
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

  return issues;
}

function mergeFingerprintSchema(
  base: FingerprintSchema,
  override: PartialFingerprintSchema | undefined
): FingerprintSchema {
  if (!override) {
    return base;
  }

  return {
    browser: { ...base.browser, ...override.browser },
    locale: {
      ...base.locale,
      ...override.locale,
      languages: override.locale?.languages ?? base.locale.languages
    },
    display: { ...base.display, ...override.display },
    hardware: { ...base.hardware, ...override.hardware },
    graphics: { ...base.graphics, ...override.graphics },
    media: { ...base.media, ...override.media }
  };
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
    }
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

function requireText(issues: FingerprintValidationIssue[], path: string, value: string | undefined): void {
  if (!value?.trim()) {
    issues.push({ path, message: "must be a non-empty string" });
  }
}

function requireStringList(issues: FingerprintValidationIssue[], path: string, value: readonly string[]): void {
  if (value.length === 0 || value.some((item) => !item.trim())) {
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
  value: string,
  allowedValues: readonly string[]
): void {
  if (!allowedValues.includes(value)) {
    issues.push({ path, message: `must be one of ${allowedValues.join(", ")}` });
  }
}

function surfaceClosure(record: FingerprintSurfaceClosureRecord): FingerprintSurfaceClosureRecord {
  return record;
}
