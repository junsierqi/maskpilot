import { cp, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { windowsPersistenceHostFiles } from "../../src/persistence/index.ts";
import { engineeringTmpdir, resolveEngineeringOutput } from "../artifacts/paths.mjs";
import { probeChromiumPackage, verifyChromiumRuntimeArtifact } from "../../src/runtime-adapter/index.ts";
import { DESKTOP_MANIFEST, desktopFileInventory, isWithinDirectory, prepareDesktopChromiumDirectory, resolveDesktopCandidateOutput, verifyDesktopDistribution } from "../../apps/desktop/src/distribution.js";

const { protectWindowsDirectory } = await import("../../src/persistence/index.ts");

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const options = {};
for (const argument of args) {
  const match = /^--(chromium|output)=(.+)$/u.exec(argument);
  if (!match || options[match[1]]) throw new Error("Use --chromium=<owned package chrome.exe> and --output=<new directory> exactly once.");
  options[match[1]] = match[2];
}
if (process.platform !== "win32" || process.arch !== "x64") throw new Error("This candidate packager currently qualifies Windows x64 only.");
if (!options.chromium || !options.output) throw new Error("Both --chromium and --output are required.");
const requestedOutput = resolveEngineeringOutput(options.output);
engineeringTmpdir();

const nativeExecutable = await verifyChromiumRuntimeArtifact(resolve(options.chromium), [
  "cookie-store-state/v1", "media-metadata/v1", "gpu-constraints/v2", "android-mobile/v3", "windows-storage-path/v1", "windows-profile-directory/v1", "windows-network-sandbox/v1", "private-debugger-capability/v1", "native-shutdown-ack/v2", "proxy-credentials-dpapi/v1", "runtime-config-ownership/v1"
]);
const nativeRoot = dirname(nativeExecutable);
const nativeManifest = JSON.parse(await readFile(join(nativeRoot, "maskpilot-runtime.json"), "utf8"));
if (nativeManifest.executable !== basename(nativeExecutable)) throw new Error("Desktop distribution requires the flat Windows owned runtime package.");
const electronRoot = await realpath(join(repoRoot, "node_modules/electron/dist"));
const destination = await resolveDesktopCandidateOutput(requestedOutput, repoRoot, [nativeRoot, electronRoot,
  ...["apps", "src", "scripts", "tests", "docs", "config", "browser", "node_modules", ".git"].map(path => join(repoRoot, path))]);
await mkdir(dirname(destination), { recursive: true });
const parent = await realpath(dirname(destination));
execFileSync(process.execPath, ["--import", pathToFileURL(join(repoRoot, "node_modules/tsx/dist/loader.mjs")).href,
  join(repoRoot, "scripts/persistence/build-windows-host.mjs")], { cwd: repoRoot, stdio: "inherit", windowsHide: true, timeout: 150000 });
const persistenceHostFiles = windowsPersistenceHostFiles();

const stage = await mkdtemp(join(parent, `${basename(destination)}.staging-`));
let published = false;
try {
  await protectWindowsDirectory(stage, "installation");
  await cp(electronRoot, stage, { recursive: true, dereference: false,
    filter: path => basename(path) !== "default_app.asar" });
  await rename(join(stage, "electron.exe"), join(stage, "MaskPilot.exe"));
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File",
    join(repoRoot, "scripts/desktop/set-windows-icon.ps1"), "-Executable", join(stage, "MaskPilot.exe"),
    "-Icon", join(repoRoot, "apps/desktop/assets/maskpilot.ico")], { stdio: "inherit", windowsHide: true, timeout: 30000 });
  try { await rename(join(stage, "electron_wer.dll"), join(stage, "MaskPilot_wer.dll")); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  const appRoot = join(stage, "resources/app");
  const runtimeRoot = join(appRoot, "runtime");
  await mkdir(appRoot, { recursive: true });
  const product = JSON.parse(await readFile(join(repoRoot, "package.json"), "utf8"));
  const electron = JSON.parse(await readFile(join(repoRoot, "node_modules/electron/package.json"), "utf8"));
  await writeFile(join(appRoot, "package.json"), JSON.stringify({
    name: "maskpilot", productName: "MaskPilot", version: product.version,
    type: "module", private: true, main: "apps/desktop/src/electron-main.js"
  }, null, 2));
  await cp(join(repoRoot, "apps/desktop/src"), join(appRoot, "apps/desktop/src"), { recursive: true });
  await cp(join(repoRoot, "apps/desktop/assets"), join(appRoot, "apps/desktop/assets"), { recursive: true });
  await cp(join(repoRoot, "src/desktop-ui/artifact"), join(appRoot, "renderer"), { recursive: true });
  await mkdir(runtimeRoot, { recursive: true });
  await writeFile(join(runtimeRoot, "package.json"), JSON.stringify({ name: "maskpilot-runtime", type: "module", private: true }));
  emitProductionRuntime(runtimeRoot);
  const persistenceNativeRoot = join(runtimeRoot, "src/persistence/native");
  await mkdir(persistenceNativeRoot, { recursive: true });
  for (const file of Object.values(persistenceHostFiles)) await cp(file, join(persistenceNativeRoot, basename(file)), { dereference: false });
  const dependencies = new Map();
  async function copyDependency(name) {
    if (!/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/u.test(name)) throw new Error("Invalid production dependency name.");
    if (dependencies.has(name)) return;
    const source = await realpath(join(repoRoot, "node_modules", name));
    if (!isWithinDirectory(await realpath(join(repoRoot, "node_modules")), source)) throw new Error("Production dependency escapes the local installation.");
    const metadata = JSON.parse(await readFile(join(source, "package.json"), "utf8"));
    if (metadata.name !== name || typeof metadata.version !== "string") throw new Error("Production dependency metadata does not match.");
    dependencies.set(name, metadata.version);
    await cp(source, join(runtimeRoot, "node_modules", name), { recursive: true });
    for (const dependency of Object.keys(metadata.dependencies ?? {})) await copyDependency(dependency);
  }
  for (const name of Object.keys(product.dependencies)) await copyDependency(name);
  const chromiumRoot = join(stage, "resources/chromium");
  await mkdir(chromiumRoot, { recursive: true });
  await prepareDesktopChromiumDirectory(chromiumRoot, protectWindowsDirectory);
  for (const path of [...Object.keys(nativeManifest.files), "maskpilot-runtime.json"]) {
    const target = join(chromiumRoot, path);
    if (!isWithinDirectory(chromiumRoot, target)) throw new Error("Owned runtime inventory escapes the candidate.");
    await mkdir(dirname(target), { recursive: true });
    await cp(join(nativeRoot, path), target);
  }
  await verifyChromiumRuntimeArtifact(join(chromiumRoot, basename(nativeExecutable)), nativeManifest.contracts);
  const nativeProbe = await probeChromiumPackage(join(chromiumRoot, basename(nativeExecutable)));
  if (nativeProbe.engineProduct !== nativeManifest.engineProduct
    || nativeManifest.contracts.some(contract => !nativeProbe.contracts.includes(contract))) {
    throw new Error("Staged Desktop Chromium does not match its declared native package contract.");
  }
  const manifest = {
    schemaVersion: 1, product: "MaskPilot Desktop", channel: "unsigned-candidate",
    version: product.version, electronVersion: electron.version, target: "win32-x64",
    engineProduct: nativeManifest.engineProduct, executable: "MaskPilot.exe",
    dependencies: Object.fromEntries(dependencies), files: await desktopFileInventory(stage)
  };
  await writeFile(join(stage, DESKTOP_MANIFEST), JSON.stringify(manifest, null, 2));
  await verifyDesktopDistribution(stage);
  await rename(stage, destination);
  published = true;
  console.log(JSON.stringify({ marker: "MASKPILOT_DESKTOP_CANDIDATE_READY", output: destination,
    version: manifest.version, engineProduct: manifest.engineProduct, files: Object.keys(manifest.files).length,
    signed: false }));
} finally {
  if (!published) {
    // stage is a unique directory created by this invocation under a canonical parent.
    if (!isWithinDirectory(parent, stage) || dirname(stage) !== parent || !basename(stage).startsWith(`${basename(destination)}.staging-`)) {
      throw new Error("Refusing cleanup outside the owned Desktop staging directory.");
    }
    await rm(stage, { recursive: true, force: true });
  }
}

function emitProductionRuntime(outDir) {
  const parsed = ts.readConfigFile(join(repoRoot, "tsconfig.json"), ts.sys.readFile);
  if (parsed.error) throw new Error(ts.flattenDiagnosticMessageText(parsed.error.messageText, "\n"));
  const configuration = ts.parseJsonConfigFileContent(parsed.config, ts.sys, repoRoot);
  if (configuration.errors.length) throw new Error("TypeScript production configuration is invalid.");
  const program = ts.createProgram([join(repoRoot, "scripts/local-api/start-local-api.ts")], {
    ...configuration.options, rootDir: repoRoot, outDir, noEmit: false, noEmitOnError: true,
    sourceMap: false, inlineSourceMap: false, declaration: false, incremental: false
  });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCanonicalFileName: value => value, getCurrentDirectory: () => repoRoot, getNewLine: () => "\n"
  }));
  if (program.emit().emitSkipped) throw new Error("Production runtime compilation did not emit JavaScript.");
}
