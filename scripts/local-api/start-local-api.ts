import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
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
import { createChromiumProcessRuntimeAdapter } from "../../src/runtime-adapter/index.js";
import type { Fingerprint } from "../../src/fingerprint-core/index.js";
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
const runtimeConfigRoot = join(appData, "runtime-configs");
const userDataRoot = join(appData, "profiles");
const downloadRoot = join(appData, "downloads");

await mkdir(appData, { recursive: true });

const app = createMaskPilotApplication({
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

await app.seedProfileResources({
  profileId: "profile-1",
  profileName: "Research Desktop",
  fingerprintId: "fingerprint-1",
  browserStorageId: "browser-storage-1",
  proxyId: "proxy-1",
  runtimeSettingsId: "runtime-settings-1"
});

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
    check: (proxyId, input) => app.proxies.check({
      proxyId,
      kind: normalizeProxyCheckKind(input),
      targetUrl: bodyRecord(input).targetUrl ? String(bodyRecord(input).targetUrl) : undefined
    }),
    bindProfile: (profileId, proxyId) => app.proxies.bindProfile({ profileId, proxyId })
  },
  diagnosticsPort: {
    read: (profileId) => app.diagnosticsForProfile(profileId),
    run: async (profileId) => {
      await app.profiles.reconcileStatus(profileId);
      return app.diagnosticsForProfile(profileId);
    }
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
    const projection = await routeProjection(url.pathname);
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
    productExecutablePath
  })}`);
});

async function routeProjection(pathname: string): Promise<unknown | undefined> {
  if (pathname === `${AUTOMATION_API_NAMESPACE}/fingerprint-templates`) {
    return { items: await app.fingerprints.list() };
  }

  if (pathname === `${AUTOMATION_API_NAMESPACE}/browser-storage`) {
    return { items: [{ id: "browser-storage-1", name: "Profile Cookies", status: "ready", updatedAt: new Date().toISOString() }] };
  }

  if (pathname === `${AUTOMATION_API_NAMESPACE}/diagnostics`) {
    return { items: await app.diagnosticsForProfile("profile-1") };
  }

  if (pathname === `${AUTOMATION_API_NAMESPACE}/runtime-settings`) {
    return { items: [{ id: "runtime-settings-1", name: "Packaged MaskPilot Chromium", status: productExecutablePath ? "ready" : "unverified", updatedAt: new Date().toISOString() }] };
  }

  if (pathname === `${AUTOMATION_API_NAMESPACE}/launch-logs`) {
    return { items: app.operations.profile };
  }

  if (pathname === `${AUTOMATION_API_NAMESPACE}/audit-events`) {
    return { items: app.operations.profile };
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
  const kind = String(bodyRecord(input).kind ?? "route-evidence");
  if (kind === "tcp-connectivity" || kind === "exit-ip" || kind === "route-evidence" || kind === "external-facts") return kind;
  return "route-evidence";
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
