import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const DESKTOP_MANIFEST = "maskpilot-desktop.json";
const requiredFiles = [
  "MaskPilot.exe", "resources/app/package.json", "resources/app/apps/desktop/src/electron-main.js",
  "resources/app/apps/desktop/src/electron-preload.cjs", "resources/app/apps/desktop/src/content-policy.js",
  "resources/app/renderer/index.html", "resources/app/runtime/scripts/local-api/start-local-api.js",
  "resources/app/runtime/node_modules/acorn/package.json", "resources/app/runtime/node_modules/undici/package.json",
  "resources/chromium/chrome.exe", "resources/chromium/maskpilot-runtime.json"
];

/** Match the existing owned Chromium installation ACL, without write grants. */
export async function prepareDesktopChromiumDirectory(directory) {
  if (process.platform !== "win32") throw new Error("Desktop Chromium staging requires Windows.");
  const root = await realpath(resolve(directory));
  if (!(await lstat(root)).isDirectory()) throw new Error("Desktop Chromium staging must be a directory.");
  await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `
$ErrorActionPreference = 'Stop'
$acl = Get-Acl -LiteralPath $env:MASKPILOT_DESKTOP_CHROMIUM_STAGE
foreach ($capability in @(
  'S-1-15-3-1024-3424233489-972189580-2057154623-747635277-1604371224-316187997-3786583170-1043257646',
  'S-1-15-3-1024-2302894289-466761758-1166120688-1039016420-2430351297-4240214049-4028510897-3317428798'
)) {
  $sid = [Security.Principal.SecurityIdentifier]::new($capability)
  $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid,
    [Security.AccessControl.FileSystemRights]::ReadAndExecute,
    ([Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit),
    [Security.AccessControl.PropagationFlags]::None, [Security.AccessControl.AccessControlType]::Allow)
  $acl.AddAccessRule($rule)
}
Set-Acl -LiteralPath $env:MASKPILOT_DESKTOP_CHROMIUM_STAGE -AclObject $acl
`], { env: { ...process.env, MASKPILOT_DESKTOP_CHROMIUM_STAGE: root }, windowsHide: true, timeout: 15000 });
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
