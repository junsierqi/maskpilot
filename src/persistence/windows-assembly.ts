import { createHash } from "node:crypto";
import { closeSync, lstatSync, openSync, readSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function boundedBytes(path: string, maximum: number): Buffer {
  const info = lstatSync(path);
  if (!info.isFile() || info.isSymbolicLink() || info.size > maximum) throw new Error("Invalid native persistence dependency.");
  const file = openSync(path, "r");
  try {
    const bytes = Buffer.alloc(maximum + 1); let length = 0;
    while (length < bytes.length) {
      const count = readSync(file, bytes, length, bytes.length - length, length);
      if (!count) break;
      length += count;
    }
    if (length > maximum) throw new Error("Native persistence dependency exceeds its bound.");
    return bytes.subarray(0, length);
  } finally { closeSync(file); }
}

/** Build/package inputs are immutable names; reads never compile or repair code. */
export function windowsPersistenceHostFiles(): { readonly source: string; readonly assembly: string; readonly manifest: string } {
  try {
    const entry = fileURLToPath(import.meta.url), moduleDirectory = dirname(entry);
    const sourceDirectory = join(moduleDirectory, "native");
    const sourceCheckout = extname(entry) === ".ts" && basename(moduleDirectory) === "persistence" && basename(dirname(moduleDirectory)) === "src";
    const directory = sourceCheckout ? resolve(moduleDirectory, "../../artifacts/builds/persistence") : sourceDirectory;
    const source = join(sourceDirectory, "file-lease.cs"), manifest = join(directory, "host.json");
    const record = JSON.parse(boundedBytes(manifest, 4096).toString("utf8")) as Record<string, unknown>;
    if (Object.keys(record).some(key => !["schemaVersion", "product", "fileName", "sourceSHA256", "assemblySHA256"].includes(key))
        || record.schemaVersion !== 1 || record.product !== "MaskPilot.Persistence.WindowsHost" || typeof record.fileName !== "string"
        || !/^p-[a-f0-9]{24}\.dll$/u.test(record.fileName) || typeof record.sourceSHA256 !== "string" || !/^[a-f0-9]{64}$/u.test(record.sourceSHA256)
        || typeof record.assemblySHA256 !== "string" || !/^[a-f0-9]{64}$/u.test(record.assemblySHA256)) throw new Error("Invalid dependency manifest.");
    const assembly = join(directory, record.fileName);
    if (createHash("sha256").update(boundedBytes(source, 65536)).digest("hex") !== record.sourceSHA256
        || createHash("sha256").update(boundedBytes(assembly, 1024 * 1024)).digest("hex") !== record.assemblySHA256) throw new Error("Native dependency hash mismatch.");
    return { source, assembly, manifest };
  } catch { throw new Error("Windows persistence dependency is missing, corrupt or incompatible. Run the native persistence build before starting a source checkout, or restore the complete Desktop package."); }
}
