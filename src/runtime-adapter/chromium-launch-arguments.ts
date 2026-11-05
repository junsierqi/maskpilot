/** Match Chromium's platform-specific switch spelling without interpreting its value. */
export function chromiumSwitchName(argument: string, platform: NodeJS.Platform = process.platform): string | undefined {
  const trimmed = platform === "win32"
    ? argument.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "")
    : argument.replace(/^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/gu, "");
  const match = (platform === "win32" ? /^(?:--?|\/)([^=]+)(?:=|$)/u : /^--?([^=]+)(?:=|$)/u).exec(trimmed);
  if (!match) return undefined;
  return platform === "win32" ? match[1]!.replace(/[A-Z]/gu, character => character.toLowerCase()) : match[1];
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
