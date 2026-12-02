import "../artifacts/environment.mjs";
import { existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { repositoryRoot } from "../artifacts/paths.mjs";

export function checkScriptSyntax(repository = repositoryRoot) {
  const files = { javascript: [], shell: [], powershell: [] };
  function visit(directory) {
    if (!existsSync(directory)) return;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name);
      if (entry.isSymbolicLink()) throw new Error("Script discovery refuses linked entries: " + file);
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile()) {
        const kind = /\.[cm]?js$/u.test(file) ? "javascript" : /\.sh$/u.test(file) ? "shell" : /\.ps1$/u.test(file) ? "powershell" : undefined;
        if (kind) files[kind].push(file);
      }
    }
  }
  for (const directory of ["scripts", "apps/desktop/src", "src/desktop-ui/artifact", "tests"]) visit(join(repository, directory));
  if (!files.javascript.length) throw new Error("No JavaScript inputs found for syntax validation.");
  function run(command, args, input) {
    const result = spawnSync(command, args, { cwd: repository, input, encoding: "utf8", windowsHide: true, timeout: 30000 });
    if (result.error || result.status !== 0) throw new Error(`Syntax check failed: ${command}\n${result.error?.message ?? ""}${result.stdout ?? ""}${result.stderr ?? ""}`);
  }
  for (const file of files.javascript.sort()) run(process.execPath, ["--check", file]);
  const bash = process.platform === "win32" ? join(process.env.ProgramFiles ?? "C:/Program Files", "Git/bin/bash.exe") : "bash";
  for (const file of files.shell.sort()) run(bash, ["-n", file]);
  if (process.platform === "win32" && files.powershell.length) {
    const code = "$ErrorActionPreference='Stop';[Console]::InputEncoding=[Text.UTF8Encoding]::new($false);$paths=ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd());$failed=$false;foreach($path in $paths){$tokens=$null;$issues=$null;[void][Management.Automation.Language.Parser]::ParseFile($path,[ref]$tokens,[ref]$issues);foreach($issue in $issues){[Console]::Error.WriteLine($path+': '+$issue.Message);$failed=$true}};if($failed){exit 1}";
    run("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(code, "utf16le").toString("base64")], JSON.stringify(files.powershell.sort()));
  }
  return { javascript: files.javascript.length, shell: files.shell.length, powershell: process.platform === "win32" ? files.powershell.length : "Windows matrix job only", execution: "syntax-only; scripts were not executed" };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(checkScriptSyntax())); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
