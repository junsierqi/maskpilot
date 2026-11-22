import { RuntimeSettingsValidationError, parseStartupUrl } from "../runtime-settings/index.js";
import { type AutomationProfilePort, AutomationRouteUnavailableError, AutomationProfileProjectionUnavailableError, AutomationInputValidationError, type LocalAutomationRequest, type LocalAutomationResponse, type LocalAutomationService, type LocalAutomationServiceOptions } from "./model.js";
import { headerValue, localError } from "./responses.js";
import { createHash } from "node:crypto";
import { routeLocalAutomationRequest } from "./routes.js";
import { ProfileRuntimeUnavailableError, ProfileBrowserActionError, ProfileValidationError, type Profile, createProfile } from "../profile-core/index.js";

export function createLocalAutomationService(options: LocalAutomationServiceOptions): LocalAutomationService {
  const idempotencyCache = new Map<string, { readonly bodyHash: string; readonly response: LocalAutomationResponse }>();
  const inFlight = new Map<string, { readonly bodyHash: string; readonly response: Promise<LocalAutomationResponse> }>();
  const requestIdFactory = options.requestIdFactory ?? (() => `request_${globalThis.crypto.randomUUID()}`);

  function access(request: LocalAutomationRequest, requestId?: string) {
    const refuse = (code: "MP_AUTOMATION_NOT_FOUND" | "MP_AUTOMATION_FORBIDDEN", message: string, status: number) => {
      const id = requestId ?? headerValue(request.headers, "x-maskpilot-request-id") ?? requestIdFactory();
      return { refusal: localError(code, message, status, id, { "x-maskpilot-request-id": id }), route: undefined, token: undefined };
    };
    const route = routeLocalAutomationRequest(request);
    if (!route) return refuse("MP_AUTOMATION_NOT_FOUND", "Route not found.", 404);
    const token = headerValue(request.headers, "x-maskpilot-token"), scopes = token ? options.tokenScopes[token] : undefined;
    if (!token || !scopes) return refuse("MP_AUTOMATION_FORBIDDEN", "Unauthorized.", 401);
    const missing = route.requiredScopes.find(scope => !scopes.includes(scope));
    if (missing) return refuse("MP_AUTOMATION_FORBIDDEN", `Missing required scope: ${missing}.`, 403);
    return { route, token, refusal: undefined };
  }

  return {
    preflight: request => access(request).refusal,
    async handle(request) {
      const requestId = headerValue(request.headers, "x-maskpilot-request-id") ?? requestIdFactory();
      const responseHeaders = { "x-maskpilot-request-id": requestId };
      const authorized = access(request, requestId);
      if (authorized.refusal) return authorized.refusal;
      const { route, token } = authorized;

      const idempotencyKey = headerValue(request.headers, "idempotency-key");
      const idempotencyBodyHash = createHash("sha256").update(JSON.stringify([request.body === undefined, request.body])).digest("hex");
      const cacheKey = idempotencyKey && request.method === "POST"
        ? JSON.stringify([token, request.method, request.path, route.operationId, idempotencyKey]) : undefined;

      const replay = (response: LocalAutomationResponse, repeated: boolean): LocalAutomationResponse => {
        const body = response.body && typeof response.body === "object" && !Array.isArray(response.body) ? response.body as Record<string, unknown> : undefined;
        const error = body?.error;
        return {
          ...response,
          body: response.status >= 400 && body && error && typeof error === "object"
            ? { ...body, requestId, error: { ...error, requestId } } : response.body,
          headers: { ...response.headers, ...responseHeaders, "x-maskpilot-idempotency-replay": String(repeated) }
        };
      };

      if (cacheKey) {
        const cached = idempotencyCache.get(cacheKey);
        if (cached) {
          if (cached.bodyHash !== idempotencyBodyHash) {
            return localError("MP_AUTOMATION_CONFLICT", "Idempotency key was already used with a different request body.", 409, requestId, responseHeaders);
          }

          return replay(cached.response, true);
        }
        const pending = inFlight.get(cacheKey);
        if (pending) {
          if (pending.bodyHash !== idempotencyBodyHash) {
            return localError("MP_AUTOMATION_CONFLICT", "Idempotency key is in use with a different request body.", 409, requestId, responseHeaders);
          }
          return replay(await pending.response, true);
        }
      }

      const execute = async (): Promise<LocalAutomationResponse> => {
        try {
          return await route.handle(options, request, responseHeaders);
        } catch (error) {
          if (error instanceof AutomationProfileProjectionUnavailableError) {
            const unavailable = localError("MP_AUTOMATION_UNAVAILABLE", error.message, 503, requestId, responseHeaders, error.details);
            return { ...unavailable, body: { ...unavailable.body as Record<string, unknown>, profileId: error.profile.id, profile: error.profile, status: error.profile.status } };
          }
          if (error instanceof AutomationRouteUnavailableError || error instanceof ProfileRuntimeUnavailableError || (error instanceof ProfileBrowserActionError && error.kind === "unavailable")) {
            return localError("MP_AUTOMATION_UNAVAILABLE", error.message, 503, requestId, responseHeaders, error instanceof AutomationRouteUnavailableError ? error.details : undefined);
          }
          return localError(
            "MP_AUTOMATION_VALIDATION_FAILED",
            error instanceof Error ? error.message : "Request validation failed.",
            400, requestId, responseHeaders,
            error instanceof AutomationInputValidationError ? error.details : error instanceof ProfileValidationError && error.reason ? { reason: error.reason, ...(error.field ? { field: error.field } : {}) } : error instanceof RuntimeSettingsValidationError && error.field ? { reason: "runtime-settings-invalid", field: error.field } : undefined
          );
        }
      };
      if (!cacheKey) return execute();

      const response = Promise.resolve().then(execute);
      inFlight.set(cacheKey, { bodyHash: idempotencyBodyHash, response });
      try {
        const completed = await response;
        if (completed.status < 400) idempotencyCache.set(cacheKey, { bodyHash: idempotencyBodyHash, response: completed });
        return replay(completed, false);
      } finally {
        inFlight.delete(cacheKey);
      }
    }
  };
}

export function createInMemoryAutomationProfilePort(now: () => Date = () => new Date()): AutomationProfilePort {
  const profiles = new Map<string, Profile>();

  return {
    async listProfiles() {
      return Array.from(profiles.values());
    },
    async createProfile(input) {
      if (input.startupUrl !== undefined && parseStartupUrl(input.startupUrl) !== undefined) throw new AutomationRouteUnavailableError("Startup configuration requires composed Runtime Settings.");
      if (input.initialCookies !== undefined) throw new AutomationRouteUnavailableError("Cookie initialization requires the composed Browser Storage service.");
      if (input.quickProxy !== undefined) throw new AutomationRouteUnavailableError("Quick Proxy creation requires the composed Proxy Core service.");
      const profile = createProfile({
        id: input.id,
        name: input.name,
        annotations: input.annotations,
        references: {
          fingerprintId: input.fingerprintId,
          browserStorageId: input.browserStorageId,
          proxyId: input.proxyId,
          runtimeSettingsId: input.runtimeSettingsId
        },
        status: "ready",
        now: now()
      });

      profiles.set(profile.id, profile);
      return profile;
    }
  };
}
