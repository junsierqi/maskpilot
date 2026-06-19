export const fingerprintCoreModule = "Fingerprint Core";

export type FingerprintId = string;
export type FingerprintTemplateId = string;
export type FingerprintStatus = "draft" | "ready" | "archived";
export type FingerprintFieldType = "string" | "number" | "boolean" | "string-list" | "object";
export type DeviceFamily = "desktop" | "android" | "ios";
export type DeviceProfileAvailability = "available" | "future";
export type DeviceProfileOs = "Windows" | "macOS" | "Linux" | "Android" | "iOS";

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
