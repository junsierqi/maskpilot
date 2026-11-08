export class BrowserStorageError extends Error {
  constructor(message: string, readonly issues: readonly string[], readonly field?: string, readonly constraints?: { readonly maxLength: number }) {
    super(message);
    this.name = "BrowserStorageError";
  }
}

export class BrowserStorageUnavailableError extends Error {
  constructor(message = "Browser Storage is unavailable; refresh before retrying.", options?: ErrorOptions) {
    super(message, options);
    this.name = "BrowserStorageUnavailableError";
  }
}
