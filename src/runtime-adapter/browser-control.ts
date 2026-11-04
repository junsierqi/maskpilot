import { lstat, mkdir, opendir } from "node:fs/promises";
import { join } from "node:path";
import { assertBrowserControlExecutionPlan, type BrowserControlExecutionPlan } from "../browser-bridge/index.js";
import { ChromiumCommandError, listChromiumPages, withChromiumConnection, type ChromiumConnection } from "./chromium-connection.js";
import type { RuntimeSession } from "./index.js";

export class ChromiumBrowserControlError extends Error {
  constructor(message: string, readonly code = "MP_BROWSER_ACTION_FAILED") {
    super(message);
    this.name = "ChromiumBrowserControlError";
  }
}

export async function executeChromiumBrowserControl(session: RuntimeSession, plan: BrowserControlExecutionPlan, browser: ChromiumConnection): Promise<Record<string, unknown>> {
  assertBrowserControlExecutionPlan(plan);
  const action = plan.control.action;
  if (action.action === "listPages") {
    const pages = (await listChromiumPages(session)).filter(page => /^(?:https?:|about:blank)/u.test(page.url));
    if (pages.length > 100) throw new ChromiumBrowserControlError("Page inventory exceeds the action limit.", "MP_BROWSER_ACTION_LIMIT");
    return { pages: pages.map(page => ({ id: page.id, url: page.url, title: page.title ?? "" })) };
  }
  if (["navigate", "click", "type", "listDownloads"].includes(action.action)) await prepareDownloads(session, browser);
  if (action.action === "listDownloads") return { downloads: await listDownloads(session) };
  return withChromiumConnection(session, "page", async connection => {
    switch (action.action) {
      case "pageState": return { pageState: await readPage(connection, "({ url: location.href, title: document.title, readyState: document.readyState })") };
      case "screenshot": return screenshot(connection, action.fullPage);
      case "navigate": {
        const navigation = await connection.send<{ errorText?: string; loaderId?: string; isDownload?: boolean }>("Page.navigate", { url: action.url });
        if (navigation.errorText) throw new ChromiumBrowserControlError("Browser navigation failed.", "MP_BROWSER_NAVIGATION_FAILED");
        if (navigation.isDownload) return { navigation: { url: action.url, status: "download" } };
        const deadline = Date.now() + 10000;
        while (Date.now() < deadline) {
          const tree = await connection.send<{ frameTree?: { frame?: { loaderId?: string } } }>("Page.getFrameTree");
          const ready = await readPage<string>(connection, "document.readyState");
          if ((!navigation.loaderId || tree.frameTree?.frame?.loaderId === navigation.loaderId) && ready === "complete") {
            return { navigation: { url: await readPage<string>(connection, "location.href"), status: "completed" } };
          }
          await pause(50);
        }
        throw new ChromiumBrowserControlError("Browser navigation timed out.", "MP_BROWSER_ACTION_TIMEOUT");
      }
      case "waitForSelector": {
        const deadline = Date.now() + action.timeoutMs;
        do {
          const observation = await readPage<{ found?: boolean; invalid?: boolean }>(connection, `(() => { try { return { found: Boolean(document.querySelector(${JSON.stringify(action.selector)})) }; } catch { return { invalid: true }; } })()`);
          if (observation.invalid) throw new ChromiumBrowserControlError("The CSS selector is invalid.", "MP_BROWSER_SELECTOR_INVALID");
          if (observation.found) return { wait: { selector: action.selector, found: true } };
          if (Date.now() >= deadline) break;
          await pause(Math.min(50, deadline - Date.now()));
        } while (Date.now() <= deadline);
        return { wait: { selector: action.selector, found: false } };
      }
      case "click": case "type": {
        const point = await readPage<ReturnType<typeof inputPoint>>(connection, `(${inputPoint.toString()})(${JSON.stringify(action.selector)}, ${action.action === "type"})`);
        if (point && "invalidSelector" in point) throw new ChromiumBrowserControlError("The CSS selector is invalid.", "MP_BROWSER_SELECTOR_INVALID");
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
          throw new ChromiumBrowserControlError("The target is missing, disabled, obscured or not editable.", "MP_BROWSER_TARGET_UNAVAILABLE");
        }
        await connection.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
        await connection.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
        await connection.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
        if (action.action === "type") {
          const editable = await readPage<boolean>(connection, `document.activeElement === document.querySelector(${JSON.stringify(action.selector)})`);
          if (!editable) throw new ChromiumBrowserControlError("The editable target did not receive focus.", "MP_BROWSER_TARGET_UNAVAILABLE");
          await connection.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: process.platform === "darwin" ? 4 : 2, commands: ["selectAll"] });
          await connection.send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 0 });
          if (action.text) await connection.send("Input.insertText", { text: action.text });
          else {
            await connection.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
            await connection.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
          }
        }
        return { input: { selector: action.selector } };
      }
      case "evaluateJson": {
        const contextId = await readerContext(connection);
        const result = await connection.send<{ result?: { type?: string; subtype?: string; value?: unknown; unserializableValue?: unknown }; exceptionDetails?: unknown }>("Runtime.evaluate", {
          expression: `(${action.expression})`, returnByValue: true, throwOnSideEffect: true, timeout: 1000,
          contextId, awaitPromise: false, includeCommandLineAPI: false, silent: true, allowUnsafeEvalBlockedByCSP: false
        }).catch(error => {
          if (error instanceof ChromiumCommandError && error.reason === "execution-terminated") {
            throw new ChromiumBrowserControlError("Read-only JSON evaluation reached its execution limit or was terminated.", "MP_BROWSER_EVALUATION_REJECTED");
          }
          throw error;
        });
        const value = result.result;
        if (result.exceptionDetails || !value || !["string", "number", "boolean", "object"].includes(value.type ?? "") ||
            value.subtype === "promise" || value.unserializableValue !== undefined || !Object.hasOwn(value, "value")) {
          throw new ChromiumBrowserControlError("JSON evaluation must be read-only and return a serializable value.", "MP_BROWSER_EVALUATION_REJECTED");
        }
        const encoded = JSON.stringify(value.value);
        if (encoded === undefined || Buffer.byteLength(encoded, "utf8") > 16384) {
          throw new ChromiumBrowserControlError("JSON evaluation exceeds the result limit.", "MP_BROWSER_ACTION_LIMIT");
        }
        return { evaluation: { type: value.value === null ? "null" : value.type, value: value.value } };
      }
    }
    throw new ChromiumBrowserControlError("Browser action is unsupported.");
  }, action.action === "screenshot" ? 4 * 1024 * 1024 : 65536);
}

async function readerContext(connection: ChromiumConnection): Promise<number> {
  const frame = await connection.send<{ frameTree?: { frame?: { id?: string } } }>("Page.getFrameTree");
  const frameId = frame.frameTree?.frame?.id;
  if (!frameId) throw new ChromiumBrowserControlError("The readable page context is unavailable.", "MP_BROWSER_RUNTIME_UNAVAILABLE");
  const world = await connection.send<{ executionContextId?: number }>("Page.createIsolatedWorld", { frameId, worldName: "maskpilot-read-only-query" });
  if (!Number.isInteger(world.executionContextId) || world.executionContextId! <= 0) {
    throw new ChromiumBrowserControlError("The read-only query context is unavailable.", "MP_BROWSER_RUNTIME_UNAVAILABLE");
  }
  return world.executionContextId!;
}

async function readPage<T = unknown>(connection: ChromiumConnection, expression: string): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const contextId = await readerContext(connection);
      const result = await connection.send<{ result?: { value?: T }; exceptionDetails?: unknown }>("Runtime.evaluate", {
        expression, contextId, returnByValue: true, awaitPromise: true, timeout: 2000, silent: true, allowUnsafeEvalBlockedByCSP: false
      });
      if (result.exceptionDetails || !result.result) throw new ChromiumBrowserControlError("The page observation could not complete.");
      return result.result.value as T;
    } catch (error) {
      if (error instanceof ChromiumCommandError && error.reason === "context-unavailable" && attempt === 0) continue;
      throw error;
    }
  }
  throw new ChromiumBrowserControlError("The page context changed during observation.", "MP_BROWSER_RUNTIME_UNAVAILABLE");
}

async function screenshot(connection: ChromiumConnection, fullPage: boolean): Promise<Record<string, unknown>> {
  const metrics = await connection.send<{ cssContentSize?: { width: number; height: number }; cssVisualViewport?: { clientWidth: number; clientHeight: number } }>("Page.getLayoutMetrics");
  const width = fullPage ? metrics.cssContentSize?.width : metrics.cssVisualViewport?.clientWidth;
  const height = fullPage ? metrics.cssContentSize?.height : metrics.cssVisualViewport?.clientHeight;
  if (!width || !height || !Number.isFinite(width * height) || width * height > 4 * 1024 * 1024) {
    throw new ChromiumBrowserControlError("Screenshot dimensions exceed the action limit.", "MP_BROWSER_ACTION_LIMIT");
  }
  const image = await connection.send<{ data?: string }>("Page.captureScreenshot", {
    format: "png", captureBeyondViewport: fullPage,
    ...(fullPage ? { clip: { x: 0, y: 0, width, height, scale: 1 } } : {})
  });
  if (!image.data || image.data.length > 3 * 1024 * 1024) throw new ChromiumBrowserControlError("Screenshot exceeds the response limit.", "MP_BROWSER_ACTION_LIMIT");
  return { screenshot: { mimeType: "image/png", encoding: "base64", data: image.data } };
}

async function prepareDownloads(session: RuntimeSession, browser: ChromiumConnection): Promise<void> {
  if (!session.downloadDirectory) throw new ChromiumBrowserControlError("The owned Profile download directory is unavailable.", "MP_BROWSER_DOWNLOADS_UNAVAILABLE");
  await mkdir(session.downloadDirectory, { recursive: true });
  await browser.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: session.downloadDirectory });
}

async function listDownloads(session: RuntimeSession): Promise<readonly { name: string; size: number }[]> {
  const directory = await opendir(session.downloadDirectory!);
  const result = [];
  for await (const entry of directory) {
    if (!entry.isFile() || entry.name.endsWith(".crdownload")) continue;
    if (result.length >= 1000) throw new ChromiumBrowserControlError("Download inventory exceeds the action limit.", "MP_BROWSER_ACTION_LIMIT");
    const info = await lstat(join(session.downloadDirectory!, entry.name));
    if (info.isFile() && !info.isSymbolicLink()) result.push({ name: entry.name, size: info.size });
  }
  return result.sort((a, b) => a.name.localeCompare(b.name));
}

function inputPoint(selector: string, editable: boolean): { x: number; y: number } | { invalidSelector: true } | null {
  let element: HTMLElement | null;
  try { element = document.querySelector<HTMLElement>(selector); }
  catch { return { invalidSelector: true }; }
  if (!element || element.matches(":disabled") || element.getAttribute("aria-disabled") === "true") return null;
  if (editable && !((element instanceof HTMLInputElement && !["button", "submit", "reset", "checkbox", "radio", "file", "hidden", "range", "color", "image"].includes(element.type) && !element.readOnly) ||
      (element instanceof HTMLTextAreaElement && !element.readOnly) || element.isContentEditable)) return null;
  element.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  const rect = element.getBoundingClientRect();
  const left = Math.max(0, rect.left), top = Math.max(0, rect.top);
  const right = Math.min(innerWidth, rect.right), bottom = Math.min(innerHeight, rect.bottom);
  if (right <= left || bottom <= top || getComputedStyle(element).visibility !== "visible") return null;
  const point = { x: (left + right) / 2, y: (top + bottom) / 2 };
  const hit = document.elementFromPoint(point.x, point.y);
  return hit && (hit === element || element.contains(hit)) ? point : null;
}

function pause(milliseconds: number): Promise<void> {
  return new Promise(complete => setTimeout(complete, milliseconds));
}
