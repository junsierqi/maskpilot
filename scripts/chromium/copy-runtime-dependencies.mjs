import "../artifacts/environment.mjs";
import { resolveEngineeringOutput } from "../artifacts/paths.mjs";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const inside = (root, path) => { const child = relative(root, path); return child !== ".." && !child.startsWith(".." + sep) && !isAbsolute(child); };

export function selectRuntimeDependencies(document, buildDir, executable) {
  const values = document?.["//chrome:chrome"]?.runtime_deps;
  if (!Array.isArray(values) || values.length === 0) throw Error("Chrome target runtime dependencies are missing.");
  const root = realpathSync(buildDir), selected = new Map();
  for (const value of values) {
    if (typeof value !== "string" || !value || value.includes("\\") || isAbsolute(value) || /^[A-Za-z]:/u.test(value)) throw Error("Invalid runtime dependency path.");
    const source = resolve(buildDir, value);
    if (!inside(resolve(buildDir), source)) throw Error("Runtime dependency escaped the build root: " + value);
    const name = relative(resolve(buildDir), source).split(sep).join("/");
    // GN includes linker intermediates and symbols in executable dependencies.
    // The final executable is required separately; neither belongs in a runtime package.
    if (name.startsWith("initialexe/") || /\.pdb$/iu.test(name)) continue;
    if (!inside(root, realpathSync(source)) || !lstatSync(source).isFile()) throw Error("Runtime dependency escaped the build root or is not a regular file: " + value);
    const key = process.platform === "win32" ? name.toLowerCase() : name;
    const previous = selected.get(key);
    if (previous && previous !== name) throw Error("Runtime dependency paths collide: " + value);
    selected.set(key, name);
  }
  const files = [...selected.values()].sort();
  if (!files.includes(executable)) throw Error("Chrome target runtime dependencies omit the final executable.");
  return files;
}

export function copyRuntimeDependencies(sourceDir, buildDir, targetDir, targetOs) {
  targetDir = resolveEngineeringOutput(targetDir);
  if (!["win", "linux"].includes(targetOs)) throw Error("Unsupported runtime dependency package target.");
  const host = { win32: "win/gn.exe", linux: "linux64/gn", darwin: "mac/gn" }[process.platform];
  if (!sourceDir || !host) throw Error("An owned Chromium source checkout and supported GN host are required.");
  const gn = join(sourceDir, "buildtools", host);
  if (!existsSync(gn)) throw Error("Owned Chromium GN executable not found.");
  const result = spawnSync(gn, ["desc", resolve(buildDir), "//chrome:chrome", "runtime_deps", "--format=json"], {
    cwd: sourceDir, encoding: "utf8", windowsHide: true, timeout: 120000, maxBuffer: 16 * 1024 * 1024
  });
  if (result.error || result.status !== 0) throw Error("Chrome target runtime dependency query failed: " + (result.error?.message ?? result.stderr));
  const files = selectRuntimeDependencies(JSON.parse(result.stdout), buildDir, targetOs === "win" ? "chrome.exe" : "chrome");
  // Validate the complete inventory before any copy. The caller owns empty staging,
  // rollback and protected-root checks; this helper never publishes a package.
  for (const name of files) {
    const target = join(targetDir, name); mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(buildDir, name), target);
  }
  console.log(JSON.stringify({ target: "//chrome:chrome", runtimeFiles: files.length, debugSymbolsAndInitialLinkExcluded: true }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [sourceDir, buildDir, targetDir, targetOs] = process.argv.slice(2);
  copyRuntimeDependencies(sourceDir, buildDir, targetDir, targetOs);
}
