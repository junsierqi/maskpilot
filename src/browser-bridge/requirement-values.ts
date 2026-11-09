import type { FingerprintSchema, resolveClientHints } from "../fingerprint-core/index.js";
import type { ProfileBrowserAction } from "../profile-core/index.js";

/** Bridge-owned execution payloads. The generic external requirement protocol remains unknown. */
export interface RequirementPayloads {
  readonly "runtime.launch": { readonly headless: boolean; readonly browserUiLocale?: string; readonly certificateErrorPolicy: "default" | "ignore" };
  readonly "runtime.browser-control": { readonly action: ProfileBrowserAction["action"]; readonly purpose?: "startup" };
  readonly "identity.clientHintsMetadata": ReturnType<typeof resolveClientHints>;
  readonly "identity.userAgent": string;
  readonly "identity.browserMajor": number;
  readonly "identity.clientHintsPlatform": string;
  readonly "identity.platform": string;
  readonly "locale.primary": string;
  readonly "locale.languages": readonly string[];
  readonly "locale.timezone": string;
  readonly "locale.geolocation": FingerprintSchema["location"];
  readonly "display.screen": FingerprintSchema["display"];
  readonly "display.viewport": FingerprintSchema["display"];
  readonly "hardware.concurrency": number;
  readonly "hardware.deviceMemory": number;
  readonly "graphics.webgl": { readonly vendor: string; readonly renderer: string };
  readonly "graphics.canvasNoise": { readonly policy: FingerprintSchema["graphics"]["canvasNoise"]; readonly seed?: string };
  readonly "graphics.audioNoise": { readonly policy: FingerprintSchema["graphics"]["audioNoise"]; readonly seed: string };
  readonly "graphics.webgpu": FingerprintSchema["graphics"]["webgpu"];
  readonly "fontText.expectedFamilies": readonly string[];
  readonly "fontText.clientRects": { readonly policy: FingerprintSchema["fontText"]["clientRects"]; readonly seed: string };
  readonly "media.plugins": FingerprintSchema["media"]["plugins"];
  readonly "media.pdfViewer": FingerprintSchema["media"]["pdfViewer"];
  readonly "media.mediaDevices": FingerprintSchema["media"]["mediaDevices"];
  readonly "media.speechVoices": FingerprintSchema["media"]["speechVoices"];
  readonly "media.highSignalApis": FingerprintSchema["media"]["highSignalApis"];
  readonly "capabilities.permissions": FingerprintSchema["capabilities"]["permissions"];
  readonly "network.webRtc": FingerprintSchema["network"]["webRtc"];
  readonly "network.portGuard": { readonly policy: FingerprintSchema["network"]["portGuard"]; readonly allowlist: readonly number[] };
  readonly "network.proxy": { readonly proxyId: string; readonly mode: "http" | "socks5"; readonly endpoint?: string; readonly authentication?: "native-http-basic" | "unsupported" };
  readonly "context.propagation": {
    readonly identity: string;
    readonly locale: readonly string[];
    readonly display: FingerprintSchema["display"];
    readonly graphics: Pick<FingerprintSchema["graphics"], "webglVendor" | "webglRenderer">;
    readonly capabilities: Pick<FingerprintSchema["media"], "mediaDevices" | "highSignalApis">;
  };
}
