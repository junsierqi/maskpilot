import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { connectChromiumWebSocket } from "./chromium-cdp.mjs";

// Windows Dawn needs an ANGLE D3D11 device even when its adapter is SwiftShader.
// These flags are isolated positive-control dependencies, never product defaults.
export const nativeGraphicsBackendArgs = Object.freeze(process.platform === "win32"
  ? ["--use-gl=angle", "--use-angle=d3d11-warp"]
  : ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]);

export async function assertNativeGraphicsBackend(port, flags = nativeGraphicsBackendArgs) {
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
  try {
    const info = await browser.send("SystemInfo.getInfo");
    for (const flag of flags) assert.ok(info.commandLine.includes(flag), `Missing actual controlled GPU flag: ${flag}`);
    return info;
  } finally { browser.close(); }
}


export async function nativeWebGpuBackendArgs(executable) {
  const manifest = JSON.parse(await readFile(join(dirname(executable), "maskpilot-runtime.json"), "utf8"));
  const major = Number(/^(?:Chrome|Chromium)\/(\d+)\./u.exec(manifest.engineProduct)?.[1]);
  assert.ok(major === 122 || major === 149, "Qualify a new owned kernel backend before adding it to this fixture");
  const dawn = ["--enable-unsafe-webgpu", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan", "--use-vulkan=swiftshader"];
  // 122's qualified Vulkan setup cannot combine WARP GL with its Dawn adapter.
  return process.platform === "win32" && major === 149 ? [...nativeGraphicsBackendArgs, ...dawn] : dawn;
}
