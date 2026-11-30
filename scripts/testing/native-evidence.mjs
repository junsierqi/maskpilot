import { artifactDirectory } from "../artifacts/paths.mjs";
import { resolveEngineeringOutput } from "../artifacts/paths.mjs";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, lstat, mkdir, readdir, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const evidenceDirectories = [
  "mp-078-do-not-track", "mp-078-gpu-constraints", "mp-078-media-metadata",
  "mp-078-permission-release", "mp-078-speech-playback",
  "mp-078-fingerprint/android-native-parser", "mp-078-fingerprint/android-e3-trial-1",
  "capacity-observations"
];
const supported = name => /\.(?:json|png)$/u.test(name);
const within = (root, path) => {
  const child = relative(root, path);
  return child === "" || !isAbsolute(child) && child !== ".." && !child.startsWith(".." + sep);
};
async function hash(path) {
  const value = createHash("sha256");
  for await (const chunk of createReadStream(path)) value.update(chunk);
  return value.digest("hex");
}

/** Preserve exact available fixture bytes; never infer their original attempt. */
export async function snapshotNativeEvidence(destination, runtimeRoot = resolve(artifactDirectory("tests"))) {
  try { destination = resolveEngineeringOutput(destination); }
  catch (cause) { throw new Error("Native evidence snapshots must use a separate owned managed output directory.", { cause }); }
  const root = await realpath(runtimeRoot);
  const parent = await realpath(dirname(resolve(destination)));
  const target = join(parent, basename(resolve(destination)));
  if ((!within(root, target) && !within(artifactDirectory("evidence"), target)) || target === root
      || evidenceDirectories.some(path => within(join(root, path), target))) {
    throw new Error("Native evidence snapshots must use a separate owned runtime directory.");
  }
  const paths = [];
  async function select(directory, top = false) {
    if (relative(directory, await realpath(directory)) !== "") {
      throw new Error("Native evidence cannot traverse a linked evidence directory.");
    }
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (top && !/^(?:mp-\d{3}-|product-|catalog-native-|network-flush-)/u.test(entry.name)) continue;
      if (entry.isSymbolicLink()) {
        if (supported(entry.name)) throw new Error("Native evidence cannot follow a linked artifact.");
        continue;
      }
      if (!top && entry.isDirectory()) await select(path);
      else if (entry.isFile() && supported(entry.name)) paths.push(path);
    }
  }
  await select(root, true);
  const missing = [];
  for (const path of evidenceDirectories) {
    const source = join(root, path);
    let state;
    try { state = await lstat(source); }
    catch (error) { if (error.code === "ENOENT") { missing.push(path); continue; } throw error; }
    if (state.isSymbolicLink() || !state.isDirectory()) throw new Error("Native evidence directory is not a regular directory.");
    await select(source);
  }
  if (paths.length > 5000) throw new Error("Native evidence exceeds its file count bound.");
  const records = [], states = [];
  let total = 0;
  for (const path of paths.sort()) {
    const state = await lstat(path);
    total += state.size;
    if (!state.isFile() || state.isSymbolicLink() || state.size > 64 * 1024 * 1024 || total > 512 * 1024 * 1024) {
      throw new Error("Native evidence exceeds its regular-file or byte bounds: " + relative(root, path)
        + " (file=" + state.size + ", total=" + total + ").");
    }
    states.push(state);
  }
  await mkdir(target);
  for (const [index, path] of paths.entries()) {
    const key = relative(root, path);
    const copy = join(target, "files", key);
    await mkdir(dirname(copy), { recursive: true });
    await copyFile(path, copy);
    const after = await lstat(path), before = states[index];
    if (!after.isFile() || after.isSymbolicLink() || before.size !== after.size || before.mtimeMs !== after.mtimeMs
        || await hash(path) !== await hash(copy)) throw new Error("Native evidence changed while being preserved.");
    records.push({ path: key.split(sep).join("/"), size: before.size, sha256: await hash(copy), modifiedAt: before.mtime.toISOString() });
  }
  const manifest = { schemaVersion: 1, capturedAt: new Date().toISOString(),
    provenance: "Exact available fixture bytes at capture; original attempt attribution is not inferred.",
    sourceRoot: root, files: records, missingDirectories: missing };
  await writeFile(join(target, "snapshot.json"), JSON.stringify(manifest, null, 2), { flag: "wx" });
  return { directory: target, files: records.length, bytes: total };
}
