import { RuntimeAdapterError, RuntimeLaunchBindingError } from "./model.js";
import { type ExecutionPlan } from "../browser-bridge/index.js";
import { chromiumDisplayConfiguration } from "../browser-carriers/chromium-runtime-config.js";
import { chromiumWebRtcLaunchArgs } from "../browser-carriers/chromium-network.js";
import { chromiumSwitchName, chromiumRenderingArgs } from "./chromium-launch-arguments.js";

export function buildChromiumLaunchArgs(input: {
  readonly plan?: ExecutionPlan;
  readonly profileId: string;
  readonly userDataDir: string;
  readonly cdpPort: number;
  readonly runtimeConfigPath?: string;
  readonly proxyAuthenticationPath?: string;
  readonly startupUrl: string;
  readonly extraArgs?: readonly string[];
}): readonly string[] {
  const launchPolicy = input.plan?.requirements.find((requirement) => requirement.id === "runtime.launch")?.expectedValue as {
    readonly headless?: boolean;
    readonly browserUiLocale?: string;
    readonly certificateErrorPolicy?: string;
  } | undefined;
  const display = input.plan ? chromiumDisplayConfiguration(input.plan, "display.viewport") : undefined;
  const webRtcArgs = chromiumWebRtcLaunchArgs(input.plan);
  for (const argument of input.extraArgs ?? []) {
    const name = chromiumSwitchName(argument);
    if (webRtcArgs.length && (name === "webrtc-ip-handling-policy" || name === "force-webrtc-ip-handling-policy")) {
      throw new RuntimeLaunchBindingError(name);
    }
    if (name === "user-data-dir" || name === "maskpilot-profile-id" || name === "maskpilot-runtime-config" || name === "maskpilot-renderer-config" || name === "maskpilot-proxy-auth-config" || name === "maskpilot-network-config") {
      throw new RuntimeLaunchBindingError(name);
    }
    if (input.proxyAuthenticationPath && name && ["proxy-server", "proxy-pac-url", "proxy-auto-detect", "no-proxy-server", "proxy-bypass-list"].includes(name)) {
      throw new RuntimeAdapterError("An authenticated Profile proxy route cannot be replaced by extra launch arguments.", ["proxy routing is assigned by Browser Bridge"]);
    }
    if (display && name === "force-device-scale-factor") {
      throw new RuntimeAdapterError("Profile device scale cannot be replaced by an extra launch argument.", ["display scale is owned by Fingerprint Core"]);
    }
  }
  return [
    `--user-data-dir=${input.userDataDir}`,
    `--remote-debugging-port=${input.cdpPort}`,
    `--maskpilot-profile-id=${input.profileId}`,
    ...(input.runtimeConfigPath ? [`--maskpilot-runtime-config=${input.runtimeConfigPath}`] : []),
    ...(input.proxyAuthenticationPath ? [`--maskpilot-proxy-auth-config=${input.proxyAuthenticationPath}`] : []),
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    ...(launchPolicy?.headless ? ["--headless=new"] : []),
    ...(launchPolicy?.browserUiLocale ? [`--lang=${launchPolicy.browserUiLocale}`] : []),
    ...(launchPolicy?.certificateErrorPolicy === "ignore" ? ["--ignore-certificate-errors"] : []),
    ...(display ? [`--window-size=${display.width},${display.height}`, `--force-device-scale-factor=${display.deviceScaleFactor}`] : []),
    ...proxyLaunchArgs(input.plan),
    ...webRtcArgs,
    ...chromiumRenderingArgs(input.extraArgs ?? [], launchPolicy?.headless === true),
    input.startupUrl
  ];
}

export function proxyLaunchArgs(plan: ExecutionPlan | undefined): readonly string[] {
  const requirement = plan?.requirements.find((entry) => entry.id === "network.proxy" && (entry.kind === "proxy" || entry.kind === "args"));
  const value = requirement?.expectedValue;
  // Explicit direct intent must override inherited host proxy configuration.
  if (value && typeof value === "object" && !Array.isArray(value) && "mode" in value && value.mode === "none") {
    return ["--no-proxy-server"];
  }
  const endpoint = proxyEndpointFromRequirement(value);
  return endpoint ? [`--proxy-server=${endpoint}`] : [];
}

export function proxyEndpointFromRequirement(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const endpoint = (value as { readonly endpoint?: unknown }).endpoint;
  if (typeof endpoint !== "string") return undefined;
  const trimmed = endpoint.trim();
  if (!trimmed) return undefined;

  try {
    const parsed = new URL(trimmed);
    if (!["http:", "https:", "socks5:"].includes(parsed.protocol) || !parsed.hostname || (parsed.protocol === "socks5:" && !parsed.port)) return undefined;
    parsed.username = "";
    parsed.password = "";
    parsed.pathname = "";
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString().replace(/\/$/u, "");
  } catch {
    return undefined;
  }
}
