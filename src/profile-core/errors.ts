export class ProfileValidationError extends Error {
  constructor(
    message: string,
    readonly issues: readonly string[],
    readonly reason?: "resource-in-use" | "runtime-active" | "configuration-busy" | "resource-invalid" | "profile-invalid",
    readonly field?: string
  ) {
    super(message);
    this.name = "ProfileValidationError";
  }
}

export class ProfileRuntimeUnavailableError extends Error {
  constructor(message = "Profile runtime status is unavailable; launch was not attempted.", options?: ErrorOptions) {
    super(message, options);
    this.name = "ProfileRuntimeUnavailableError";
  }
}
