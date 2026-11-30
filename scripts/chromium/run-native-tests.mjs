import { artifactDirectory, resolveEngineeringOutput } from "../artifacts/paths.mjs";
import "../artifacts/environment.mjs";
import { spawn } from "node:child_process";
import { startStunDependency } from "../../tests/helpers/stun-dependency.mjs";
import { mkdir, mkdtemp, writeFile, lstat, readFile, realpath } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { snapshotNativeEvidence } from "../testing/native-evidence.mjs";

const args=process.argv.slice(2);
if(!args.length)throw new Error("Native test runner requires explicit Node test arguments");
const requestedArgumentSHA256 = createHash("sha256").update(JSON.stringify(args)).digest("hex");
const selectedTests = await validateTestSelection(args);
const evidenceParent = artifactDirectory("evidence", "native-tests");
await mkdir(evidenceParent, { recursive: true });
const evidenceRoot = await mkdtemp(join(evidenceParent, "attempt-"));
const evidenceSource = process.env.MASKPILOT_NATIVE_EVIDENCE_SOURCE
  ? resolveEngineeringOutput(process.env.MASKPILOT_NATIVE_EVIDENCE_SOURCE) : artifactDirectory("tests");
const before = await snapshotNativeEvidence(join(evidenceRoot, "before"), evidenceSource);
console.log(JSON.stringify({ nativeEvidenceAttempt: evidenceRoot, before, selectedTests }));
const dependency=await startStunDependency();
let childOutcome;
try{
  const environment = { ...process.env };
  // A fresh suite must not inherit another Node test worker's internal execution mode.
  if (selectedTests) delete environment.NODE_TEST_CONTEXT;
  const child=spawn(process.execPath,args,{stdio:"inherit",windowsHide:true,env:environment});
  let interrupted;
  const interrupt=signal=>{interrupted??=signal;child.kill(signal);};
  const onInterrupt=()=>interrupt("SIGINT"),onTerminate=()=>interrupt("SIGTERM");
  process.on("SIGINT",onInterrupt);process.on("SIGTERM",onTerminate);
  try{
    const exit=await new Promise((done,reject)=>{child.once("error",reject);child.once("exit",(code,signal)=>done({code,signal}));});
    childOutcome = exit;
    if(interrupted||exit.signal)throw new Error(`Native test child was interrupted: ${interrupted??exit.signal}`);
    process.exitCode=exit.code??1;
  }finally{process.off("SIGINT",onInterrupt);process.off("SIGTERM",onTerminate);}
}finally{
  try {
    let after, snapshotError, selectionError;
    if (selectedTests) {
      try {
        const current = await validateTestSelection(args);
        if (JSON.stringify(current) !== JSON.stringify(selectedTests)) throw new Error("Selected native test inputs changed during execution.");
      } catch {
        selectionError = "Selected native test inputs changed or became unavailable during execution.";
        process.stderr.write(selectionError + "\n"); process.exitCode ||= 1;
      }
    }
    try { after = await snapshotNativeEvidence(join(evidenceRoot, "after"), evidenceSource); }
    catch (error) {
      snapshotError = error instanceof Error ? error.message : String(error);
      process.stderr.write("Native evidence preservation failed: " + snapshotError + "\n");
      process.exitCode ||= 1;
    }
    await writeFile(join(evidenceRoot, "result.json"), JSON.stringify({
      argumentSHA256: createHash("sha256").update(JSON.stringify(args)).digest("hex"),
      requestedArgumentSHA256,
      before, after, childOutcome, snapshotError, selectedTests, selectionError
    }, null, 2));
  } finally {
    await dependency.stop();
  }
}

async function validateTestSelection(arguments_) {
  if (!arguments_.includes("--test")) return undefined;
  const valueOptions = new Set(["--import", "--require", "-r", "--loader", "--experimental-loader", "--test-name-pattern", "--test-skip-pattern",
    "--test-reporter", "--test-reporter-destination", "--test-concurrency", "--test-timeout", "--test-shard", "--test-isolation", "--conditions", "-C"]);
  const booleanOptions = new Set(["--test", "--test-only", "--test-force-exit", "--experimental-test-coverage", "--experimental-test-module-mocks",
    "--enable-source-maps", "--no-warnings", "--trace-warnings", "--trace-uncaught"]);
  const files = [], identities = new Set();
  let literal = false;
  for (let index = 0; index < arguments_.length; index++) {
    const argument = arguments_[index];
    if (!literal && argument === "--") { literal = true; continue; }
    if (!literal && argument.startsWith("-")) {
      if (valueOptions.has(argument) && arguments_[++index] === undefined) throw new Error("Native test option is missing its value.");
      if (!valueOptions.has(argument) && !booleanOptions.has(argument) && !argument.includes("=")) throw new Error("Use supported standalone options or option=value in native test invocations.");
      continue;
    }
    if (/[?*{}\[\]]/u.test(argument)) throw new Error("Native tests require explicit literal file paths, not patterns.");
    let path, bytes;
    try {
      const info = await lstat(argument);
      if (!info.isFile() || info.isSymbolicLink() || info.size > 16 * 1024 * 1024) throw new Error("Invalid test input.");
      path = await realpath(argument); bytes = await readFile(path);
    } catch { throw new Error("A selected native test input is unavailable or is not a bounded regular file."); }
    const identity = process.platform === "win32" ? path.toLowerCase() : path;
    if (/[?*{}\[\]]|[!+@]\(/u.test(path)) throw new Error("Canonical native test input must be a literal path without pattern syntax.");
    if (identities.has(identity)) throw new Error("Native test selection contains duplicate file identities.");
    identities.add(identity); files.push({ path, sha256: createHash("sha256").update(bytes).digest("hex") });
    // Node's test globbing treats Windows backslashes as escapes, even for existing files.
    arguments_[index] = process.platform === "win32" ? path.replace(/\\/gu, "/") : path;
  }
  if (!files.length) throw new Error("Native --test execution requires at least one explicit test file.");
  return files;
}
