import { RuntimeAdapterError, RuntimeLaunchBindingError } from "./model.js";
import { type ExecutionPlan } from "../browser-bridge/index.js";
import { chromiumDisplayConfiguration } from "../browser-carriers/chromium-runtime-config.js";
import { chromiumWebRtcLaunchArgs } from "../browser-carriers/chromium-network.js";
import { chromiumSwitchName, chromiumRenderingArgs } from "./chromium-launch-arguments.js";
import { isAbsolute, toNamespacedPath } from "node:path";

export function assertChromiumLaunchArguments(input: {
  readonly plan?: ExecutionPlan;
  readonly extraArgs?: readonly string[];
  readonly hasProxyAuthentication?: boolean;
  readonly validateLaunchArguments?: (arguments_: readonly string[]) => void;
}): void {
  const extraArgs = input.extraArgs ?? [];
  if (!Array.isArray(extraArgs) || extraArgs.some(argument => typeof argument !== "string")) {
    throw new RuntimeAdapterError("Unsafe runtime launch arguments were rejected before browser startup.", ["launch arguments must be complete strings"]);
  }
  const display = input.plan ? chromiumDisplayConfiguration(input.plan, "display.viewport") : undefined;
  const webRtcArgs = chromiumWebRtcLaunchArgs(input.plan);
  const proxyRouteBound = input.plan?.requirements.some(requirement => requirement.id === "network.proxy") === true;
  for (const argument of extraArgs) {
    const name = chromiumSwitchName(argument);
    if (webRtcArgs.length && (name === "webrtc-ip-handling-policy" || name === "force-webrtc-ip-handling-policy")) {
      throw new RuntimeLaunchBindingError(name);
    }
    if (name === "user-data-dir" || name === "maskpilot-profile-id" || name === "maskpilot-runtime-config" || name === "maskpilot-renderer-config" || name === "maskpilot-proxy-auth-config" || name === "maskpilot-network-config") {
      throw new RuntimeLaunchBindingError(name);
    }
    const removesImplicitLoopbackBypass = name === "proxy-bypass-list" && argument.trim().split("=").slice(1).join("=") === "<-loopback>";
    if ((proxyRouteBound || input.hasProxyAuthentication) && name
        && ["proxy-server", "proxy-pac-url", "proxy-auto-detect", "no-proxy-server", "proxy-bypass-list"].includes(name)
        && !removesImplicitLoopbackBypass) {
      throw new RuntimeAdapterError("A Profile proxy route cannot be replaced by extra launch arguments.", ["proxy routing is assigned by Browser Bridge"]);
    }
    if (display && name === "force-device-scale-factor") {
      throw new RuntimeAdapterError("Profile device scale cannot be replaced by an extra launch argument.", ["display scale is owned by Fingerprint Core"]);
    }
  }
  try {
    if (extraArgs.length && !input.validateLaunchArguments) throw new Error("Trusted argument validation is unavailable.");
    input.validateLaunchArguments?.(extraArgs);
  }
  catch { throw new RuntimeAdapterError("Unsafe runtime launch arguments were rejected before browser startup.", ["launch arguments must preserve isolation and private debugging"]); }
}

export function buildChromiumLaunchArgs(input: {
  readonly plan?: ExecutionPlan;
  readonly profileId: string;
  readonly userDataDir: string;
  readonly cdpPort: number;
  readonly runtimeConfigPath?: string;
  readonly proxyAuthenticationPath?: string;
  readonly startupUrl: string;
  readonly extraArgs?: readonly string[];
  readonly validateLaunchArguments?: (arguments_: readonly string[]) => void;
}): readonly string[] {
  const extraArgs = input.extraArgs ?? [];
  assertChromiumLaunchArguments({ ...input, hasProxyAuthentication: Boolean(input.proxyAuthenticationPath) });
  const launchPolicy = input.plan?.requirements.find((requirement) => requirement.id === "runtime.launch")?.expectedValue as {
    readonly headless?: boolean;
    readonly browserUiLocale?: string;
    readonly certificateErrorPolicy?: string;
  } | undefined;
  const display = input.plan ? chromiumDisplayConfiguration(input.plan, "display.viewport") : undefined;
  const webRtcArgs = chromiumWebRtcLaunchArgs(input.plan);
  const proxyRouteBound = input.plan?.requirements.some(requirement => requirement.id === "network.proxy") === true;
  const nativePath = (path: string) => process.platform === "win32" && isAbsolute(path) ? toNamespacedPath(path) : path;
  return [
    `--user-data-dir=${nativePath(input.userDataDir)}`,
    `--remote-debugging-port=${input.cdpPort}`,
    `--maskpilot-profile-id=${input.profileId}`,
    ...(input.runtimeConfigPath ? [`--maskpilot-runtime-config=${nativePath(input.runtimeConfigPath)}`] : []),
    ...(input.proxyAuthenticationPath ? [`--maskpilot-proxy-auth-config=${nativePath(input.proxyAuthenticationPath)}`] : []),
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    ...(launchPolicy?.headless ? ["--headless=new"] : []),
    ...(launchPolicy?.browserUiLocale ? [`--lang=${launchPolicy.browserUiLocale}`] : []),
    ...(launchPolicy?.certificateErrorPolicy === "ignore" ? ["--ignore-certificate-errors"] : []),
    ...(display ? [`--window-size=${display.width},${display.height}`, `--force-device-scale-factor=${display.deviceScaleFactor}`] : []),
    ...proxyLaunchArgs(input.plan),
    ...webRtcArgs,
    ...chromiumRenderingArgs(extraArgs, launchPolicy?.headless === true),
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
  if (requirement && !endpoint) {
    throw new RuntimeAdapterError("The declared Profile proxy endpoint is invalid.", ["proxy routing requires a usable Browser Bridge endpoint"]);
  }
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
