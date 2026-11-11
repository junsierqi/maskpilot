import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { platform } from "node:os";

type TargetOs = "win" | "mac" | "linux";

/** A selected package remains selected even before its build is available. */
export async function resolveProductExecutablePath(options: {
  readonly repoRoot?: string;
  readonly explicitPath?: string;
  readonly targetOs?: TargetOs;
} = {}): Promise<string> {
  const root = resolve(options.repoRoot ?? process.cwd());
  const explicit = options.explicitPath ?? process.env.MASKPILOT_CHROMIUM_PATH;
  if (explicit) return resolve(root, explicit);
  const target = options.targetOs ?? (platform() === "win32" ? "win" : platform() === "darwin" ? "mac" : "linux");
  let text: string;
  try { text = await readFile(join(root, "config/chromium/chromium-paths.local.json"), "utf8"); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return packagedExecutablePath(root, "browser/chromium/dist", target);
    throw new Error("Local Chromium runtime configuration is unreadable.");
  }
  let config: unknown;
  try { config = JSON.parse(text); }
  catch { throw new Error("Local Chromium runtime configuration is invalid."); }
  if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Local Chromium runtime configuration must be an object.");
  const values = config as Record<string, unknown>;
  if (values.distDir !== undefined && (typeof values.distDir !== "string" || !values.distDir.trim())) {
    throw new Error("Local Chromium runtime configuration has an invalid distDir.");
  }
  if (values.targetOs !== undefined && values.targetOs !== "win" && values.targetOs !== "mac" && values.targetOs !== "linux") {
    throw new Error("Local Chromium runtime configuration has an invalid targetOs.");
  }
  return packagedExecutablePath(root, values.distDir as string | undefined ?? "browser/chromium/dist", values.targetOs as TargetOs | undefined ?? target);
}

function packagedExecutablePath(repoRoot: string, distDir: string, targetOs: TargetOs): string {
  const root = resolve(repoRoot, distDir);
  if (targetOs === "win") return join(root, "win64-dev", "chrome.exe");
  if (targetOs === "mac") return join(root, "macos-dev", "Chromium.app", "Contents", "MacOS", "Chromium");
  return join(root, "linux-dev", "chrome");
}
