import "../artifacts/environment.mjs";
import { readdir } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

async function discover(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await discover(path));
    else if (entry.isFile() && /\.test\.[cm]?js$/u.test(entry.name)) files.push(relative(root, path));
  }
  return files;
}

try {
  const selectedConcurrency = process.env.MASKPILOT_REPOSITORY_TEST_CONCURRENCY ?? "4";
  if (!/^[1-4]$/u.test(selectedConcurrency)) throw new Error("Repository file concurrency must be an integer between 1 and 4.");
  const files = (await discover(join(root, "tests"))).sort();
  if (!files.length) throw new Error("No canonical repository test files were found under tests/.");
  // Files launch native tools and sidecars themselves; CPU-width fanout overcommits those children.
  const environment = { ...process.env }; delete environment.NODE_TEST_CONTEXT;
  console.log(JSON.stringify({ repositoryFileConcurrency: Number(selectedConcurrency), canonicalFiles: files.length }));
  const child = spawn(process.execPath, ["--test", `--test-concurrency=${selectedConcurrency}`, ...files], { cwd: root, stdio: "inherit", windowsHide: true, env: environment });
  child.once("error", error => { process.stderr.write(`Repository test runner could not start: ${error.message}\n`); process.exitCode = 1; });
  child.once("exit", code => { process.exitCode = Number.isInteger(code) ? code : 1; });
} catch (error) {
  process.stderr.write(`Repository test discovery failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
}
