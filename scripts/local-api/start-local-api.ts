import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { platform } from "node:os";
import {
  AUTOMATION_API_NAMESPACE,
  createLocalAutomationService,
  type AutomationApiScope,
  type LocalAutomationRequest
} from "../../src/automation-api/index.js";
import { createMaskPilotApplication } from "../../src/automation-api/composition.js";
import { toAuditEventProjection, toProfileProjection, toLaunchLogProjection, toRuntimeSettingsProjection } from "../../src/automation-api/projections.js";
import { createCookieSnapshot, type BrowserCookie } from "../../src/browser-storage/index.js";
import { createChromiumProcessRuntimeAdapter } from "../../src/runtime-adapter/index.js";
import { parseProxyCheckKind, parseProxyCredentials, parseProxyType } from "../../src/proxy-core/index.js";
import { createNodeProxyChecker } from "../../src/proxy-core/node-proxy-checker.js";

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
  proxyChecker: createNodeProxyChecker(),
  runtimeAdapter: createChromiumProcessRuntimeAdapter({
    defaultExecutablePath: productExecutablePath,
    defaultUserDataRoot: userDataRoot,
    defaultRuntimeConfigRoot: runtimeConfigRoot
  }),
  runtimePaths: {
    productExecutablePath,
    userDataRoot,
    downloadRoot,
    runtimeConfigRoot
  }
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
      return toProfileProjection(seeded.profile);
    },
    updateProfile: (profileId, input) => app.profiles.update(profileId, {
      name: input.name,
      references: profileReferencePatch(input)
    }).then(toProfileProjection),
    launchProfile: (profileId) => app.profiles.launch(profileId).then(toProfileProjection),
    stopProfile: (profileId) => app.profiles.stop(profileId).then(toProfileProjection)
  },
  fingerprintPort: {
    list: () => app.fingerprints.list(),
    create: (input) => app.fingerprints.create(input),
    update: (fingerprintId, input) => app.fingerprints.update(fingerprintId, projectFingerprintUpdate(input))
  },
  proxyPort: {
    list: () => app.proxies.list(),
    create: (input) => app.proxies.create(normalizeProxyInput(input, `proxy-${randomUUID()}`)),
    update: (proxyId, input) => app.proxies.update(proxyId, normalizeProxyUpdate(input)),
    delete: async (proxyId) => {
      await app.proxies.delete(proxyId);
      return { id: proxyId, status: "deleted" };
    },
    check: (proxyId, input) => app.proxies.check({
      proxyId,
      kind: normalizeProxyCheckKind(input),
      targetUrl: proxyCheckTarget(input),
      timeoutMs: normalizeProxyCheckTimeout(input)
    }),
    bindProfile: (profileId, proxyId) => app.proxies.bindProfile({ profileId, proxyId })
  },
  browserStoragePort: {
    list: () => listBrowserStorageProjection(),
    read: async (browserStorageId) => {
      const reference = await app.browserStorage.readReference(browserStorageId);
      if (!reference) throw new Error(`Browser Storage not found: ${browserStorageId}`);
      const snapshots = await app.browserStorage.listSnapshots(reference.profileId, { includeSecrets: true, browserStorageId: reference.id });
      return { reference, snapshots };
    },
    saveSnapshot: async (browserStorageId, input) => {
      const reference = await app.browserStorage.readReference(browserStorageId);
      if (!reference) throw new Error(`Browser Storage not found: ${browserStorageId}`);
      const body = bodyRecord(input);
      const snapshotBody = body.snapshot && typeof body.snapshot === "object" ? body.snapshot as Record<string, unknown> : body;
      return app.browserStorage.saveSnapshot(createCookieSnapshot({
        id: snapshotBody.id === undefined ? `${reference.profileId}-snapshot-${randomUUID()}` : String(snapshotBody.id),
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
      await app.browserStorage.deleteSnapshot({ snapshotId, reference });
      return { browserStorageId, snapshotId, status: "deleted" };
    },
    importCookies: (browserStorageId, input) => app.importCookiesForStorage(browserStorageId, bodyRecord(input).cookies),
    exportCookies: (browserStorageId) => app.exportCookiesForStorage(browserStorageId),
    clear: (browserStorageId, input) => app.clearCookiesForStorage(browserStorageId, bodyRecord(input).areas)
  },
  runtimeSettingsPort: {
    list: async () => (await app.runtimeSettings.list()).map(toRuntimeSettingsProjection),
    update: (runtimeSettingsId, input) => app.runtimeSettings.update(runtimeSettingsId, input)
  },
  diagnosticsPort: {
    list: async () => (await Promise.all((await app.listProfiles()).map((profile) => app.diagnosticsForProfile(profile.id)))).flat(),
    read: (profileId) => app.diagnosticsForProfile(profileId),
    run: (profileId) => app.runDiagnosticsForProfile(profileId)
  },
  runtimePort: {
    status: async (profileId) => {
      await app.profiles.reconcileStatus(profileId);
      const profiles = await app.listProfiles();
      return profiles.find((profile) => profile.id === profileId)?.status ?? "unverified";
    },
    control: (profileId, input, context) => app.controlBrowserForProfile(profileId, input, context?.requestId)
  },
  operationalEvidencePort: {
    listAllLaunchLogs: async () => app.operations.profile.filter((operation) => operation.kind !== "create").map(toLaunchLogProjection),
    listAllAuditEvents: async () => [...app.operations.profile.map(toAuditEventProjection), ...await app.browserControlAuditEvents()],
    listLaunchLogs: async (profileId) => app.operations.profile.filter((operation) => operation.profileId === profileId && operation.kind !== "create").map(toLaunchLogProjection),
    listAuditEvents: async (profileId) => [...app.operations.profile.filter((operation) => operation.profileId === profileId).map(toAuditEventProjection), ...await app.browserControlAuditEvents(profileId)]
  },
  tokenScopes: {
    [token]: allScopes
  }
});

async function listProfilesWithRuntimeReconciliation() {
  const profiles = await app.listProfiles();
  await Promise.all(profiles.map((profile) => app.profiles.reconcileStatus(profile.id)));
  return (await app.listProfiles()).map(toProfileProjection);
}

async function listBrowserStorageProjection() {
  const references = await app.browserStorage.listReferences();
  return Promise.all(references.map(async (reference) => {
    const snapshots = await app.browserStorage.listSnapshots(reference.profileId, { browserStorageId: reference.id });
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

// Select public fields; composition adapts transport and Fingerprint Core validates schema data.
function projectFingerprintUpdate(input: unknown): { readonly name?: unknown; readonly schema?: unknown } {
  const record = bodyRecord(input && typeof input === "object" && "fingerprint" in input
    ? (input as { readonly fingerprint?: unknown }).fingerprint
    : input);
  return {
    ...(record.name === undefined ? {} : { name: record.name }),
    ...(record.schema === undefined ? {} : { schema: record.schema })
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
    credentials: parseProxyCredentials(record.credentials),
    type: normalizeProxyType(record.type),
    host: record.type === "direct" ? "" : record.host === undefined ? "127.0.0.1" : String(record.host),
    port: record.type === "direct" ? 0 : normalizeProxyPort(record.port)
  };
}

function normalizeProxyUpdate(input: unknown) {
  const record = bodyRecord(input && typeof input === "object" && "proxy" in input
    ? (input as { readonly proxy?: unknown }).proxy
    : input);
  return {
    name: record.name === undefined ? undefined : String(record.name),
    credentials: parseProxyCredentials(record.credentials),
    type: record.type === undefined ? undefined : normalizeProxyType(record.type),
    host: record.type === "direct" ? "" : record.host === undefined ? undefined : String(record.host),
    port: record.type === "direct" ? 0 : record.port === undefined ? undefined : normalizeProxyPort(record.port)
  };
}

function normalizeProxyType(value: unknown) {
  return parseProxyType(value === undefined ? "http" : value);
}

function normalizeProxyPort(value: unknown): number {
  if (value === undefined) return 18080;
  return typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
}

function proxyCheckTarget(input: unknown): string | undefined {
  const value = bodyRecord(input).targetUrl;
  if (value === undefined || value === "") return undefined;
  if (typeof value !== "string") throw new Error("Proxy check targetUrl must be a string.");
  return value;
}

function normalizeProxyCheckKind(input: unknown) {
  return parseProxyCheckKind(bodyRecord(input).kind);
}

function normalizeProxyCheckTimeout(input: unknown): number | undefined {
  const value = bodyRecord(input).timeoutMs;
  return value === undefined ? undefined : typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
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
