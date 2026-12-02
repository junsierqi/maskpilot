import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { createArtifactAttempt } from "../scripts/artifacts/paths.mjs";
import { checkScriptSyntax } from "../scripts/testing/check-script-syntax.mjs";

test("syntax checking parses valid scripts without running them and rejects real parser failures", () => {
  const root = createArtifactAttempt("tests", "script-syntax");
  fs.mkdirSync(path.join(root, "scripts"));
  const file = path.join(root, "scripts/probe.mjs"), shell = path.join(root, "scripts/probe.sh");
  try {
    fs.writeFileSync(file, "throw new Error('must not execute');\n");
    fs.writeFileSync(shell, "#!/usr/bin/env bash\nexit 99\n");
    assert.equal(checkScriptSyntax(root).javascript, 1);
    fs.writeFileSync(file, "const = ;\n");
    assert.throws(() => checkScriptSyntax(root), /Syntax check failed/);
    fs.writeFileSync(file, "throw new Error('must not execute');\n");
    fs.writeFileSync(shell, "if then\n");
    assert.throws(() => checkScriptSyntax(root), /Syntax check failed/);
    fs.writeFileSync(shell, "exit 99\n");
    if (process.platform === "win32") {
      fs.writeFileSync(path.join(root, "scripts/probe.ps1"), "function Broken {\n");
      assert.throws(() => checkScriptSyntax(root), /Syntax check failed/);
      fs.writeFileSync(path.join(root, "scripts/probe.ps1"), "throw 'must not execute'\n");
    }
    const previous = process.env.PATH;
    try {
      process.env.PATH = "";
      assert.throws(() => checkScriptSyntax(root), /Syntax check failed/);
    } finally { if (previous === undefined) delete process.env.PATH; else process.env.PATH = previous; }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("shell configuration accepts absolute and repository-relative paths from another cwd", () => {
  const root = createArtifactAttempt("tests", "shell-config");
  fs.mkdirSync(path.join(root, "config"));
  fs.writeFileSync(path.join(root, "config/space name.json"), "{}");
  const bash = process.platform === "win32" ? path.join(process.env.ProgramFiles ?? "C:/Program Files", "Git/bin/bash.exe") : "bash";
  const code = `set -euo pipefail
if command -v cygpath >/dev/null 2>&1; then MP_ROOT="$(cygpath -u "$MP_ROOT")"; MP_COMMON="$(cygpath -u "$MP_COMMON")"; fi
source "$MP_COMMON"
expected="$MP_ROOT/config/space name.json"
test "$(load_config_path "$MP_ROOT" 'config/space name.json')" = "$expected"
test "$(load_config_path "$MP_ROOT" "$expected")" = "$expected"
if (load_config_path "$MP_ROOT" 'config/missing.json'); then exit 99; fi
echo CONFIG_PATH_CONTROLS_OK`;
  try {
    const result = spawnSync(bash, ["-c", code], { cwd: path.join(root, "config"), env: { ...process.env, MP_ROOT: root, MP_COMMON: path.resolve("scripts/chromium/_common.sh") }, encoding: "utf8", windowsHide: true, timeout: 15000 });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /CONFIG_PATH_CONTROLS_OK/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
