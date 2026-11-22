import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  AUTOMATION_API_NAMESPACE,
  createLocalAutomationService,
  createRequestLifecycle,
  createAutomationErrorResponse,
  AutomationRouteUnavailableError,
  type AutomationApiScope,
  type LocalAutomationRequest
} from "../../src/automation-api/index.js";
import { createMaskPilotApplication, adaptBrowserStorageApiPort, createProfileProjectionReader } from "../../src/automation-api/composition.js";
import { toRuntimeSettingsProjection, toRuntimeSettingsManagementProjection } from "../../src/automation-api/projections.js";
import { createCookieSnapshot, parseCookieSnapshotRenameInput, parseCookiePayload } from "../../src/browser-storage/index.js";
import { createChromiumProcessRuntimeAdapter } from "../../src/runtime-adapter/index.js";
import { parseProxyCheckKind, parseProxyCredentials, parseProxyType } from "../../src/proxy-core/index.js";
import { createNodeProxyChecker } from "../../src/proxy-core/node-proxy-checker.js";
import { installDesktopControl } from "./desktop-control.js";
import { resolveProductExecutablePath } from "./product-runtime-path.js";
import { migrateFileStoreSecretProtection, protectWindowsData, protectWindowsDirectory } from "../../src/persistence/index.js";
import { assertRuntimeLaunchArgumentsSafe } from "../../src/runtime-settings/index.js";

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
if (process.platform === "win32") await protectWindowsDirectory(appData);
await migrateFileStoreSecretProtection(persistenceRoot);

const app = createMaskPilotApplication({
  persistenceRoot,
  proxyChecker: createNodeProxyChecker(),
  runtimeAdapter: createChromiumProcessRuntimeAdapter({
    defaultExecutablePath: productExecutablePath,
    defaultUserDataRoot: userDataRoot,
    defaultRuntimeConfigRoot: runtimeConfigRoot,
    validateLaunchArguments: assertRuntimeLaunchArgumentsSafe,
    protectOwnedDirectory: process.platform === "win32" ? (path, cache) => protectWindowsDirectory(path, "data", cache) : undefined,
    privateInputProtection: process.platform === "win32" ? { protect: protectWindowsData } : undefined
  }),
  runtimePaths: {
    productExecutablePath,
    userDataRoot,
    downloadRoot,
    runtimeConfigRoot
  }
});

const profileProjections = createProfileProjectionReader(app);
await app.ready?.();

// Seed a fresh workspace only; deleting the sample Profile must survive restart.
if ((await app.listProfiles()).length === 0
    && (await app.fingerprints.list()).length === 0
    && (await app.browserStorage.listReferences()).length === 0
    && (await app.proxies.list()).length === 0
    && (await app.runtimeSettings.listForManagement()).length === 0) {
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
    exportProfile: (profileId, input) => app.exportProfile(profileId, input),
    previewProfileImport: input => app.previewProfileImport(input),
    importProfile: input => app.importProfile(input),
    deleteProfile: profileId => app.profiles.delete(profileId),
    listProfiles: profileProjections.list,
    createProfile: async (input) => {
      const seeded = await app.seedProfileResources({
        profileId: input.id,
        profileName: input.name,
        fingerprintId: input.fingerprintId,
        browserStorageId: input.browserStorageId,
        proxyId: input.proxyId,
        runtimeSettingsId: input.runtimeSettingsId,
        annotations: input.annotations,
        startupUrl: input.startupUrl,
        initialCookies: input.initialCookies,
        quickProxy: input.quickProxy
      });
      return profileProjections.command(seeded.profile);
    },
    updateProfile: (profileId, input) => app.updateProfile(profileId, {
      name: input.name,
      annotations: input.annotations,
      startupUrl: input.startupUrl,
      references: profileReferencePatch(input),
      initialCookies: input.initialCookies,
      quickProxy: input.quickProxy,
      proxyMode: input.proxyMode
    }).then(profileProjections.command),
    launchProfile: (profileId) => app.profiles.launch(profileId).then(profileProjections.command),
    stopProfile: (profileId) => app.profiles.stop(profileId).then(profileProjections.command)
  },
  fingerprintPort: {
    delete: fingerprintId => app.fingerprints.delete(fingerprintId),
    list: () => app.fingerprints.list(),
    create: (input) => app.fingerprints.create(input),
    update: (fingerprintId, input) => app.fingerprints.update(fingerprintId, input)
  },
  proxyPort: {
    list: () => app.proxies.list(),
    create: (input) => app.proxies.create(normalizeProxyInput(input, `proxy-${randomUUID()}`)),
    update: (proxyId, input) => app.proxies.update(proxyId, normalizeProxyUpdate(input)),
    delete: (proxyId) => app.deleteProxy(proxyId),
    check: (proxyId, input) => app.proxies.check({
      proxyId,
      kind: normalizeProxyCheckKind(input),
      targetUrl: proxyCheckTarget(input),
      timeoutMs: normalizeProxyCheckTimeout(input)
    }),
    bindProfile: (profileId, proxyId) => app.bindProxyForProfile(profileId, proxyId)
  },
  browserStoragePort: adaptBrowserStorageApiPort({
    list: () => listBrowserStorageProjection(),
    read: async (browserStorageId) => {
      const reference = await app.browserStorage.readReference(browserStorageId);
      if (!reference) throw new Error(`Browser Storage not found: ${browserStorageId}`);
      const snapshots = await app.browserStorage.listSnapshots(reference.profileId, { includeSecrets: true, browserStorageId: reference.id });
      return { reference, snapshots, initialization: await app.browserStorage.initialization.describe(reference) };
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
        name: snapshotBody.name === undefined ? "Profile Cookie Snapshot" : snapshotBody.name,
        cookies: parseCookiePayload({ ...(snapshotBody.cookies === undefined ? {} : { cookies: snapshotBody.cookies }), ...(snapshotBody.transfer === undefined ? {} : { transfer: snapshotBody.transfer }) }),
        now: new Date()
      }));
    },
    deleteSnapshot: async (browserStorageId, snapshotId) => {
      const reference = await app.browserStorage.readReference(browserStorageId);
      if (!reference) throw new Error(`Browser Storage not found: ${browserStorageId}`);
      await app.browserStorage.deleteSnapshot({ snapshotId, reference });
      return { browserStorageId, snapshotId, status: "deleted" };
    },
    renameSnapshot: async (browserStorageId, snapshotId, input) => {
      const reference = await app.browserStorage.readReference(browserStorageId);
      if (!reference) throw new Error("Browser Storage was not found.");
      return app.browserStorage.renameSnapshot({ reference, snapshotId, ...parseCookieSnapshotRenameInput(bodyRecord(input).snapshot) });
    },
    convertTransfer: async (browserStorageId, input) => {
      const reference = await app.browserStorage.readReference(browserStorageId);
      if (!reference) throw new Error("Browser Storage was not found.");
      return app.browserStorage.convertTransfer({ reference, input });
    },
    importCookies: (browserStorageId, input) => {
      const body = bodyRecord(input);
      return app.importCookiesForStorage(browserStorageId, parseCookiePayload({ ...(body.cookies === undefined ? {} : { cookies: body.cookies }), ...(body.transfer === undefined ? {} : { transfer: body.transfer }) }));
    },
    exportCookies: (browserStorageId, input) => {
      const body = bodyRecord(input);
      return app.exportCookiesForStorage(browserStorageId, body.format === undefined ? undefined : { format: body.format, origin: body.origin });
    },
    clear: (browserStorageId, input) => app.clearCookiesForStorage(browserStorageId, bodyRecord(input).areas)
  }),
  runtimeSettingsPort: {
    list: async () => (await app.runtimeSettings.listForManagement()).map(toRuntimeSettingsManagementProjection),
    update: async (runtimeSettingsId, input) => toRuntimeSettingsProjection(await app.runtimeSettings.update(runtimeSettingsId, input))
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
    listAllLaunchLogs: () => app.operationalEvidence.launchLogs(),
    listAllAuditEvents: () => app.operationalEvidence.auditEvents(),
    listLaunchLogs: profileId => app.operationalEvidence.launchLogs(profileId),
    listAuditEvents: profileId => app.operationalEvidence.auditEvents(profileId)
  },
  tokenScopes: {
    [token]: allScopes
  }
});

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

const lifecycle = createRequestLifecycle({ drainTimeoutMs: Number(process.env.MASKPILOT_LOCAL_API_DRAIN_TIMEOUT_MS ?? 15000), shutdown: async () => {
  await app.shutdown();
  if (!server.listening) return;
  await new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeIdleConnections();
  });
} });

const server = createServer((request, response) => {
  void lifecycle.run(() => handleRequest(request, response)).catch(error => {
    const requestId = randomUUID();
    const status = error instanceof AutomationRouteUnavailableError ? 503 : 500;
    writeJson(response, status, createAutomationErrorResponse({ code: "MP_AUTOMATION_UNAVAILABLE", status, requestId, message: error instanceof AutomationRouteUnavailableError ? "Local API is shutting down; new requests are unavailable." : "Local API request failed." }), { "x-maskpilot-request-id": requestId });
  });
});

async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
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
    const refused = service.preflight?.({ method: (request.method ?? "GET") as LocalAutomationRequest["method"], path: url.pathname,
      headers: request.headers as Readonly<Record<string, string | undefined>> });
    if (refused) {
      writeJson(response, refused.status, refused.body, { ...refused.headers, connection: "close" });
      request.resume();
      return;
    }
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
}

installDesktopControl({ shutdown: () => lifecycle.shutdown() });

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
  const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
  const maximum = path === `${AUTOMATION_API_NAMESPACE}/profiles/import` || path === `${AUTOMATION_API_NAMESPACE}/profiles/import-preview` ? 384 * 1024 * 1024 : 32 * 1024 * 1024;
  let bytes = 0;
  if (Number(request.headers["content-length"]) > maximum) throw new Error("Request body exceeds its supported size.");
  for await (const chunk of request) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += data.length; if (bytes > maximum) throw new Error("Request body exceeds its supported size.");
    chunks.push(data);
  }

  if (chunks.length === 0) return undefined;
  const text = Buffer.concat(chunks).toString("utf8").trim();
  return text ? JSON.parse(text) : undefined;
}

function writeJson(response: ServerResponse, status: number, body: unknown, headers: Readonly<Record<string, string>> = {}): void {
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers": "content-type,x-maskpilot-token,x-maskpilot-request-id,idempotency-key",
    ...headers
  });
  response.end(status === 204 ? undefined : JSON.stringify(body));
}
