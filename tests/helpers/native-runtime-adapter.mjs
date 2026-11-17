import { register } from "tsx/esm/api";
import { registerPrivateDebuggerFixture } from "./private-debugger-client.mjs";
register();
const { createChromiumProcessRuntimeAdapter: createAdapter } = await import("../../src/runtime-adapter/index.ts");
const { assertRuntimeLaunchArgumentsSafe } = await import("../../src/runtime-settings/index.ts");
const { protectWindowsDirectory } = await import("../../src/persistence/index.ts");

// Test composition supplies the same owner validator as the actual Local API entry.
export function createChromiumProcessRuntimeAdapter(input = {}) {
  registerPrivateDebuggerFixture(input.defaultUserDataRoot);
  const adapter = createAdapter({ ...input, validateLaunchArguments: assertRuntimeLaunchArgumentsSafe,
    protectOwnedDirectory: process.platform === "win32" ? (path, cache) => protectWindowsDirectory(path, "data", cache) : undefined });
  const launch = adapter.launch.bind(adapter);
  adapter.launch = request => {
    registerPrivateDebuggerFixture(request.userDataDir ?? request.userDataRoot ?? request.runtimeConfigPath);
    return launch(request);
  };
  return adapter;
}
