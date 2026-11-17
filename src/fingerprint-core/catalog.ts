import { defaultSchema } from "./defaults.js";
import { createFingerprint } from "./lifecycle.js";
import { type DeviceProfileCatalogEntry, type Fingerprint, type FingerprintSchema, type FingerprintTemplateId, FingerprintValidationError, type GenerateFingerprintFromDeviceProfileInput } from "./model.js";
import { mergeFingerprintSchema } from "./validation.js";

export const desktopWindowsChromeUsSchema: FingerprintSchema = defaultSchema;

export const desktopMacosChromeUsSchema: FingerprintSchema = {
  mobile: { mode: "native" },
  graphicsConstraints: structuredClone(defaultSchema.graphicsConstraints),
  mediaMetadata: { deviceLabels: {}, voiceNames: [] },
  privacy: { doNotTrack: "native" },
  browser: {
    browserFamily: "chromium",
    majorVersion: 126,
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    clientHintsPlatform: "macOS",
    clientHintsPlatformVersion: "14.5.0",
    clientHintsArchitecture: "arm",
    clientHintsBitness: "64"
  },
  locale: {
    locale: "en-US",
    languages: ["en-US", "en"],
    timezone: "America/Los_Angeles"
  },
  location: { mode: "native" },
  display: {
    width: 1512,
    height: 982,
    deviceScaleFactor: 2
  },
  hardware: {
    concurrency: 8,
    deviceMemory: 8,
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
    expectedFamilies: ["Arial", "Times New Roman"],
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

export const desktopLinuxChromeUsSchema: FingerprintSchema = {
  mobile: { mode: "native" },
  graphicsConstraints: structuredClone(defaultSchema.graphicsConstraints),
  mediaMetadata: { deviceLabels: {}, voiceNames: [] },
  privacy: { doNotTrack: "native" },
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
  location: { mode: "native" },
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

// A configurable desktop simulation, with native host backends rather than a phone identity.
const androidChromeUsSchema: FingerprintSchema = {
  ...structuredClone(defaultSchema),
  mobile: { mode: "android", model: "MaskPilot Android", orientation: "portrait", maxTouchPoints: 5 },
  browser: {
    ...defaultSchema.browser,
    userAgent: `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${defaultSchema.browser.majorVersion}.0.0.0 Mobile Safari/537.36`,
    clientHintsPlatform: "Android", clientHintsPlatformVersion: "14.0.0",
    clientHintsArchitecture: "arm", clientHintsBitness: "64", clientHintsMobile: true
  },
  display: { width: 390, height: 844, deviceScaleFactor: 2.625 },
  hardware: { ...defaultSchema.hardware, platform: "Linux armv8l" }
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
    label: "Android Chrome desktop simulation US",
    availability: "available",
    deviceFamily: "android",
    os: "Android",
    browserMajorVersion: androidChromeUsSchema.browser.majorVersion,
    schema: androidChromeUsSchema,
    diagnosticExpectations: ["mobileViewport", "touch", "deviceScaleFactor", "model", "sensors", "media"],
    gates: []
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

export function stableCatalogSchema(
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

export function stableNumber(seed: string, min: number, max: number): number {
  const range = max - min + 1;
  return min + (hashString(seed) % range);
}

export function hashString(value: string): number {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}
