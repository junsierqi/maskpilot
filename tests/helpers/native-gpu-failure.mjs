import { connectChromiumWebSocket } from "./chromium-cdp.mjs";

/** Read-only diagnostics after a mismatch; never warm or retry the tested request. */
export async function nativeGpuFailure(port, page) {
  const renderingWarnings = await nativeRenderingWarnings(page);
  let browser;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) });
    const version = await response.json();
    browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
    const { gpu } = await browser.send("SystemInfo.getInfo");
    if (!gpu || typeof gpu !== "object") return { unavailable: true, renderingWarnings };
    const attributes = gpu.auxAttributes ?? {};
    return { nativeProduct: version.Browser, renderingWarnings,
      devices: gpu.devices?.map(({ vendorId, deviceId, vendorString, deviceString, driverVendor, driverVersion }) =>
        ({ vendorId, deviceId, vendorString, deviceString, driverVendor, driverVersion })),
      featureStatus: gpu.featureStatus,
      attributes: Object.fromEntries(["gl_renderer", "gl_vendor", "gl_version", "displayType", "inProcessGpu", "sandboxed", "vulkan_version", "processCrashCount", "initializationTime"]
        .filter(key => Object.hasOwn(attributes, key)).map(key => [key, attributes[key]])) };
  } catch (error) { return { unavailable: true, renderingWarnings, errorName: error instanceof Error ? error.name : "unknown" }; }
  finally { browser?.close(); }
}

async function nativeRenderingWarnings(page) {
  if (!page) return { unavailable: true };
  const entries = [];
  const release = page.on("Log.entryAdded", ({ entry }) => {
    if (entry?.source === "rendering" && typeof entry.text === "string" && entries.length < 16) {
      entries.push({ level: entry.level, text: entry.text.slice(0, 4096) });
    }
  });
  try { await page.send("Log.enable"); return { entries }; }
  catch { return { unavailable: true, entries }; }
  finally { release(); await page.send("Log.disable").catch(() => {}); }
}
