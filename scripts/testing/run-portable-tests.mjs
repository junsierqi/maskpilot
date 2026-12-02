import "../artifacts/environment.mjs";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { repositoryRoot } from "../artifacts/paths.mjs";

// Explicit lightweight coverage, not native OS or complete repository acceptance.
export const portableTests = Object.freeze([
  "tests/automation-api-boundary.test.mjs",
  "tests/bridge-mapping-docs.test.mjs",
  "tests/browser-bridge-boundary.test.mjs",
  "tests/browser-bridge-surface-mapping.test.mjs",
  "tests/browser-carriers-boundary.test.mjs",
  "tests/browser-storage-boundary.test.mjs",
  "tests/browser-storage-operations.test.mjs",
  "tests/controlled-png.test.mjs",
  "tests/desktop-cookie-editor-state.test.mjs",
  "tests/desktop-profile-action-state.test.mjs",
  "tests/desktop-runtime-settings-state.test.mjs",
  "tests/desktop-view-refresh-state.test.mjs",
  "tests/desktop-write-outcomes.test.mjs",
  "tests/fingerprint-core-boundary.test.mjs",
  "tests/fingerprint-identity.test.mjs",
  "tests/fingerprint-locale.test.mjs",
  "tests/fingerprint-os-coherence.test.mjs",
  "tests/fingerprint-schema-validation.test.mjs",
  "tests/live-cookie-validation.test.mjs",
  "tests/platform-tooling.test.mjs",
  "tests/portable-test-runner.test.mjs",
  "tests/profile-core-application-service.test.mjs",
  "tests/profile-core-boundary.test.mjs",
  "tests/proxy-core-boundary.test.mjs",
  "tests/proxy-core-management.test.mjs",
  "tests/repository-test-discovery.test.mjs",
  "tests/runtime-settings-boundary.test.mjs"
]);

export function portableInputInventory(repository = repositoryRoot, files = portableTests) {
  if (!Array.isArray(files) || !files.length || new Set(files).size !== files.length) throw new Error("Explicit unique portable test inputs are required.");
  const root = realpathSync(repository);
  const identities = new Set();
  return files.map(file => {
    if (typeof file !== "string" || !/^tests\/[\w./-]+\.test\.[cm]?js$/u.test(file) || file.split("/").some(part => !part || part === "." || part === "..")) throw new Error("Invalid literal portable test input.");
    const absolute = resolve(root, file), info = lstatSync(absolute, { bigint: true }), canonical = realpathSync(absolute), child = relative(root, canonical);
    if (!info.isFile() || info.isSymbolicLink() || isAbsolute(child) || child === ".." || child.startsWith(".." + sep)) throw new Error("Portable test input escapes its repository or is not a regular file.");
    const keys = ["path:" + (process.platform === "win32" ? canonical.toLowerCase() : canonical)];
    if (info.ino !== 0n) keys.push(`object:${info.dev}:${info.ino}`);
    if (keys.some(key => identities.has(key))) throw new Error("Portable test inputs repeat the same file.");
    keys.forEach(key => identities.add(key));
    return { file, sha256: createHash("sha256").update(readFileSync(absolute)).digest("hex") };
  });
}

export async function runPortableTests(repository = repositoryRoot, files = portableTests) {
  const before = portableInputInventory(repository, files);
  console.log(JSON.stringify({ scope: "portable source and logic; excludes native browser, protected file-store and formal Desktop acceptance", selectedInputs: before }));
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const child = spawn(process.execPath, ["--test", "--test-concurrency=2", ...files], { cwd: repository, env, windowsHide: true, stdio: "inherit" });
  const outcome = await new Promise((complete, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => complete({ code: Number.isInteger(code) ? code : 1, signal }));
  });
  if (JSON.stringify(portableInputInventory(repository, files)) !== JSON.stringify(before)) throw new Error("Portable test inputs changed during execution.");
  return outcome;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { process.exitCode = (await runPortableTests()).code; }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
