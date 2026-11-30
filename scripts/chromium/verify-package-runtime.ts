import "../artifacts/environment.mjs";
import { resolveEngineeringOutput } from "../artifacts/paths.mjs";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, realpath, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { RUNTIME_ARTIFACT_MANIFEST, parseRuntimeArtifactManifest } from "../../src/browser-carriers/index.js";
import { probeChromiumPackage, verifyChromiumRuntimeArtifact } from "../../src/runtime-adapter/index.js";

const [directoryValue, executableValue] = process.argv.slice(2);
if (!directoryValue || !executableValue) throw new Error("Package directory and executable are required.");
const directory = await realpath(resolveEngineeringOutput(directoryValue));
const executable = await realpath(resolve(executableValue));
const executableRelative = relative(directory, executable).split(sep).join("/");
if (executableRelative.startsWith("../") || executableRelative === ".." || resolve(directory, executableRelative) !== executable) {
  throw new Error("Package executable must belong to the staged package.");
}
const files: Record<string, string> = Object.create(null);
async function inventory(path: string, ancestors = new Set<string>()): Promise<void> {
  const canonical = await realpath(path), child = relative(directory, canonical);
  if (isAbsolute(child) || child === ".." || child.startsWith(`..${sep}`) || ancestors.has(canonical)) {
    throw new Error("Native package link escapes its package or creates a directory cycle.");
  }
  const nextAncestors = new Set(ancestors).add(canonical);
  for (const name of await readdir(path)) {
    const full = join(path, name), entry = await lstat(full);
    const canonicalFile = await realpath(full), child = relative(directory, canonicalFile);
    if (isAbsolute(child) || child === ".." || child.startsWith(`..${sep}`)) throw new Error("Native package link escaped its package.");
    const info = entry.isSymbolicLink() ? await stat(full) : entry;
    if (info.isDirectory()) await inventory(full, nextAncestors);
    else if (info.isFile()) {
      const key = relative(directory, full).split(sep).join("/");
      if (key === RUNTIME_ARTIFACT_MANIFEST) throw new Error("Staged package already contains runtime evidence.");
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(full)) hash.update(chunk);
      files[key] = hash.digest("hex");
    } else throw new Error("Native package contains an unsupported file type.");
  }
}
await inventory(directory);
const result = await probeChromiumPackage(executable);
const manifest = parseRuntimeArtifactManifest({ schemaVersion: 1, product: "MaskPilot", contracts: result.contracts,
  executable: executableRelative, engineProduct: result.engineProduct, files });
await writeFile(join(directory, RUNTIME_ARTIFACT_MANIFEST), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
console.log(`Verified native package contract: ${result.engineProduct}`);

await verifyChromiumRuntimeArtifact(executable);
