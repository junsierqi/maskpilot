import { defaultSchema } from "./defaults.js";
import type { FingerprintSchema } from "./model.js";

type OptionalFields<Value> = { [Key in keyof Value]-?: {} extends Pick<Value, Key> ? Key : never }[keyof Value];

// Required fields come from defaults; this exhaustive map makes new optional fields explicit.
const optionalFields = {
  mobile: { model: true, orientation: true, maxTouchPoints: true },
  browser: { clientHintsPlatformVersion: true, clientHintsArchitecture: true, clientHintsBitness: true, clientHintsMobile: true, clientHintsBrands: true },
  location: { latitude: true, longitude: true, accuracy: true },
  graphics: { canvasNoiseSeed: true }
} satisfies {
  [Group in keyof FingerprintSchema as OptionalFields<FingerprintSchema[Group]> extends never ? never : Group]: Record<OptionalFields<FingerprintSchema[Group]>, true>
};

const knownFields: Readonly<Record<string, ReadonlySet<string>>> = Object.fromEntries(Object.entries(defaultSchema).map(([group, fields]) => [group,
  new Set([...Object.keys(fields), ...Object.keys(optionalFields[group as keyof typeof optionalFields] ?? {})])
]));

/** Existing opaque group data is retained, but never becomes executable intent implicitly. */
export function fingerprintSchemaMetadataFields(schema: FingerprintSchema): readonly string[] {
  const paths: string[] = [];
  if (!record(schema)) return paths;
  for (const [group, value] of Object.entries(schema)) {
    if (!Object.hasOwn(knownFields, group)) { paths.push(path("schema", group)); continue; }
    if (!record(value)) continue;
    for (const key of Object.keys(value)) {
      if (!knownFields[group].has(key)) paths.push(path(path("schema", group), key));
    }
  }
  const extraFields = (values: unknown, base: string, names: readonly string[]) => {
    if (!Array.isArray(values)) return;
    values.forEach((value, index) => {
      if (!record(value)) return;
      for (const key of Object.keys(value)) if (!names.includes(key)) paths.push(path(`${base}[${index}]`, key));
    });
  };
  extraFields(schema.browser?.clientHintsBrands, "schema.browser.clientHintsBrands", ["brand", "version"]);
  extraFields(schema.capabilities?.permissions, "schema.capabilities.permissions", ["name", "state", "origin"]);
  return paths;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Import preserves known intent and reports fields that this Core cannot execute. */
export function projectPortableFingerprintSchema(value: unknown): { readonly schema: unknown; readonly ignoredFields: readonly string[] } {
  if (!record(value)) throw new Error("Portable fingerprint schema must be an object.");
  const schema: Record<string, unknown> = {}, ignoredFields: string[] = [];
  for (const [group, fields] of Object.entries(value)) {
    if (!Object.hasOwn(knownFields, group)) { ignoredFields.push(path("schema", group)); continue; }
    schema[group] = fields;
  }
  ignoredFields.push(...fingerprintSchemaMetadataFields(schema as unknown as FingerprintSchema));
  return { schema, ignoredFields };
}

function path(parent: string, key: string): string {
  return /^[A-Za-z_$][\w$]*$/u.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`;
}
