import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

export function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(path) : /\.(?:[cm]?js|ts)$/.test(entry.name) ? [path] : [];
  }).sort();
}

export function readModuleSource(module, { composition = false } = {}) {
  const root = join(process.cwd(), "src", module);
  return sourceFiles(root)
    .filter(file => composition || !/^composition(?:\.ts|[\\/])/.test(relative(root, file)))
    .map(file => readFileSync(file, "utf8")).join("\n");
}

export function readRendererSource() {
  return sourceFiles(join(process.cwd(), "src", "desktop-ui", "artifact"))
    .filter(file => !/[\\/](?:model|locales)\.js$/.test(file))
    .map(file => readFileSync(file, "utf8")).join("\n");
}
