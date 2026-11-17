import { RuntimeSettingsValidationError } from "./errors.js";

const forbiddenSwitches = new Set([
  "no-sandbox", "disable-setuid-sandbox", "disable-gpu-sandbox", "no-zygote-sandbox",
  "disable-web-security", "single-process", "in-process-gpu", "disable-site-isolation-trials",
  "disable-site-isolation-for-policy", "remote-debugging-address", "remote-allow-origins",
  "remote-debugging-pipe", "ignore-certificate-errors", "ignore-certificate-errors-spki-list",
  "allow-insecure-localhost", "allow-running-insecure-content", "unsafely-treat-insecure-origin-as-secure"
]);

const protectedFeatures = new Set([
  "networkservicesandbox", "rendererappcontainer", "networkservicecodeintegrity",
  "winsboxdisableextensionpoint", "winsboxzeroappshim", "winsboxnofakegdiinit", "enablecsrsslockdown",
  "winsboxrestrictcoresharingonrenderer", "winsboxmoduletamperingprotection", "isolateorigins",
  "originkeyedprocessesbydefault", "strictoriginisolation", "siteperprocess"
]);

/** Conservative cross-host input screening; it does not rewrite native arguments. */
export function runtimeLaunchArgumentSafetyIssue(argument: unknown): string | undefined {
  if (typeof argument !== "string") return "Launch arguments must be strings.";
  const trimmed = argument.replace(/^[\p{White_Space}\uFEFF]+|[\p{White_Space}\uFEFF]+$/gu, "");
  const parsed = /^(?:--?|\/)([A-Za-z0-9_][A-Za-z0-9_-]*)(?:=([\s\S]*))?$/u.exec(trimmed);
  if (!parsed) return "Only complete browser switches may be supplied as launch arguments.";
  const name = parsed[1]!.toLowerCase();
  if (forbiddenSwitches.has(name)) return "Launch arguments cannot disable isolation, bypass the owned security policy or expose the private debugging transport.";
  if (name === "disable-features" && (parsed[2] ?? "").split(",").some(item => {
    const feature = item.trim().replace(/^\*/u, "").split(/[<:]/u, 1)[0]!.toLowerCase();
    return protectedFeatures.has(feature);
  })) return "Launch arguments cannot disable protected browser isolation features.";
  if (name === "enable-features" && (parsed[2] ?? "").split(",").some(item =>
    item.trim().replace(/^\*/u, "").split(/[<:]/u, 1)[0]!.toLowerCase() === "networkserviceinprocess2")) {
    return "Launch arguments cannot move the network service into the browser process.";
  }
  return undefined;
}

export function assertRuntimeLaunchArgumentsSafe(arguments_: readonly string[]): void {
  for (const [index, argument] of arguments_.entries()) {
    const issue = runtimeLaunchArgumentSafetyIssue(argument);
    if (issue) throw new RuntimeSettingsValidationError(issue, [issue], `launchArgs.extraArgs[${index}]`);
  }
}
