import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { isTrustedDesktopDocument, restrictDesktopContents } from "../apps/desktop/src/content-policy.js";

const documentUrl = "file:///C:/Program%20Files/MaskPilot/renderer/index.html";

test("management document admission compares parsed exact file URLs and permits only fragment changes", () => {
  for (const value of [documentUrl, documentUrl + "#profiles"]) assert.equal(isTrustedDesktopDocument(value, documentUrl), true);
  for (const value of [undefined, null, "", "not a url", "https://example.test/", "http://127.0.0.1:1234/", "javascript:alert(1)", "data:text/html,test", "about:blank", documentUrl + "?next=remote", documentUrl + ".other", documentUrl.replace("index.html", "other.html"), "file://remote-host/C:/Program%20Files/MaskPilot/renderer/index.html"]) {
    assert.equal(isTrustedDesktopDocument(value, documentUrl), false, String(value));
  }
  assert.equal(isTrustedDesktopDocument("https://example.test/", "https://example.test/"), false);
});

test("actual bound Desktop events exclude remote navigation, popups, frames, webviews and device grants", () => {
  const contents = new EventEmitter();
  let popup, request, check;
  contents.setWindowOpenHandler = handler => { popup = handler; };
  contents.session = {
    setPermissionRequestHandler: handler => { request = handler; },
    setPermissionCheckHandler: handler => { check = handler; }
  };
  restrictDesktopContents(contents, documentUrl);
  for (const url of [documentUrl, "https://example.test/", "about:blank"]) assert.deepEqual(popup({ url }), { action: "deny" });
  for (const name of ["will-navigate", "will-redirect"]) {
    for (const [url, denied] of [[documentUrl, false], [documentUrl + "#settings", false], ["http://127.0.0.1:1234/", true], ["file:///C:/other.html", true]]) {
      let prevented = false;
      contents.emit(name, { url, preventDefault() { prevented = true; } }, url);
      assert.equal(prevented, denied, name + ":" + url);
    }
  }
  for (const [url, isMainFrame, denied] of [[documentUrl, true, false], [documentUrl, false, true], ["https://example.test", true, true]]) {
    let prevented = false;
    contents.emit("will-frame-navigate", { url, isMainFrame, preventDefault() { prevented = true; } });
    assert.equal(prevented, denied);
  }
  let prevented = false;
  contents.emit("will-attach-webview", { preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  for (const permission of ["media", "geolocation", "notifications", "unknown"]) {
    let result;
    request(contents, permission, allowed => { result = allowed; });
    assert.equal(result, false);
    assert.equal(check(contents, permission, "https://example.test", {}), false);
  }
  assert.throws(() => restrictDesktopContents(contents, "https://example.test/"), /local document/);
});
