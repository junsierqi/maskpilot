import { isAbsolute } from "node:path";
import "../artifacts/environment.mjs";
import { resolveEngineeringOutput } from "../artifacts/paths.mjs";
import { protectWindowsDirectory } from "../../src/persistence/index.js";

// Packaging has already checked ownership and overlap of its newly created staging root.
const [purpose, directory, ...unexpected] = process.argv.slice(2);
if (purpose !== "installation" || !directory || !isAbsolute(directory) || unexpected.length) {
  throw new Error("Use installation and an absolute owned staging directory.");
}
await protectWindowsDirectory(resolveEngineeringOutput(directory), "installation");
