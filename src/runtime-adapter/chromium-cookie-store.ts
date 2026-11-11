import { ChromiumCommandError, type ChromiumConnection } from "./chromium-connection.js";
import { RuntimeCookieStoreUnavailableError } from "./model.js";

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
