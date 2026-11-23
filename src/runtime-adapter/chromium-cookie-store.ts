import { ChromiumCommandError, type ChromiumConnection } from "./chromium-connection.js";
import { RuntimeCookieStoreUnavailableError, RuntimeCookieEncodingUnsupportedError } from "./model.js";
import { COOKIE_ENCODING_RUNTIME_CONTRACT } from "../browser-carriers/index.js";
import { readChromiumMediaMetadataState } from "./chromium-media-metadata.js";

export async function assertChromiumCookieEncodingReady(connection: ChromiumConnection): Promise<void> {
  let supported: boolean;
  try { supported = (await readChromiumMediaMetadataState(connection)).contracts.includes(COOKIE_ENCODING_RUNTIME_CONTRACT); }
  catch (error) { throw new RuntimeCookieEncodingUnsupportedError("runtime", { cause: error }); }
  if (!supported) throw new RuntimeCookieEncodingUnsupportedError("runtime");
}

export async function assertChromiumCookieStoreReady(connection: ChromiumConnection): Promise<"ready" | "memory-only"> {
  let response: unknown;
  try { response = await connection.send("Storage.getCookieStoreState"); }
  catch (error) {
    const unsupported = error instanceof ChromiumCommandError && error.protocolCode === -32601;
    throw new RuntimeCookieStoreUnavailableError(unsupported ? "unsupported" : "unavailable", { cause: error });
  }
  if (!response || typeof response !== "object" || Array.isArray(response) || !("state" in response) || typeof response.state !== "string") {
    throw new RuntimeCookieStoreUnavailableError("unsupported");
  }
  if (response.state === "ready" || response.state === "memory-only") return response.state;
  throw new RuntimeCookieStoreUnavailableError("unavailable");
}
