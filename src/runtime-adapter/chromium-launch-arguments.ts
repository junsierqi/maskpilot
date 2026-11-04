/** Match Chromium's platform-specific switch spelling without interpreting its value. */
export function chromiumSwitchName(argument: string, platform: NodeJS.Platform = process.platform): string | undefined {
  const trimmed = platform === "win32"
    ? argument.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "")
    : argument.replace(/^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/gu, "");
  const match = (platform === "win32" ? /^(?:--?|\/)([^=]+)(?:=|$)/u : /^--?([^=]+)(?:=|$)/u).exec(trimmed);
  if (!match) return undefined;
  return platform === "win32" ? match[1]!.replace(/[A-Z]/gu, character => character.toLowerCase()) : match[1];
}
