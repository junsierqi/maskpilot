import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const DESKTOP_MANIFEST = "maskpilot-desktop.json";
const requiredFiles = [
  "MaskPilot.exe", "resources/app/package.json", "resources/app/apps/desktop/src/electron-main.js",
  "resources/app/apps/desktop/src/electron-preload.cjs", "resources/app/apps/desktop/src/content-policy.js",
  "resources/app/renderer/index.html", "resources/app/runtime/scripts/local-api/start-local-api.js",
  "resources/app/runtime/node_modules/acorn/package.json", "resources/app/runtime/node_modules/undici/package.json",
  "resources/app/runtime/src/persistence/windows-host.js", "resources/app/runtime/src/persistence/windows-assembly.js",
  "resources/app/runtime/src/persistence/native/file-lease.cs", "resources/app/runtime/src/persistence/native/host.json",
  "resources/chromium/chrome.exe", "resources/chromium/maskpilot-runtime.json"
];

/** Protect a newly owned installation through its explicitly supplied build provider. */
export async function prepareDesktopChromiumDirectory(directory, protectDirectory) {
  if (process.platform !== "win32") throw new Error("Desktop Chromium staging requires Windows.");
  const requested = resolve(directory), info = await lstat(requested);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Desktop Chromium staging must be an ordinary directory.");
  if (typeof protectDirectory !== "function") throw new Error("Desktop staging protection provider is unavailable.");
  await protectDirectory(await realpath(requested), "installation");
}

export function isWithinDirectory(root, path) {
  const child = relative(resolve(root), resolve(path));
  return child === "" || !isAbsolute(child) && child !== ".." && !child.startsWith(`..${sep}`);
}

/** Resolve existing ancestors before writing, so junctions cannot hide source overlap. */
export async function resolveDesktopCandidateOutput(output, repository, inputDirectories) {
  const requested = resolve(output);
  try {
    await lstat(requested);
    throw new Error("Desktop output already exists; preserve it and choose a new output directory.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  let ancestor = dirname(requested);
  const suffix = [basename(requested)];
  for (;;) {
    try { ancestor = await realpath(ancestor); break; }
    catch (error) {
      if (error.code !== "ENOENT" || dirname(ancestor) === ancestor) throw error;
      suffix.unshift(basename(ancestor));
      ancestor = dirname(ancestor);
    }
  }
  const destination = resolve(ancestor, ...suffix);
  const repo = await realpath(repository);
  const inputs = await Promise.all(inputDirectories.map(path => realpath(path)));
  if (isWithinDirectory(destination, repo)
    || inputs.some(root => isWithinDirectory(root, destination) || isWithinDirectory(destination, root))) {
    throw new Error("Desktop output cannot overlap its source inputs.");
  }
  return destination;
}

async function hashFile(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

/** Inventory only regular files: links must never smuggle files into a release. */
export async function desktopFileInventory(root) {
  const files = Object.create(null);
  async function visit(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isSymbolicLink()) throw new Error("Desktop distribution cannot contain symbolic links.");
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) {
        const key = relative(root, path).split(sep).join("/");
        if (key === DESKTOP_MANIFEST) continue;
        files[key] = { size: (await lstat(path)).size, sha256: await hashFile(path) };
      } else throw new Error("Desktop distribution contains an unsupported file entry.");
    }
  }
  await visit(root);
  return Object.fromEntries(Object.entries(files).sort(([left], [right]) => left.localeCompare(right, "en")));
}

export function parseDesktopManifest(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)
    || input.schemaVersion !== 1 || input.product !== "MaskPilot Desktop"
    || input.target !== "win32-x64" || typeof input.version !== "string" || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/u.test(input.version)
    || typeof input.electronVersion !== "string" || !/^\d+\.\d+\.\d+$/u.test(input.electronVersion)
    || typeof input.engineProduct !== "string" || !/^(?:Chrome|Chromium)\/\d+\.\d+\.\d+\.\d+$/u.test(input.engineProduct)
    || input.executable !== "MaskPilot.exe" || !input.files || typeof input.files !== "object" || Array.isArray(input.files)) {
    throw new Error("Invalid Desktop distribution manifest.");
  }
  const entries = Object.entries(input.files);
  if (!entries.length || entries.length > 20000) throw new Error("Desktop distribution inventory exceeds its bounds.");
  const identities = new Set();
  for (const [path, record] of entries) {
    if (!path || path === DESKTOP_MANIFEST || /[\\:\x00-\x1f]/u.test(path)
      || path.split("/").some(part => !part || part === "." || part === ".." || /[. ]$/u.test(part))
      || identities.has(path.toLowerCase()) || !record || typeof record !== "object" || Array.isArray(record)
      || !Number.isSafeInteger(record.size) || record.size < 0 || typeof record.sha256 !== "string" || !/^[a-f0-9]{64}$/u.test(record.sha256)) {
      throw new Error("Invalid Desktop distribution file entry.");
    }
    identities.add(path.toLowerCase());
  }
  if (requiredFiles.some(path => !Object.hasOwn(input.files, path))) throw new Error("Desktop distribution is missing a required runtime file.");
  const persistenceAssemblies = entries.filter(([path]) => /^resources\/app\/runtime\/src\/persistence\/native\/p-[a-f0-9]{24}\.dll$/u.test(path));
  if (persistenceAssemblies.length !== 1) throw new Error("Desktop distribution requires exactly one owned persistence assembly.");
  return input;
}

/** Integrity evidence for exact bytes; this is not a code signature. */
export async function verifyDesktopDistribution(directory) {
  const root = await realpath(resolve(directory));
  const manifestPath = join(root, DESKTOP_MANIFEST);
  const state = await lstat(manifestPath);
  if (!state.isFile() || state.isSymbolicLink() || state.size > 4 * 1024 * 1024) throw new Error("Desktop manifest is unavailable or exceeds its bound.");
  const manifest = parseDesktopManifest(JSON.parse(await readFile(manifestPath, "utf8")));
  const actual = await desktopFileInventory(root);
  if (Object.keys(actual).length !== Object.keys(manifest.files).length) throw new Error("Desktop distribution has missing or unexpected files.");
  for (const [path, record] of Object.entries(manifest.files)) {
    if (!isWithinDirectory(root, resolve(root, path)) || !actual[path]
      || actual[path].size !== record.size || actual[path].sha256 !== record.sha256) throw new Error("Desktop distribution integrity check failed.");
  }
  return manifest;
}
