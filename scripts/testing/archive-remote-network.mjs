import assert from "node:assert/strict";
import { artifactDirectory, resolveEngineeringOutput } from "../artifacts/paths.mjs";
import { realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { loadRemoteNetworkObserver, remoteObserverRequest, remoteSnapshot, remoteObserverPublicDescription } from "../../tests/helpers/remote-network-observer.mjs";

export async function publishAcceptanceJson(output, value, runtimeDirectory = artifactDirectory("evidence")) {
  assert.ok(typeof output === "string" && output.length, "Explicit attempt-specific output is required");
  output = resolveEngineeringOutput(output);
  const root = await realpath(runtimeDirectory), parent = await realpath(dirname(resolve(output)));
  const child = relative(root, parent);
  assert.ok(!isAbsolute(child) && child !== ".." && !child.startsWith("../") && !child.startsWith("..\\"), "Evidence output must stay inside runtime");
  assert.match(basename(output), /^[a-zA-Z0-9][a-zA-Z0-9._-]*\.json$/u);
  const target = resolve(parent, basename(output));
  await writeFile(target, JSON.stringify(value, null, 2), { encoding: "utf8", flag: "wx" });
  return target;
}

export async function archiveRemoteNetwork(output) {
  output = resolveEngineeringOutput(output);
  const config = await loadRemoteNetworkObserver(), before = await remoteSnapshot(config), history = {};
  for (const path of ["/logs/dns", "/logs/turn", "/events"]) history[path] = (await remoteObserverRequest(config, path)).body;
  const after = await remoteSnapshot(config);
  assert.equal(before.boot, after.boot, "Observer restarted during export");
  const value = { schemaVersion: 1, capturedAt: new Date().toISOString(),
    purpose: "bounded server history; per-operation complete windows remain separate acceptance evidence",
    endpoints: remoteObserverPublicDescription(config), boot: before.boot, sequenceBefore: before.seq, sequenceAfter: after.seq, history };
  const serialized = JSON.stringify(value);
  for (const field of ["adminKey", "proxyPassword", "turnPassword"]) assert.ok(!serialized.includes(config[field]), "Export contains protected credential material");
  return publishAcceptanceJson(output, value);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  assert.equal(process.argv.length, 4, "Use --output artifacts/evidence/<attempt>.json");
  assert.equal(process.argv[2], "--output");
  const output = await archiveRemoteNetwork(process.argv[3]);
  console.log(JSON.stringify({ output, publishedExclusively: true }));
}
