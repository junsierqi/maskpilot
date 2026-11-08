export class RuntimeSettingsValidationError extends Error {
  constructor(
    message: string,
    readonly issues: readonly string[],
    readonly field?: string,
    readonly code?: "invalid-type" | "invalid-value" | "unknown-field" | "immutable-record"
  ) {
    super(message);
    this.name = "RuntimeSettingsValidationError";
  }
}

export class RuntimeSettingsRecordError extends Error {
  constructor(readonly issues: readonly import("./model.js").RuntimeSettingsIssue[]) {
    super("Stored Runtime Settings are invalid or unsupported.");
    this.name = "RuntimeSettingsRecordError";
  }
}
