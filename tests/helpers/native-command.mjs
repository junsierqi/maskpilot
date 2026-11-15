import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);

/** Keep active API/CDP sockets responsive while collecting fresh native evidence. */
export async function runBoundedNativeCommand(executable, args, options) {
  if (!Number.isInteger(options?.timeout) || options.timeout < 1 || options.timeout > 2147483647) {
    throw new TypeError("Native observation commands require a positive bounded timeout.");
  }
  return execute(executable, args, { ...options, encoding: "utf8", shell: false, windowsHide: true });
}

export async function runNativeObservationCommand(executable, args, options) {
  return (await runBoundedNativeCommand(executable, args, options)).stdout;
}
