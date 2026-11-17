import { type AutomationError, type AutomationErrorResponse, type AutomationModuleRoute, AutomationRouteUnavailableError, type LocalAutomationResponse } from "./model.js";

export function createAutomationErrorResponse(input: {
  readonly code: AutomationError["code"];
  readonly message: string;
  readonly status: number;
  readonly requestId: string;
  readonly details?: Readonly<Record<string, unknown>>;
}): AutomationErrorResponse {
  return {
    error: {
      code: input.code,
      message: input.message,
      status: input.status,
      requestId: input.requestId,
      details: input.details
    },
    message: input.message,
    requestId: input.requestId
  };
}

export function profileResultStatus(profile: unknown): string {
  if (profile && typeof profile === "object" && "status" in profile && typeof profile.status === "string") return profile.status;
  return "accepted";
}

export function profileOperationResponse(action: "launch" | "stop", profileId: string, profile: unknown, headers: Readonly<Record<string, string>>): LocalAutomationResponse {
  const status = profileResultStatus(profile);
  if (status !== "failed" && status !== "crashed") return ok(202, headers, { profileId, profile, status });
  const failure = localError("MP_AUTOMATION_UNAVAILABLE", `Profile runtime ${action} failed.`, 503, headers["x-maskpilot-request-id"], headers);
  return { ...failure, body: { ...failure.body as Record<string, unknown>, profileId, profile, status } };
}

export function ok(status: number, headers: Readonly<Record<string, string>>, body: unknown): LocalAutomationResponse {
  return {
    status,
    headers,
    body
  };
}

export function localError(
  code: AutomationError["code"],
  message: string,
  status: number,
  requestId: string,
  headers: Readonly<Record<string, string>>,
  details?: Readonly<Record<string, unknown>>
): LocalAutomationResponse {
  return {
    status,
    headers,
    body: createAutomationErrorResponse({ code, message, status, requestId, details })
  };
}

export function headerValue(headers: Readonly<Record<string, string | undefined>> | undefined, name: string): string | undefined {
  const entry = Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === name.toLowerCase());
  return entry?.[1];
}

export function requirePort<T>(port: T | undefined, owner: AutomationModuleRoute): T {
  if (!port) {
    throw new AutomationRouteUnavailableError(`${owner} port is not configured for this Automation API route.`);
  }

  return port;
}
