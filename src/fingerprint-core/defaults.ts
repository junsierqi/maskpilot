import { type FingerprintSchema } from "./model.js";

export const defaultSchema: FingerprintSchema = {
  mobile: { mode: "native" },
  graphicsConstraints: { webglLimits: {}, webglDisabledExtensions: [], webgpuLimits: {}, webgpuDisabledFeatures: [] },
  privacy: { doNotTrack: "native" },
  mediaMetadata: { deviceLabels: {}, voiceNames: [] },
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
  location: { mode: "native" },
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
