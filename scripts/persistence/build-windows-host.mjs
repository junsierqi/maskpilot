import "../artifacts/environment.mjs";
import { artifactDirectory } from "../artifacts/paths.mjs";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { lstat, mkdtemp, open, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { windowsPersistenceHostFiles } from "../../src/persistence/index.ts";

if (process.platform !== "win32") {
  console.log("Windows persistence assembly build is not required on this platform.");
  process.exit(0);
}
try {
  windowsPersistenceHostFiles();
  console.log("Verified current Windows persistence assembly.");
  process.exit(0);
} catch { /* Explicit build repairs generated inputs; runtime reads never do. */ }

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const sourceDirectory = join(root, "src/persistence/native");
const directory = artifactDirectory("builds", "persistence");
if (!(await lstat(directory)).isDirectory() || (await lstat(directory)).isSymbolicLink()) throw new Error("Native persistence source directory is invalid.");
const source = join(sourceDirectory, "file-lease.cs"), sourceInfo = await lstat(source);
if (!sourceInfo.isFile() || sourceInfo.isSymbolicLink() || sourceInfo.size > 65536) throw new Error("Native persistence source is invalid.");
const sourceBytes = await readFile(source), hash = value => createHash("sha256").update(value).digest("hex");
const sourceSHA256 = hash(sourceBytes), parent = await realpath(tmpdir());
const temporary = await mkdtemp(join(parent, "maskpilot-host-build-"));
const pendingManifest = join(directory, `host.json.${randomUUID()}.tmp`);
try {
  const input = join(temporary, "file-lease.cs"), output = join(temporary, "host.dll");
  await writeFile(input, sourceBytes, { flag: "wx", mode: 0o600 });
  const systemRoot = process.env.SystemRoot;
  if (!systemRoot || !isAbsolute(systemRoot)) throw new Error("The Windows system toolchain is unavailable.");
  const script = "$ErrorActionPreference='Stop'\nImport-Module ([IO.Path]::Combine($PSHOME,'Modules/Microsoft.PowerShell.Utility/Microsoft.PowerShell.Utility.psd1'))\n[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)\n$r=ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd())\nAdd-Type -TypeDefinition ([IO.File]::ReadAllText([string]$r.source)) -ReferencedAssemblies @('System.dll','System.Core.dll','System.Security.dll','System.Xml.dll','System.Runtime.Serialization.dll') -OutputAssembly ([string]$r.output) -OutputType Library\n";
  execFileSync(join(systemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-OutputFormat", "Text", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    { windowsHide: true, input: JSON.stringify({ source: input, output }), encoding: "utf8", timeout: 120000, maxBuffer: 1024 * 1024 });
  const assembly = await readFile(output), assemblySHA256 = hash(assembly);
  if (!assembly.length || assembly.length > 1024 * 1024 || hash(await readFile(source)) !== sourceSHA256) throw new Error("Native build inputs changed or output is invalid.");
  const fileName = `p-${assemblySHA256.slice(0, 24)}.dll`, target = join(directory, fileName);
  try {
    const file = await open(target, "wx", 0o600);
    try { await file.writeFile(assembly); await file.sync(); } finally { await file.close(); }
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const deadline = Date.now() + 5000;
    while (hash(await readFile(target)) !== assemblySHA256) {
      if (Date.now() >= deadline) throw new Error("An existing native build artifact has conflicting bytes.");
      await new Promise(done => setTimeout(done, 10));
    }
  }
  const metadata = { schemaVersion: 1, product: "MaskPilot.Persistence.WindowsHost", fileName, sourceSHA256, assemblySHA256 };
  const file = await open(pendingManifest, "wx", 0o600);
  try { await file.writeFile(JSON.stringify(metadata, null, 2) + "\n"); await file.sync(); } finally { await file.close(); }
  const deadline = Date.now() + 5000;
  for (;;) {
    try { await rename(pendingManifest, join(directory, "host.json")); break; }
    catch (error) {
      if (!["EPERM", "EBUSY"].includes(error.code) || Date.now() >= deadline) throw error;
      await new Promise(done => setTimeout(done, 10));
    }
  }
  windowsPersistenceHostFiles();
  console.log(JSON.stringify({ nativePersistenceAssembly: "built and verified", sourceSHA256, assemblySHA256, previousAssembliesPreserved: true }));
} finally {
  await rm(pendingManifest, { force: true });
  const actual = await realpath(temporary);
  if (dirname(actual).toLowerCase() !== parent.toLowerCase() || !basename(actual).startsWith("maskpilot-host-build-")) throw new Error("Native build cleanup target is not owned.");
  await rm(actual, { recursive: true, force: true });
}
