import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";

test("fixture navigation requires its loaded native document and cleans bounded listeners", async () => {
  const url = "http://127.0.0.1:12345/fixture";
  function page(mode) {
    const listeners = new Set();
    const emit = (frameId, loaderId) => { for (const listener of listeners) listener({ name: "DOMContentLoaded", frameId, loaderId }); };
    return { listeners,
      on(name, listener) { assert.equal(name, "Page.lifecycleEvent"); listeners.add(listener); return () => listeners.delete(listener); },
      async send(method) {
        if (method !== "Page.navigate") return {};
        emit("frame", "old-loader"); emit("other-frame", "loader");
        if (mode === "error") return { errorText: "net::ERR_CONNECTION_REFUSED" };
        if (mode !== "timeout") emit("frame", "loader");
        return { frameId: "frame", loaderId: "loader" };
      },
      async evaluate() { return { url: mode === "wrong-url" ? "about:blank" : url, readyState: "complete" }; }
    };
  }
  const positive = page("loaded");
  assert.deepEqual(await navigateChromiumFixture(positive, url), { url, readyState: "complete" });
  assert.equal(positive.listeners.size, 0);
  for (const [mode, error] of [["error", /ERR_CONNECTION_REFUSED/u], ["timeout", /timed out/u], ["wrong-url", /document mismatch/u]]) {
    const negative = page(mode);
    await assert.rejects(navigateChromiumFixture(negative, url, { timeoutMs: 20 }), error);
    assert.equal(negative.listeners.size, 0);
  }
  await assert.rejects(navigateChromiumFixture(page("loaded"), "file:///fixture"), TypeError);
});
