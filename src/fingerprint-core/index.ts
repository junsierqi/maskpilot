export const fingerprintCoreModule = "Fingerprint Core";

export type FingerprintId = string;
export type FingerprintTemplateId = string;
export type FingerprintStatus = "draft" | "ready" | "archived";
export type FingerprintFieldType = "string" | "number" | "boolean" | "string-list" | "object";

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
