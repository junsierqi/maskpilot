import type { RuntimeSession } from "./model.js";
import { withChromiumConnection } from "./chromium-connection.js";
import { assertChromiumCookieStoreReady, assertChromiumCookieEncodingReady } from "./chromium-cookie-store.js";
import { portableCookieForNative, portableCookieFromNative } from "./portable-cookies.js";

export interface RuntimeCookie {
  readonly name: string;
  readonly value: string;
  readonly domain?: string;
  readonly url?: string;
  readonly path?: string;
  readonly secure?: boolean;
  readonly httpOnly?: boolean;
  readonly sameSite?: "Strict" | "Lax" | "None";
  readonly expires?: number | string;
  readonly partitionKey?: { readonly topLevelSite: string; readonly hasCrossSiteAncestor?: boolean };
  readonly priority?: "Low" | "Medium" | "High";
  readonly sameParty?: boolean;
  readonly sourceScheme?: "Unset" | "NonSecure" | "Secure";
  readonly sourcePort?: number;
}

export interface RuntimeCookieRequest {
  readonly sessionId: string;
  readonly profileId: string;
  readonly operation: "import" | "export" | "clear";
  readonly cookies?: readonly RuntimeCookie[];
}

export interface RuntimeCookieResult {
  readonly cookies: readonly RuntimeCookie[];
}

export async function executeChromiumCookieOperation(session: RuntimeSession, request: RuntimeCookieRequest): Promise<RuntimeCookieResult> {
  return withChromiumConnection(session, "browser", async (connection) => {
    await assertChromiumCookieStoreReady(connection);
    if (request.operation === "import") {
      if (!request.cookies) throw new Error("Cookie import payload is unavailable.");
      const version = await connection.send<{ product: string }>("Browser.getVersion");
      const major = Number(version.product.split("/")[1]?.split(".")[0]);
      await connection.send("Storage.setCookies", { cookies: request.cookies.map(cookie => portableCookieForNative(cookie, major)) });
      return { cookies: [] };
    }
    if (request.operation === "clear") {
      await connection.send("Storage.clearCookies");
      return { cookies: [] };
    }
    await assertChromiumCookieEncodingReady(connection);
    const result = await connection.send<{ cookies?: readonly import("./portable-cookies.js").NativeWireCookie[] }>("Storage.getCookies");
    if (!Array.isArray(result.cookies) || result.cookies.length > 500) throw new Error("Product browser Cookie export exceeds the supported batch limit or has an invalid shape.");
    return { cookies: result.cookies.map(portableCookieFromNative) };
  }, 4 * 1024 * 1024);
}
