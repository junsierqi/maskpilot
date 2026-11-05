/** Match Chromium's platform-specific switch spelling without interpreting its value. */
export function chromiumSwitchName(argument: string, platform: NodeJS.Platform = process.platform): string | undefined {
  const trimmed = platform === "win32"
    ? argument.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "")
    : argument.replace(/^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/gu, "");
  const match = (platform === "win32" ? /^(?:--?|\/)([^=]+)(?:=|$)/u : /^--?([^=]+)(?:=|$)/u).exec(trimmed);
  if (!match) return undefined;
  return platform === "win32" ? match[1]!.replace(/[A-Z]/gu, character => character.toLowerCase()) : match[1];
}

const automationFlagNames = new Set([
  "enable-automation", "headless", "remote-debugging-port", "remote-debugging-pipe", "disable-blink-features", "test-type"
]);

/** Project native command data without exposing paths, values or arbitrary switches. */
export function chromiumAutomationFlagNames(arguments_: unknown, platform: NodeJS.Platform = process.platform): readonly string[] | undefined {
  if (!Array.isArray(arguments_)) return undefined;
  const names = new Set<string>();
  for (const argument of arguments_ as readonly unknown[]) {
    if (typeof argument !== "string") return undefined;
    const name = chromiumSwitchName(argument, platform);
    if (name && automationFlagNames.has(name)) names.add(name);
  }
  return [...names].sort();
}

/** Keep covered Windows browser windows rendering, preserving explicit feature choices. */
export function chromiumRenderingArgs(
  arguments_: readonly string[],
  headless: boolean,
  platform: NodeJS.Platform = process.platform
): readonly string[] {
  if (platform !== "win32" || headless) return arguments_;
  const feature = "CalculateNativeWinOcclusion";
  const lists = new Map<string, { index: number; value: string }>();
  arguments_.forEach((argument, index) => {
    const name = chromiumSwitchName(argument, platform);
    if (name !== "enable-features" && name !== "disable-features") return;
    const trimmed = argument.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "");
    const separator = trimmed.indexOf("=");
    lists.set(name, { index, value: separator < 0 ? "" : trimmed.slice(separator + 1) });
  });
  for (const [name, list] of lists) {
    const explicit = list.value.split(",").some(entry => {
      // FeatureList trims ASCII whitespace, supports default-state '*' and trial/enable parameters.
      const token = entry.replace(/^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/gu, "").replace(/^\*/u, "");
      return token.split(name === "enable-features" ? /[<:]/u : /</u, 1)[0] === feature;
    });
    if (explicit) return arguments_;
  }
  const disabled = lists.get("disable-features");
  const result = [...arguments_];
  const argument = `--disable-features=${disabled?.value ? `${disabled.value},` : ""}${feature}`;
  if (disabled) result[disabled.index] = argument;
  else result.push(argument);
  return result;
}
