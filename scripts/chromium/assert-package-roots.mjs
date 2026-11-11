import { lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

function canonicalExistingParent(value) {
  let cursor = resolve(value);
  const suffix = [];
  for (;;) {
    try { lstatSync(cursor); }
    catch (error) {
      if (error?.code !== "ENOENT") throw error;
      const parent = dirname(cursor);
      if (parent === cursor) throw error;
      suffix.unshift(cursor.slice(parent.length).replace(/^[\\/]+/u, ""));
      cursor = parent;
      continue;
    }
    return resolve(realpathSync(cursor), ...suffix);
  }
}

function contains(parent, child) {
  const part = relative(parent, child);
  return part === "" || !isAbsolute(part) && part !== ".." && !part.startsWith(".." + sep);
}

/** Packaging must never publish into, copy into, or replace protected source/build data. */
export function assertPackageRoots(target, protectedPaths) {
  if (typeof target !== "string" || !target.trim() || !Array.isArray(protectedPaths) || !protectedPaths.length ||
      protectedPaths.some(path => typeof path !== "string" || !path.trim())) throw new Error("Package paths must be nonempty.");
  const targets = [resolve(target), canonicalExistingParent(target)];
  for (const protectedPath of protectedPaths) {
    const roots = [resolve(protectedPath), canonicalExistingParent(protectedPath)];
    for (const packagePath of targets) for (const root of roots) {
      if (contains(packagePath, root) || contains(root, packagePath)) throw new Error("Package target overlaps a protected Chromium source or build root.");
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  assertPackageRoots(process.argv[2], process.argv.slice(3));
}
