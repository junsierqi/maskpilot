import type { RuntimeSession } from "./model.js";
import { withChromiumConnection } from "./chromium-connection.js";
import { assertChromiumCookieStoreReady } from "./chromium-cookie-store.js";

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
      await connection.send("Storage.setCookies", { cookies: request.cookies });
      return { cookies: [] };
    }
    if (request.operation === "clear") {
      await connection.send("Storage.clearCookies");
      return { cookies: [] };
    }
    const result = await connection.send<{ cookies?: readonly (RuntimeCookie & { partitionKey?: unknown; session?: boolean })[] }>("Storage.getCookies");
    if (!Array.isArray(result.cookies) || result.cookies.length > 500) throw new Error("Product browser Cookie export exceeds the supported batch limit or has an invalid shape.");
    return { cookies: result.cookies.map((cookie) => {
      if (cookie.partitionKey !== undefined) throw new Error("Partitioned Cookie export requires a partition-aware storage schema.");
      if (typeof cookie.domain !== "string" || !cookie.domain) throw new Error("Product browser Cookie export has an invalid scope.");
      const host = cookie.domain.includes(":") && !cookie.domain.startsWith("[") ? `[${cookie.domain}]` : cookie.domain;
      const scope = cookie.domain.startsWith(".") ? { domain: cookie.domain } : { url: `${cookie.secure ? "https" : "http"}://${host}/` };
      return { name: cookie.name, value: cookie.value, ...scope, path: cookie.path,
        secure: cookie.secure, httpOnly: cookie.httpOnly, sameSite: cookie.sameSite,
        ...(cookie.session || Number(cookie.expires) < 0 ? {} : { expires: cookie.expires }) };
    }) };
  }, 4 * 1024 * 1024);
}
