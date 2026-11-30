import "./environment.mjs";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { createArtifactAttempt, repositoryRoot, resolveEngineeringOutput } from "./paths.mjs";

const within = (root, file) => {
  const relative = path.relative(root, file);
  return relative === "" || !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep);
};

/** The whole compiler tree and current local inputs are never cleanup targets. */
export function protectedArtifactInputs(repository = repositoryRoot) {
  const protectedPaths = [path.join(repository, "artifacts/builds")];
  let configurations = 0;
  for (const directory of ["config/chromium", "artifacts/builds"]) {
    const parent = path.join(repository, directory);
    if (!fs.existsSync(parent)) continue;
    for (const name of fs.readdirSync(parent).filter(name => /^chromium-paths(?:-[0-9]+)?\.local\.json$/u.test(name))) {
      const file = path.join(parent, name), record = JSON.parse(fs.readFileSync(file, "utf8"));
      for (const key of ["buildDir", "distDir"]) {
        const category = key === "buildDir" ? "builds" : "packages";
        protectedPaths.push(resolveEngineeringOutput(record[key], { repository, category }));
      }
      if (within(path.join(repository, "artifacts"), file)) protectedPaths.push(file);
      configurations++;
    }
  }
  if (!configurations) throw new Error("Artifact retirement requires an existing current local build configuration.");
  return protectedPaths;
}

/** Validate every target before making any destructive change. */
export function validateArtifactRetirement(targets, { repository = repositoryRoot } = {}) {
  if (!Array.isArray(targets) || !targets.length) throw new Error("An explicit nonempty retirement target list is required.");
  const repo = fs.realpathSync(repository), root = path.join(repo, "artifacts"), protectedPaths = protectedArtifactInputs(repo);
  const selected = targets.map(value => {
    const target = resolveEngineeringOutput(value, { repository: repo }), parts = path.relative(root, target).split(path.sep);
    const category = process.platform === "win32" ? parts[0].toLowerCase() : parts[0];
    if (!["archive", "evidence", "tests", "builds", "packages", "scratch"].includes(category)
        || ["builds", "packages", "scratch"].includes(category) && parts.length !== 2) {
      throw new Error("Retirement requires a classified historical root or an immediate build/package/scratch child.");
    }
    if (protectedPaths.some(protectedPath => within(target, protectedPath) || within(protectedPath, target))) {
      throw new Error("Retirement overlaps current configured build,package or generated dependency inputs.");
    }
    return target;
  });
  for (let i = 0; i < selected.length; i++) for (let j = i + 1; j < selected.length; j++) {
    if (within(selected[i], selected[j]) || within(selected[j], selected[i])) throw new Error("Retirement targets overlap or repeat.");
  }
  return selected;
}

function assertInactive(target) {
  if (process.platform !== "win32") throw new Error("Artifact retirement requires the qualified Windows process-ownership provider.");
  const temporary = createArtifactAttempt("scratch", "prune-ownership"), input = path.join(temporary, "sources.json");
  try {
    fs.writeFileSync(input, JSON.stringify([target]), { flag: "wx" });
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-File",
      path.join(repositoryRoot, "scripts/artifacts/assert-inactive.ps1"), "-SourceList", input],
    { windowsHide: true, stdio: "pipe", timeout: 30000 });
  } catch (cause) {
    throw new Error("Retirement live-process ownership check refused the target.", { cause });
  } finally {
    fs.unlinkSync(input);
    fs.rmdirSync(temporary);
  }
}

export async function retireArtifacts(targets, options = {}) {
  const selected = validateArtifactRetirement(targets, options), receipts = [];
  for (const target of selected) {
    // Re-read current inputs and physical ancestors immediately before removal.
    validateArtifactRetirement([target], options);
    let state;
    try { state = fs.lstatSync(target, { bigint: true }); }
    catch (error) { if (error.code !== "ENOENT") throw error; receipts.push({ target, alreadyAbsent: true }); continue; }
    if (state.isSymbolicLink()) throw new Error("Linked retirement roots are refused.");
    assertInactive(target);
    const fresh = fs.lstatSync(target, { bigint: true });
    if (fresh.dev !== state.dev || fresh.ino !== state.ino) throw new Error("Retirement root identity changed.");
    validateArtifactRetirement([target], options);
    console.log(JSON.stringify({ stage: "removing", target }));
    // Node removes child junction entries without following their targets.
    await fs.promises.rm(target, { recursive: state.isDirectory(), force: false, maxRetries: 3, retryDelay: 150 });
    if (fs.existsSync(target)) throw new Error("Retirement target remains present.");
    const receipt = { target, removed: true, device: String(state.dev), fileId: String(state.ino) };
    receipts.push(receipt);
    console.log(JSON.stringify({ stage: "removed", ...receipt }));
  }
  return receipts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    if (process.argv[2] !== "--plan" || process.argv.length !== 4) throw new Error("Use --plan <managed explicit retirement JSON>.");
    const plan = JSON.parse(fs.readFileSync(resolveEngineeringOutput(process.argv[3]), "utf8"));
    if (plan.schemaVersion !== 1 || plan.authorization !== "explicit-maintainer-retirement") throw new Error("Explicit maintainer retirement authorization is required.");
    const receipts = await retireArtifacts(plan.targets);
    console.log(JSON.stringify({ accepted: true, receipts }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
