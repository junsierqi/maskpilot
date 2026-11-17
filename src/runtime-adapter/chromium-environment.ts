import { RuntimeAdapterError } from "./model.js";

const windowsKeys = [
  "SystemRoot", "WINDIR", "SYSTEMDRIVE", "COMSPEC", "PATH", "PATHEXT", "TEMP", "TMP", "OS",
  "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "APPDATA", "LOCALAPPDATA", "PUBLIC", "ALLUSERSPROFILE", "PROGRAMDATA",
  "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "CommonProgramFiles", "CommonProgramFiles(x86)", "CommonProgramW6432",
  "USERNAME", "USERDOMAIN", "USERDNSDOMAIN", "COMPUTERNAME", "SESSIONNAME", "NUMBER_OF_PROCESSORS",
  "PROCESSOR_ARCHITECTURE", "PROCESSOR_IDENTIFIER", "PROCESSOR_LEVEL", "PROCESSOR_REVISION"
];
const portableKeys = [
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "TMPDIR", "TMP", "TEMP", "LANG", "LANGUAGE", "LC_ALL", "LC_CTYPE",
  "DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "XDG_RUNTIME_DIR", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME",
  "DBUS_SESSION_BUS_ADDRESS", "__CF_USER_TEXT_ENCODING"
];

/** Native execution inherits required host metadata, not its manager's credentials or loaders. */
export function chromiumProcessEnvironment(input: Readonly<NodeJS.ProcessEnv> = process.env, platform: NodeJS.Platform = process.platform): NodeJS.ProcessEnv {
  const canonical = new Map((platform === "win32" ? windowsKeys : portableKeys).map(key => [platform === "win32" ? key.toLowerCase() : key, key]));
  const environment: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(input)) {
    const selected = canonical.get(platform === "win32" ? key.toLowerCase() : key);
    if (!selected || value === undefined) continue;
    if (environment[selected] !== undefined && environment[selected] !== value) {
      throw new RuntimeAdapterError("Native host environment contains conflicting metadata aliases.", ["restore unambiguous OS metadata before launching"]);
    }
    environment[selected] = value;
  }
  return environment;
}
