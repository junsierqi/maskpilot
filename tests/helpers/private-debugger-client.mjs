import { artifactDirectory } from "../../scripts/artifacts/paths.mjs";
import { realpathSync } from "node:fs";
import { lstat, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, resolve, sep } from "node:path";

// Fixture clients authenticate real network requests; no response or browser API is replaced.
export const unauthenticatedDebuggerFetch = globalThis.fetch.bind(globalThis);
const roots = new Set();
const temporary = realpathSync.native(tmpdir()).toLowerCase();
let installed = false;
const ordinary = value => value.startsWith("\\\\?\\UNC\\") ? "\\\\" + value.slice(8) : value.startsWith("\\\\?\\") ? value.slice(4) : value;

export function registerPrivateDebuggerFixture(path) {
  if (typeof path !== "string") return;
  let candidate = resolve(ordinary(path));
  for (let depth = 0; depth < 12 && dirname(candidate) !== candidate; depth++, candidate = dirname(candidate)) {
    if (!basename(candidate).startsWith("maskpilot-")) continue;
    try {
      const canonical = ordinary(realpathSync.native(candidate));
      if (dirname(canonical).toLowerCase() === temporary) { roots.add(canonical); install(); return; }
    } catch { /* The owning fixture root may not exist yet. */ }
  }
  const runtime = resolve(artifactDirectory("tests"));
  const value = resolve(ordinary(path));
  if (value.startsWith(runtime + sep)) { roots.add(value); install(); }
}

async function* capabilities(port) {
  const found = new Set(), queue = [...roots].map(directory => ({ directory, depth: 0 }));
  let visited = 0;
  for (let index = 0; index < queue.length && visited < 512; index++) {
    const { directory, depth } = queue[index];
    if (depth > 7) continue;
    visited++;
    let entries;
    try { const info = await lstat(directory); if (!info.isDirectory() || info.isSymbolicLink()) continue; entries = await readdir(directory, { withFileTypes: true }); }
    catch { continue; }
    if (entries.some(entry => entry.name === "DevToolsActivePort" && entry.isFile())) {
      try {
        const file = resolve(directory, "DevToolsActivePort"), info = await lstat(file);
        if (info.isFile() && !info.isSymbolicLink() && info.size <= 1024) {
          const lines = (await readFile(file, "utf8")).split(/\r?\n/u);
          if (lines[0] === String(port) && /^\/devtools\/browser\/[A-Za-z0-9_-]{1,128}$/u.test(lines[1] ?? "") && !found.has(lines[1])) {
            found.add(lines[1]); yield lines[1];
          }
        }
      } catch { /* An exited fixture may disappear during cleanup. */ }
    }
    if (depth < 7) for (const entry of entries) if (entry.isDirectory() && !entry.isSymbolicLink()) queue.push({ directory: resolve(directory, entry.name), depth: depth + 1 });
  }
}

export async function privateDebuggerHeaders(endpoint) {
  const url = new URL(endpoint);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !url.port) return {};
  for await (const capability of capabilities(Number(url.port))) {
    const headers = { "x-maskpilot-debug-capability": capability };
    const response = await unauthenticatedDebuggerFetch(`http://127.0.0.1:${url.port}/json/version`, {
      headers, redirect: "error", signal: AbortSignal.timeout(2000)
    });
    if (response.status === 200) { await response.body?.cancel(); return headers; }
    await response.body?.cancel();
  }
  return {};
}

// Independent fixture readers authenticate the real production transport explicitly.
export async function bindPrivateDebuggerFixture(origin, { allowUnowned = false } = {}) {
  const headers = await privateDebuggerHeaders(origin);
  const capability = headers["x-maskpilot-debug-capability"];
  if (!capability) {
    if (allowUnowned) return () => {};
    throw new Error("The independent fixture client could not find its private native capability.");
  }
  const { bindChromiumDebuggerCapability } = await import("../../src/runtime-adapter/chromium-connection.ts");
  const endpoint = new URL(origin);
  return bindChromiumDebuggerCapability(endpoint, `ws://${endpoint.host}${capability}`);
}

function install() {
  if (installed) return;
  installed = true;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !url.port || !url.pathname.startsWith("/json")) return unauthenticatedDebuggerFetch(input, init);
    const explicit = new Headers(input instanceof Request ? input.headers : undefined);
    new Headers(init?.headers).forEach((value, key) => explicit.set(key, value));
    if (explicit.has("x-maskpilot-debug-capability")) return unauthenticatedDebuggerFetch(input, init);
    const headers = await privateDebuggerHeaders(url);
    for (const [key, value] of Object.entries(headers)) explicit.set(key, value);
    return unauthenticatedDebuggerFetch(input, { ...init, headers: explicit, redirect: "error" });
  };
}
