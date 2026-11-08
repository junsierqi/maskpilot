/** Keep the Windows desktop shell rendering when native occlusion hides its content. */
export function configureDesktopRendering(commandLine, platform) {
  if (platform !== "win32") return;

  const feature = "CalculateNativeWinOcclusion";
  const disabled = commandLine.getSwitchValue("disable-features");
  const explicit = ["disable-features", "enable-features"].some(name => commandLine.getSwitchValue(name)
    .split(",").some(entry => {
      const token = entry.replace(/^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/gu, "").replace(/^\*/u, "");
      return token.split(name === "enable-features" ? /[<:]/u : /</u, 1)[0] === feature;
    }));
  if (explicit) return;

  commandLine.appendSwitch("disable-features", [disabled, feature].filter(Boolean).join(","));
}
