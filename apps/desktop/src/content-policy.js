/** The management shell may load only its own local document. */
export function isTrustedDesktopDocument(candidate, documentUrl) {
  try {
    const expected = new URL(documentUrl);
    const actual = new URL(candidate);
    if (expected.protocol !== "file:" || actual.protocol !== "file:" || actual.search || actual.username || actual.password) return false;
    expected.hash = "";
    actual.hash = "";
    return actual.href === expected.href;
  } catch {
    return false;
  }
}

export function restrictDesktopContents(contents, documentUrl) {
  if (!isTrustedDesktopDocument(documentUrl, documentUrl)) throw new TypeError("Desktop entry must be a local document URL.");
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-navigate", (event, url) => {
    if (!isTrustedDesktopDocument(url ?? event.url, documentUrl)) event.preventDefault();
  });
  contents.on("will-redirect", (event, url) => {
    if (!isTrustedDesktopDocument(url ?? event.url, documentUrl)) event.preventDefault();
  });
  contents.on("will-frame-navigate", event => {
    if (!event.isMainFrame || !isTrustedDesktopDocument(event.url, documentUrl)) event.preventDefault();
  });
  contents.on("will-attach-webview", event => event.preventDefault());
  // Website device permissions belong to the separately owned product browser.
  contents.session.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  contents.session.setPermissionCheckHandler(() => false);
}
