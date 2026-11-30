import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, toNamespacedPath } from "node:path";
import test from "node:test";
import { readRendererConfigurationSwitches } from "./helpers/chromium-child-config.mjs";

test("actual Windows argv observation contains extended and Unicode paths and excludes foreign bindings", { skip: process.platform !== "win32", timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-child-config-observation-中-"));
  try {
    const outside = join(root, "foreign-root"); await mkdir(outside);
    for (const extended of [false, true]) {
      const profileId = `controlled-child-${process.pid}-${extended}`;
      const configuration = join(root, "runtime.json"), snapshot = '{"fixture":true}';
      const child = spawn(process.execPath, ["-e", 'console.log("ready");setInterval(()=>{},1000)', "--", "--type=renderer",
        "--maskpilot-profile-id=" + profileId, "--maskpilot-runtime-config=" + (extended ? toNamespacedPath(configuration) : configuration),
        "--maskpilot-renderer-config=" + snapshot], { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
      const ended = new Promise((resolve, reject) => { child.once("error", reject); child.once("exit", resolve); });
      try {
        await new Promise((resolve, reject) => { child.once("error", reject); child.stdout.once("data", resolve); });
        const input = { root, executablePath: process.execPath, profileId };
        assert.deepEqual(await readRendererConfigurationSwitches(input), [snapshot]);
        await assert.rejects(readRendererConfigurationSwitches({ ...input, profileId: profileId + "-foreign" }), /must be observable/);
        if (extended) {
          await assert.rejects(readRendererConfigurationSwitches({ ...input, root: outside }), /must be observable/);
          await assert.rejects(readRendererConfigurationSwitches({ ...input, executablePath: process.execPath + ".foreign" }), /must be observable/);
        }
      } finally { child.kill(); await ended; }
    }
  } finally { await rm(root, { recursive: true, force: true }); }
  // Controlled Node argv proves the observation helper, not a native browser or Desktop workflow.
});
