import { type JsonObjectSchema, type JsonSchema } from "./model.js";
import { PROXY_TYPES } from "../proxy-core/index.js";
import { PROFILE_BROWSER_ACTION_LIMITS, PROFILE_ANNOTATION_LIMITS, PROFILE_RUNTIME_AVAILABILITIES } from "../profile-core/index.js";

export function proxyInputSchema(): JsonObjectSchema {
  return { ...objectSchema({
    id: stringSchema("Creation identifier; update routes retain their path identifier."), name: stringSchema(), type: { type: "string", enum: PROXY_TYPES },
    host: stringSchema(), port: { type: "integer", minimum: 0, maximum: 65535, description: "Zero applies only to direct configuration; proxy endpoints require 1 through 65535." },
    credentials: { ...objectSchema({ username: stringSchema(), password: stringSchema("Write input only; omitting the credentials object preserves the pair, an explicit object replaces it, and an empty object clears it.") }), required: [], additionalProperties: true,
      anyOf: [objectSchema({}), { ...objectSchema({ username: stringSchema() }), additionalProperties: true }, { ...objectSchema({ password: stringSchema() }), additionalProperties: true }]
    }
  }), required: [], additionalProperties: true };
}

export function proxyProjectionSchema(): JsonObjectSchema {
  return { ...objectSchema({
    id: stringSchema(), name: stringSchema(), type: stringSchema(), host: stringSchema(), port: numberSchema(),
    username: stringSchema(), hasPassword: booleanSchema(), lastCheck: { ...objectSchema({}), additionalProperties: true }
  }), required: ["id", "type", "host", "port", "hasPassword"], additionalProperties: true };
}

export function profileProjectionSchema(): JsonObjectSchema {
  return { ...objectSchema({
    id: stringSchema(),
    name: stringSchema(),
    annotations: { ...objectSchema(Object.fromEntries(Object.entries(PROFILE_ANNOTATION_LIMITS).map(([key, limit]) => [key, { type: "string" as const, maxLength: limit }]))), required: [] },
    startupUrl: stringSchema(),
    status: stringSchema(),
    references: {
      ...objectSchema({
        workspaceId: stringSchema(), fingerprintId: stringSchema(), browserStorageId: stringSchema(),
        proxyId: stringSchema(), runtimeSettingsId: stringSchema()
      }),
      required: ["fingerprintId", "browserStorageId", "proxyId", "runtimeSettingsId"]
    },
    createdAt: stringSchema(),
    updatedAt: stringSchema(),
    diagnosticsStatus: { type: "string", enum: ["pending", "passed", "failed", "partial", "unverified"] },
    diagnostics: { ...objectSchema({ status: { type: "string", enum: ["pending", "passed", "failed", "partial", "unverified"] }, reportId: stringSchema(), planId: stringSchema(), createdAt: stringSchema() }), required: ["status"] },
    runtimeAvailability: { type: "string", enum: PROFILE_RUNTIME_AVAILABILITIES },
    availableActions: arraySchema({ type: "string", enum: ["launch", "stop"] }),
    configurationActions: objectSchema({ edit: booleanSchema(), bindResources: booleanSchema(), initializeCookies: booleanSchema() }),
    proxyName: stringSchema(), proxyType: stringSchema()
  }), required: ["id", "name", "status", "references", "createdAt", "updatedAt", "availableActions", "configurationActions"] };
}

export function profileOperationSchema(): JsonObjectSchema {
  return objectSchema({ profileId: stringSchema(), profile: profileProjectionSchema(), status: stringSchema() });
}

export function objectSchema(properties: Readonly<Record<string, JsonSchema>>): JsonObjectSchema {
  return {
    type: "object",
    required: Object.keys(properties),
    additionalProperties: false,
    properties
  };
}

export function browserActionStringSchema(field: "selector" | "text" | "url" | "expression", empty = false, description?: string): JsonSchema {
  return { type: "string", maxLength: PROFILE_BROWSER_ACTION_LIMITS[field], minLength: empty ? 0 : 1, description };
}

export function browserJsonValueSchema(): JsonSchema {
  return {
    anyOf: [stringSchema(), numberSchema(), booleanSchema(), { type: "null" }, { type: "array" }, { type: "object", additionalProperties: true, properties: {} }],
    description: "Authorized JSON value, bounded to 16384 serialized UTF-8 bytes; excluded from audit persistence."
  };
}

export function stringSchema(description?: string): JsonSchema {
  return { type: "string", description };
}

export function numberSchema(description?: string): JsonSchema {
  return { type: "number", description };
}

export function booleanSchema(description?: string): JsonSchema {
  return { type: "boolean", description };
}

export function arraySchema(items: JsonSchema): JsonSchema {
  return { type: "array", items };
}

export function literalSchema(value: string): JsonSchema {
  return { type: "string", enum: [value] };
}
