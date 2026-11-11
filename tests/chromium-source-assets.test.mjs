import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const repoRoot = process.cwd();
const patchsetRoot = join(repoRoot, "browser", "chromium", "patchsets", "chromium-122");
const metadata = JSON.parse(readFileSync(join(patchsetRoot, "patch-carriers.json"), "utf8"));

function readText(...pathParts) {
  return readFileSync(join(repoRoot, ...pathParts), "utf8");
}

test("chromium 122 patch queue is migrated with an ordered series", () => {
  const series = readText("browser", "chromium", "patchsets", "chromium-122", "series")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  const patchFiles = readdirSync(patchsetRoot).filter((name) => name.endsWith(".patch")).sort();

  assert.equal(series.length, 33);
  assert.deepEqual(series, patchFiles);
  assert.equal(series[0], "0001-maskpilot-components-runtime-config.patch");
  assert.equal(series.at(-1), "0033-maskpilot-native-gpu-constraints.patch");
});

test("chromium patch metadata references every migrated patch file exactly once", () => {
  const series = readText("browser", "chromium", "patchsets", "chromium-122", "series")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  const referenced = metadata.records.flatMap((record) => record.patchFiles ?? []).sort();

  assert.deepEqual(referenced, [...series].sort());
  assert.equal(metadata.versionPolicy.isPermanentProductLock, false);

  for (const record of metadata.records) {
    assert.equal(record.sourceImplementationLevel, "chromium-source");
    assert.ok(record.patchFiles.length > 0, `${record.id} must reference patch files`);
  }
});

test("chromium overlay component is migrated and preserves maskpilot helper boundary", () => {
  const overlayRoot = join(repoRoot, "browser", "chromium", "overlay", "components", "maskpilot");
  const expectedFiles = ["BUILD.gn", "README.md", "runtime_config.cc", "runtime_config.h", "switches.cc", "switches.h"];

  for (const file of expectedFiles) {
    assert.equal(existsSync(join(overlayRoot, file)), true, `missing overlay file ${file}`);
  }

  const readme = readText("browser", "chromium", "overlay", "components", "maskpilot", "README.md");
  const runtimeConfig = readText("browser", "chromium", "overlay", "components", "maskpilot", "runtime_config.cc");

  assert.match(readme, /maskpilot::/);
  assert.match(readme, /Chromium122 helper snapshot/);
  assert.match(readme, /canonical source/);
  assert.match(runtimeConfig, /namespace maskpilot/);
  assert.match(runtimeConfig, /kMaskPilotRuntimeConfig/);
});

test("chromium scripts and config examples are migrated without committed local paths", () => {
  const requiredScripts = [
    "apply-patches.ps1",
    "build-chromium.ps1",
    "export-patches.ps1",
    "fetch-chromium.ps1",
    "package-chromium.ps1",
    "resolve-paths.ps1",
    "sync-chromium.ps1",
    "verify-patches.ps1",
    "verify-runtime.ps1",
    "verify-runtime.mjs",
    "apply-patches.sh",
    "build-chromium.sh",
    "export-patches.sh",
    "fetch-chromium.sh",
    "package-chromium.sh",
    "resolve-paths.sh",
    "sync-chromium.sh"
  ];

  for (const script of requiredScripts) {
    assert.equal(existsSync(join(repoRoot, "scripts", "chromium", script)), true, `missing Chromium script ${script}`);
  }

  const scannedFiles = [
    "config/chromium/README.md",
    "config/chromium/chromium-paths.windows.example.json",
    "config/chromium/chromium-paths.linux.example.json",
    "config/chromium/chromium-paths.macos.example.json",
    "browser/chromium/README.md",
    "browser/chromium/patchsets/chromium-122/README.md"
  ];
  const combined = scannedFiles.map((path) => readText(...path.split("/"))).join("\n");
  const forbiddenSnippets = [
    "D:/code/",
    "C:/chromium.org/",
    "/home/YOUR_USER/",
    "/Users/YOUR_USER/"
  ];

  for (const snippet of forbiddenSnippets) {
    assert.equal(combined.includes(snippet), false, `committed Chromium docs/examples must not include ${snippet}`);
  }

  assert.match(readText("config", "chromium", "README.md"), /chromium-paths.local.json/);
  assert.match(readText(".gitignore"), /config\/chromium\/chromium-paths\.local\.json/);
});

test("chromium package scripts copy runtime assets, not only the executable", () => {
  const powershellPackage = readText("scripts", "chromium", "package-chromium.ps1");
  const shellPackage = readText("scripts", "chromium", "package-chromium.sh");
  assert.match(powershellPackage, /assert-package-roots\.mjs/);
  assert.match(powershellPackage, /copy-runtime-dependencies\.mjs/);
  assert.match(shellPackage, /copy-runtime-dependencies\.mjs/);
  assert.match(shellPackage, /assert-package-roots\.mjs/);

  for (const source of [powershellPackage, shellPackage]) {
    assert.match(source, /locales/);
    assert.match(source, /resources/);
    assert.match(source, /MEIPreload/);
    assert.match(source, /\*\.pak/);
  }

  assert.match(powershellPackage, /\*\.dll/);
  assert.match(shellPackage, /powershell\.exe -NoProfile.*package-chromium\.ps1/);
  assert.match(powershellPackage, /Enable-ChromiumInstallationAccess/);
  assert.match(powershellPackage, /Publish-PackageDirectory/);
  for (const source of [powershellPackage, shellPackage]) {
    assert.match(source, /vk_swiftshader_icd\.json/);
    assert.doesNotMatch(source, /\*\.json/);
  }
});

test("chromium runtime verifier covers worker propagation contexts", () => {
  const runtimeVerifier = readText("scripts", "chromium", "verify-runtime.mjs");

  for (const expectedTerm of [
    "/worker.js",
    "/shared-worker.js",
    "/service-worker.js",
    "/audio-worklet.js",
    "new Worker",
    "new SharedWorker",
    "navigator.serviceWorker.register",
    "new AudioWorkletNode"
  ]) {
    assert.match(runtimeVerifier, new RegExp(expectedTerm.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")));
  }

  assert.match(runtimeVerifier, /sharedWorker/);
  assert.match(runtimeVerifier, /workletSnapshotIssues/);
  const workletProbe = readText("scripts", "chromium", "worklet-observation.mjs");
  assert.match(workletProbe, /notApplicable\.navigator/);
  assert.doesNotMatch(runtimeVerifier, /AudioWorklet navigator unavailable/);
});


test("version-scoped149 queue owns every candidate carrier without inheriting122 verification", () => {
  const root = join(repoRoot, "browser", "chromium", "patchsets", "chromium-149");
  const names = readFileSync(join(root, "series"), "utf8").trim().split(/\r?\n/u);
  const manifest = JSON.parse(readFileSync(join(root, "patch-carriers.json"), "utf8"));
  assert.equal(names.length, 40);
  assert.deepEqual(names, readdirSync(root).filter(name => name.endsWith(".patch")).sort());
  assert.deepEqual(manifest.records.flatMap(record => record.patchFiles).sort(), [...names].sort());
  const broker=readFileSync(join(root,"0035-maskpilot-windows-mapped-address-broker.patch"),"utf8");
  const lifetime=readFileSync(join(root,"0036-maskpilot-websocket-reporter-lifetime.patch"),"utf8");
  assert.match(broker,/ConvertIPv4MappedIPv6ToIPv4/);
  assert.match(broker,/MappedLoopback/);
  assert.match(lifetime,/^\+.*SharedRemote<.*ExtensionWebRequestReporter/mu);
  assert.match(lifetime,/ReporterOutlivesProvider/);
  assert.match(lifetime,/ReleaseAfterProvider/);
  assert.doesNotMatch(lifetime,/^\+.*(?:DanglingUntriaged|DisableDanglingPtrDetection)/mu);
  assert.equal(manifest.target.majorVersion, 149);
  assert.equal(manifest.versionPolicy.isPermanentProductLock, false);
  for (const record of manifest.records) {
    assert.equal(record.target.majorVersion, 149);
    assert.equal(record.target.patchsetPath, "browser/chromium/patchsets/chromium-149/");
    assert.equal(record.sourceImplementationLevel, "chromium-source");
    assert.ok(record.verification.every(item => ["passed", "unverified"].includes(item.status)));
    if (record.verification.some(item => item.status === "unverified")) assert.ok(record.unverifiedFacts.length > 0);
    else assert.deepEqual(record.unverifiedFacts, []);
  }
});
