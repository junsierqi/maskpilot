import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Socket } from "node:net";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { platform } from "node:os";
import {
  AUTOMATION_API_NAMESPACE,
  createLocalAutomationService,
  type AutomationApiScope,
  type LocalAutomationRequest
} from "../../src/automation-api/index.js";
import { createMaskPilotApplication } from "../../src/automation-api/composition.js";
import { createCookieSnapshot, type BrowserCookie } from "../../src/browser-storage/index.js";
import { createChromiumProcessRuntimeAdapter } from "../../src/runtime-adapter/index.js";
import type { Fingerprint } from "../../src/fingerprint-core/index.js";
import type { ProxyCheckerPort } from "../../src/proxy-core/index.js";
import type { RuntimeSettings } from "../../src/runtime-settings/index.js";

const allScopes: readonly AutomationApiScope[] = [
  "discovery:read",
  "management:read",
  "management:write",
  "profile:read",
  "profile:write",
  "fingerprint:read",
  "fingerprint:write",
  "launch:run",
  "diagnostics:read",
  "diagnostics:run",
  "browser-control:run"
];

const port = Number(process.env.MASKPILOT_LOCAL_API_PORT ?? 0);
const token = process.env.MASKPILOT_LOCAL_API_TOKEN ?? randomBytes(24).toString("hex");
const appData = resolve(process.env.MASKPILOT_APP_DATA ?? "runtime/local-api");
const productExecutablePath = await resolveProductExecutablePath();
const persistenceRoot = join(appData, "persistence");
const runtimeConfigRoot = join(appData, "runtime-configs");
const userDataRoot = join(appData, "profiles");
const downloadRoot = join(appData, "downloads");

await mkdir(appData, { recursive: true });

const app = createMaskPilotApplication({
  persistenceRoot,
  proxyChecker: createTcpProxyChecker(),
  runtimeAdapter: createChromiumProcessRuntimeAdapter({
    defaultExecutablePath: productExecutablePath,
    defaultUserDataRoot: userDataRoot
  }),
  runtimePaths: {
    productExecutablePath,
    userDataRoot,
    downloadRoot,
    runtimeConfigRoot
  },
  writeRuntimeConfig: writeMaskPilotRuntimeConfig
});

if (!await app.profiles.read("profile-1")) {
  await app.seedProfileResources({
    profileId: "profile-1",
    profileName: "Research Desktop",
    fingerprintId: "fingerprint-1",
    browserStorageId: "browser-storage-1",
    proxyId: "proxy-1",
    runtimeSettingsId: "runtime-settings-1"
  });
}

const service = createLocalAutomationService({
  profilePort: {
    listProfiles: () => listProfilesWithRuntimeReconciliation(),
    createProfile: async (input) => {
      const seeded = await app.seedProfileResources({
        profileId: input.id,
        profileName: input.name,
        fingerprintId: input.fingerprintId,
        browserStorageId: input.browserStorageId,
        proxyId: input.proxyId,
        runtimeSettingsId: input.runtimeSettingsId
      });
      return seeded.profile;
    },
    updateProfile: (profileId, input) => app.profiles.update(profileId, {
      name: input.name,
      references: profileReferencePatch(input)
    }),
    launchProfile: (profileId) => app.profiles.launch(profileId),
    stopProfile: (profileId) => app.profiles.stop(profileId)
  },
  fingerprintPort: {
    list: () => app.fingerprints.list(),
    create: (input) => app.fingerprints.create(input),
    update: (fingerprintId, input) => app.fingerprints.update(fingerprintId, sanitizeFingerprintUpdate(input))
  },
  proxyPort: {
    list: () => app.proxies.list(),
    create: (input) => app.proxies.create(normalizeProxyInput(input, `proxy-${Date.now()}`)),
    update: (proxyId, input) => app.proxies.update(proxyId, normalizeProxyUpdate(input)),
    delete: async (proxyId) => {
      await app.proxies.delete(proxyId);
      return { id: proxyId, status: "deleted" };
    },
    check: (proxyId, input) => app.proxies.check({
      proxyId,
      kind: normalizeProxyCheckKind(input),
      targetUrl: bodyRecord(input).targetUrl ? String(bodyRecord(input).targetUrl) : undefined,
      timeoutMs: normalizeProxyCheckTimeout(input)
    }),
    bindProfile: (profileId, proxyId) => app.proxies.bindProfile({ profileId, proxyId })
  },
  browserStoragePort: {
    list: () => listBrowserStorageProjection(),
    read: async (browserStorageId) => {
      const reference = await app.browserStorage.readReference(browserStorageId);
      if (!reference) throw new Error(`Browser Storage not found: ${browserStorageId}`);
      const snapshots = await app.browserStorage.listSnapshots(reference.profileId, { includeSecrets: true });
      return { reference, snapshots };
    },
    saveSnapshot: async (browserStorageId, input) => {
      const reference = await app.browserStorage.readReference(browserStorageId);
      if (!reference) throw new Error(`Browser Storage not found: ${browserStorageId}`);
      const body = bodyRecord(input);
      const snapshotBody = body.snapshot && typeof body.snapshot === "object" ? body.snapshot as Record<string, unknown> : body;
      return app.browserStorage.saveSnapshot(createCookieSnapshot({
        id: snapshotBody.id === undefined ? `${reference.profileId}-snapshot-${Date.now()}` : String(snapshotBody.id),
        browserStorageId: reference.id,
        profileId: reference.profileId,
        name: snapshotBody.name === undefined ? "Profile Cookie Snapshot" : String(snapshotBody.name),
        cookies: normalizeCookieRows(snapshotBody.cookies),
        now: new Date()
      }));
    },
    deleteSnapshot: async (browserStorageId, snapshotId) => {
      const reference = await app.browserStorage.readReference(browserStorageId);
      if (!reference) throw new Error(`Browser Storage not found: ${browserStorageId}`);
      await app.browserStorage.deleteSnapshot(snapshotId);
      return { browserStorageId, snapshotId, status: "deleted" };
    },
    importCookies: async () => {
      throw new Error("Browser Storage live cookie import requires a configured runtime port.");
    },
    exportCookies: async () => {
      throw new Error("Browser Storage live cookie export requires a configured runtime port.");
    },
    clear: async () => {
      throw new Error("Browser Storage live clear requires a configured runtime port.");
    }
  },
  runtimeSettingsPort: {
    list: () => app.runtimeSettings.list(),
    update: (runtimeSettingsId, input) => app.runtimeSettings.update(runtimeSettingsId, input)
  },
  diagnosticsPort: {
    read: (profileId) => app.diagnosticsForProfile(profileId),
    run: (profileId) => app.runDiagnosticsForProfile(profileId)
  },
  runtimePort: {
    status: async (profileId) => {
      await app.profiles.reconcileStatus(profileId);
      const profiles = await app.listProfiles();
      return profiles.find((profile) => profile.id === profileId)?.status ?? "unverified";
    },
    control: async (profileId, input) => ({ profileId, status: "unavailable", input })
  },
  operationalEvidencePort: {
    listLaunchLogs: async (profileId) => app.operations.profile.filter((operation) => operation.profileId === profileId),
    listAuditEvents: async (profileId) => app.operations.profile.filter((operation) => operation.profileId === profileId)
  },
  tokenScopes: {
    [token]: allScopes
  }
});

async function listProfilesWithRuntimeReconciliation() {
  const profiles = await app.listProfiles();
  await Promise.all(profiles.map((profile) => app.profiles.reconcileStatus(profile.id)));
  return app.listProfiles();
}

async function listBrowserStorageProjection() {
  const references = await app.browserStorage.listReferences();
  return Promise.all(references.map(async (reference) => {
    const snapshots = await app.browserStorage.listSnapshots(reference.profileId);
    const latest = snapshots.reduce((latestSnapshot, snapshot) =>
      !latestSnapshot || snapshot.updatedAt > latestSnapshot.updatedAt ? snapshot : latestSnapshot, undefined as typeof snapshots[number] | undefined);
    return {
      id: reference.id,
      name: latest?.name ?? "Profile Cookies",
      profileId: reference.profileId,
      status: "ready",
      snapshotCount: snapshots.length,
      updatedAt: (latest?.updatedAt ?? reference.updatedAt).toISOString()
    };
  }));
}

function toRuntimeSettingsProjection(settings: RuntimeSettings): Record<string, unknown> {
  return {
    id: settings.id,
    name: settings.paths.productExecutablePath ? "Packaged MaskPilot Chromium" : "MaskPilot Chromium",
    profileId: settings.profileId,
    status: settings.paths.productExecutablePath ? "ready" : "unverified",
    mode: settings.mode,
    browserUiLocale: settings.browserUiLocale,
    certificateErrorPolicy: settings.certificateErrorPolicy,
    paths: settings.paths,
    launchArgs: settings.launchArgs,
    extensionPolicy: settings.extensionPolicy,
    allowedCarriers: settings.allowedCarriers,
    updatedAt: settings.updatedAt.toISOString()
  };
}

const server = createServer(async (request, response) => {
  try {
    if (request.method === "OPTIONS") {
      writeJson(response, 204, {});
      return;
    }

    if (!request.url) {
      writeJson(response, 400, { error: "Missing request URL." });
      return;
    }

    const url = new URL(request.url, "http://127.0.0.1");
    const body = await readBody(request);
    const projection = await routeProjection((request.method ?? "GET").toUpperCase(), url.pathname);
    if (projection) {
      writeJson(response, 200, projection);
      return;
    }

    const localRequest: LocalAutomationRequest = {
      method: (request.method ?? "GET") as LocalAutomationRequest["method"],
      path: url.pathname,
      headers: request.headers as Readonly<Record<string, string | undefined>>,
      body
    };
    const localResponse = await service.handle(localRequest);
    writeJson(response, localResponse.status, localResponse.body, localResponse.headers);
  } catch (error) {
    writeJson(response, 500, {
      error: error instanceof Error ? error.message : "Local API request failed."
    });
  }
});

server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;
  const url = `http://127.0.0.1:${actualPort}`;
  console.log(`MASKPILOT_LOCAL_API ${JSON.stringify({
    url,
    token,
    appData,
    persistenceRoot,
    productExecutablePath
  })}`);
});

async function routeProjection(method: string, pathname: string): Promise<unknown | undefined> {
  if (method !== "GET") {
    return undefined;
  }

  if (pathname === `${AUTOMATION_API_NAMESPACE}/fingerprint-templates`) {
    return { items: await app.fingerprints.list() };
  }

  if (pathname === `${AUTOMATION_API_NAMESPACE}/browser-storage`) {
    return { items: await listBrowserStorageProjection() };
  }

  if (pathname === `${AUTOMATION_API_NAMESPACE}/diagnostics`) {
    return { items: await app.diagnosticsForProfile("profile-1") };
  }

  if (pathname === `${AUTOMATION_API_NAMESPACE}/runtime-settings`) {
    return { items: (await app.runtimeSettings.list()).map(toRuntimeSettingsProjection) };
  }

  if (pathname === `${AUTOMATION_API_NAMESPACE}/launch-logs`) {
    return {
      items: app.operations.profile.map((operation) => ({
        id: `launch-${operation.id}`,
        profileId: operation.profileId,
        name: operation.name ?? `Profile ${operation.profileId}`,
        operation: operation.action ?? operation.name ?? "runtime-operation",
        status: operation.status,
        detail: operation.message ?? "Runtime operation evidence from Profile Core and Runtime Adapter.",
        updatedAt: operation.updatedAt
      }))
    };
  }

  if (pathname === `${AUTOMATION_API_NAMESPACE}/audit-events`) {
    return {
      items: app.operations.profile.map((operation) => ({
        id: `audit-${operation.id}`,
        profileId: operation.profileId,
        actor: "Desktop UI / Local API",
        action: operation.action ?? operation.name ?? "profile-operation",
        scope: `profile:${operation.profileId}`,
        status: operation.status,
        detail: operation.message ?? "Controlled profile action recorded by the Local API projection.",
        updatedAt: operation.updatedAt
      }))
    };
  }

  return undefined;
}

function sanitizeFingerprintUpdate(input: unknown): { readonly name?: string; readonly schema?: unknown } {
  const record = bodyRecord(input && typeof input === "object" && "fingerprint" in input
    ? (input as { readonly fingerprint?: unknown }).fingerprint
    : input);
  return {
    ...(record.name === undefined ? {} : { name: String(record.name) }),
    ...(record.schema && typeof record.schema === "object" ? { schema: record.schema } : {})
  };
}

function profileReferencePatch(input: {
  readonly fingerprintId?: string;
  readonly browserStorageId?: string;
  readonly proxyId?: string;
  readonly runtimeSettingsId?: string;
}) {
  return Object.fromEntries(
    Object.entries({
      fingerprintId: input.fingerprintId,
      browserStorageId: input.browserStorageId,
      proxyId: input.proxyId,
      runtimeSettingsId: input.runtimeSettingsId
    }).filter((entry): entry is [string, string] => typeof entry[1] === "string")
  );
}

function normalizeProxyInput(input: unknown, fallbackId: string) {
  const record = bodyRecord(input && typeof input === "object" && "proxy" in input
    ? (input as { readonly proxy?: unknown }).proxy
    : input);
  return {
    id: record.id === undefined ? fallbackId : String(record.id),
    name: record.name === undefined ? undefined : String(record.name),
    type: normalizeProxyType(record.type),
    host: record.host === undefined ? "127.0.0.1" : String(record.host),
    port: normalizeProxyPort(record.port)
  };
}

function normalizeProxyUpdate(input: unknown) {
  const record = bodyRecord(input && typeof input === "object" && "proxy" in input
    ? (input as { readonly proxy?: unknown }).proxy
    : input);
  return {
    name: record.name === undefined ? undefined : String(record.name),
    type: record.type === undefined ? undefined : normalizeProxyType(record.type),
    host: record.host === undefined ? undefined : String(record.host),
    port: record.port === undefined ? undefined : normalizeProxyPort(record.port)
  };
}

function normalizeProxyType(value: unknown): "http" | "https" | "socks5" {
  const type = String(value ?? "http");
  if (type === "http" || type === "https" || type === "socks5") return type;
  return "http";
}

function normalizeProxyPort(value: unknown): number {
  const port = Number(value ?? 18080);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : 18080;
}

function normalizeProxyCheckKind(input: unknown): "tcp-connectivity" | "exit-ip" | "route-evidence" | "external-facts" {
  const kind = String(bodyRecord(input).kind ?? "exit-ip");
  if (kind === "tcp-connectivity" || kind === "exit-ip" || kind === "route-evidence" || kind === "external-facts") return kind;
  return "exit-ip";
}

function normalizeProxyCheckTimeout(input: unknown): number {
  const timeoutMs = Number(bodyRecord(input).timeoutMs ?? 3000);
  return Number.isInteger(timeoutMs) && timeoutMs >= 500 && timeoutMs <= 30000 ? timeoutMs : 3000;
}

function normalizeCookieRows(value: unknown): readonly BrowserCookie[] {
  if (!Array.isArray(value)) {
    throw new Error("Browser Storage snapshot requires a cookies array.");
  }

  return value.map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      throw new Error(`Cookie row ${index + 1} must be an object.`);
    }

    const record = entry as Record<string, unknown>;
    const sameSite = String(record.sameSite ?? "").trim();
    return {
      name: String(record.name ?? "").trim(),
      value: String(record.value ?? ""),
      domain: optionalString(record.domain),
      path: optionalString(record.path) ?? "/",
      url: optionalString(record.url),
      expires: optionalNumber(record.expires),
      httpOnly: booleanLike(record.httpOnly) || String(record.flags ?? "").toLowerCase().includes("httponly"),
      secure: booleanLike(record.secure) || String(record.flags ?? "").toLowerCase().includes("secure"),
      sameSite: sameSite === "Strict" || sameSite === "Lax" || sameSite === "None" ? sameSite : undefined
    };
  });
}

function optionalString(value: unknown): string | undefined {
  const text = String(value ?? "").trim();
  return text ? text : undefined;
}

function optionalNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "" || value === "session") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function booleanLike(value: unknown): boolean {
  return value === true || value === "true" || value === "1";
}

function createTcpProxyChecker(): ProxyCheckerPort {
  return {
    check(proxy, request) {
      const checkedAt = request.requestedAt ?? new Date();
      const startedAt = Date.now();
      const timeoutMs = request.timeoutMs ?? 3000;
      if (request.kind === "exit-ip") {
        return checkExitIpThroughHttpProxy(proxy, checkedAt, startedAt, timeoutMs);
      }

      return new Promise((resolve) => {
        const socket = new Socket();
        let settled = false;
        const finish = (status: "passed" | "failed", message: string) => {
          if (settled) return;
          settled = true;
          socket.destroy();
          resolve({
            proxyId: proxy.id,
            kind: request.kind,
            status,
            checkedAt,
            latencyMs: Date.now() - startedAt,
            message
          });
        };

        socket.setTimeout(timeoutMs);
        socket.once("connect", () => finish("passed", `TCP connection to ${proxy.host}:${proxy.port} succeeded.`));
        socket.once("timeout", () => finish("failed", `TCP connection to ${proxy.host}:${proxy.port} timed out after ${timeoutMs}ms.`));
        socket.once("error", (error) => finish("failed", `TCP connection to ${proxy.host}:${proxy.port} failed: ${error.message}`));
        socket.connect(proxy.port, proxy.host);
      });
    }
  };
}

function checkExitIpThroughHttpProxy(
  proxy: { readonly id: string; readonly type: string; readonly host: string; readonly port: number },
  checkedAt: Date,
  startedAt: number,
  timeoutMs: number
): Promise<{
  readonly proxyId: string;
  readonly kind: "exit-ip";
  readonly status: "passed" | "failed";
  readonly checkedAt: Date;
  readonly latencyMs: number;
  readonly exitIp?: string;
  readonly message: string;
}> {
  return new Promise((resolve) => {
    if (proxy.type !== "http" && proxy.type !== "https") {
      resolve({
        proxyId: proxy.id,
        kind: "exit-ip",
        status: "failed",
        checkedAt,
        latencyMs: Date.now() - startedAt,
        message: `Exit IP checking for ${proxy.type.toUpperCase()} proxies needs a dedicated adapter.`
      });
      return;
    }

    const socket = new Socket();
    let response = "";
    let settled = false;
    const finish = (status: "passed" | "failed", message: string, exitIp?: string) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({
        proxyId: proxy.id,
        kind: "exit-ip",
        status,
        checkedAt,
        latencyMs: Date.now() - startedAt,
        exitIp,
        message
      });
    };

    socket.setTimeout(timeoutMs);
    socket.setEncoding("utf8");
    socket.once("connect", () => {
      socket.write([
        "GET http://api.ipify.org?format=json HTTP/1.1",
        "Host: api.ipify.org",
        "Accept: application/json",
        "Connection: close",
        "",
        ""
      ].join("\r\n"));
    });
    socket.on("data", (chunk) => {
      response += chunk;
    });
    socket.once("end", () => {
      const body = response.split("\r\n\r\n").slice(1).join("\r\n\r\n").trim();
      const exitIp = parseExitIp(body);
      if (exitIp) {
        finish("passed", `Exit IP ${exitIp} observed through ${proxy.host}:${proxy.port}.`, exitIp);
        return;
      }
      finish("failed", `Exit IP response from ${proxy.host}:${proxy.port} did not include a valid public IP.`);
    });
    socket.once("timeout", () => finish("failed", `Exit IP check through ${proxy.host}:${proxy.port} timed out after ${timeoutMs}ms.`));
    socket.once("error", (error) => finish("failed", `Exit IP check through ${proxy.host}:${proxy.port} failed: ${error.message}`));
    socket.connect(proxy.port, proxy.host);
  });
}

function parseExitIp(body: string): string | undefined {
  try {
    const parsed = JSON.parse(body) as { readonly ip?: unknown };
    const ip = typeof parsed.ip === "string" ? parsed.ip : "";
    return isPublicIpv4(ip) ? ip : undefined;
  } catch {
    const match = body.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/u)?.[0] ?? "";
    return isPublicIpv4(match) ? match : undefined;
  }
}

function isPublicIpv4(value: string): boolean {
  const parts = value.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0 || a >= 224) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 169 && b === 254) return false;
  return true;
}

function bodyRecord(body: unknown): Record<string, unknown> {
  return body && typeof body === "object" ? body as Record<string, unknown> : {};
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  if (chunks.length === 0) return undefined;
  const text = Buffer.concat(chunks).toString("utf8").trim();
  return text ? JSON.parse(text) : undefined;
}

function writeJson(response: ServerResponse, status: number, body: unknown, headers: Readonly<Record<string, string>> = {}): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers": "content-type,x-maskpilot-token,x-maskpilot-request-id,idempotency-key",
    ...headers
  });
  response.end(status === 204 ? undefined : JSON.stringify(body));
}

async function writeMaskPilotRuntimeConfig(input: {
  readonly profileId: string;
  readonly fingerprint: Fingerprint;
  readonly runtimeSettings: RuntimeSettings;
}): Promise<string> {
  await mkdir(runtimeConfigRoot, { recursive: true });
  const path = join(runtimeConfigRoot, `${input.profileId}.json`);
  await writeFile(path, JSON.stringify({
    profileId: input.profileId,
    fingerprint: toChromiumRuntimeFingerprint(input.fingerprint)
  }, null, 2));
  return path;
}

function toChromiumRuntimeFingerprint(fingerprint: Fingerprint): Record<string, unknown> {
  const schema = fingerprint.schema;
  return {
    userAgent: schema.browser.userAgent,
    clientHints: {
      brands: [
        { brand: "Chromium", version: String(schema.browser.majorVersion) },
        { brand: "Not A(Brand", version: "99" }
      ],
      platform: schema.browser.clientHintsPlatform,
      platformVersion: "",
      architecture: schema.hardware.platform.includes("Win") ? "x86" : "",
      bitness: schema.hardware.platform.includes("64") ? "64" : "",
      mobile: false
    },
    locale: {
      language: schema.locale.locale,
      languages: schema.locale.languages,
      timezone: schema.locale.timezone
    },
    hardware: {
      cpuCores: schema.hardware.concurrency,
      memoryGb: schema.hardware.deviceMemory
    },
    canvas: schema.graphics.canvasNoise === "stable" ? {
      noiseSeed: Number(schema.graphics.canvasNoiseSeed ?? 1),
      noiseAmplitude: 1
    } : undefined,
    fonts: {
      expectedFamilies: schema.fontText.expectedFamilies
    },
    webgl: {
      expectedParameters: {
        VENDOR: schema.graphics.webglVendor,
        RENDERER: schema.graphics.webglRenderer
      }
    }
  };
}

async function resolveProductExecutablePath(): Promise<string | undefined> {
  const explicit = process.env.MASKPILOT_CHROMIUM_PATH;
  if (explicit) return resolve(explicit);

  const configPath = resolve("config/chromium/chromium-paths.local.json");
  if (existsSync(configPath)) {
    try {
      const config = JSON.parse(await readFile(configPath, "utf8")) as { readonly distDir?: string; readonly targetOs?: string };
      const candidate = packagedExecutablePath(config.distDir ?? "browser/chromium/dist", config.targetOs ?? currentTargetOs());
      if (existsSync(candidate)) return candidate;
    } catch {
      return packagedExecutablePath("browser/chromium/dist", currentTargetOs());
    }
  }

  return packagedExecutablePath("browser/chromium/dist", currentTargetOs());
}

function packagedExecutablePath(distDir: string, targetOs: string): string {
  const root = resolve(distDir);
  if (targetOs === "win") return join(root, "win64-dev", "chrome.exe");
  if (targetOs === "mac") return join(root, "macos-dev", "Chromium.app", "Contents", "MacOS", "Chromium");
  return join(root, "linux-dev", "chrome");
}

function currentTargetOs(): string {
  if (platform() === "win32") return "win";
  if (platform() === "darwin") return "mac";
  return "linux";
}
