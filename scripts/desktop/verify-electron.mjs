import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const electronPackageRoot = join(repoRoot, "node_modules", "electron");
const pathFile = join(electronPackageRoot, "path.txt");

const result = verifyElectronBinary();

if (!result.ok) {
  console.error([
    "Electron desktop shell binary is missing.",
    "",
    "This is expected on first setup if the Electron package download has not completed or install scripts were skipped.",
    "Electron is only the desktop shell dependency; packaged MaskPilot Chromium is still built and packaged through the Chromium workflow.",
    "",
    "Run one of:",
    "  npm install",
    "  npm run desktop:install-electron",
    "",
    `Missing file: ${result.expectedPath ?? pathFile}`
  ].join("\n"));
  process.exit(1);
}

console.log(`Electron desktop shell binary found: ${result.expectedPath}`);

function verifyElectronBinary() {
  if (!existsSync(electronPackageRoot)) {
    return {
      ok: false,
      expectedPath: electronPackageRoot
    };
  }

  if (!existsSync(pathFile)) {
    return {
      ok: false,
      expectedPath: pathFile
    };
  }

  const executableName = readFileSync(pathFile, "utf8").trim();
  const expectedPath = process.env.ELECTRON_OVERRIDE_DIST_PATH
    ? join(process.env.ELECTRON_OVERRIDE_DIST_PATH, executableName || defaultElectronExecutableName())
    : join(electronPackageRoot, "dist", executableName);

  return {
    ok: existsSync(expectedPath),
    expectedPath
  };
}

function defaultElectronExecutableName() {
  if (process.platform === "win32") return "electron.exe";
  if (process.platform === "darwin") return "Electron.app/Contents/MacOS/Electron";
  return "electron";
}
