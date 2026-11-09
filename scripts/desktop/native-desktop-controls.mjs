import { spawnSync } from "node:child_process";
import { connectChromiumWebSocket } from "../../tests/helpers/chromium-cdp.mjs";

/** Native controls shared by formal Desktop paths; lifecycle waits are supplied by each harness. */
export function createNativeDesktopControls({ waitFor }) {
async function selectOptionWithKeys(port, selector, value, expectedValue = value) {
  await waitFor(() => evaluateBoolean(port, `Boolean(document.querySelector(${JSON.stringify(selector)})) && !document.querySelector(${JSON.stringify(selector)}).matches(':disabled') && !document.querySelector(${JSON.stringify(selector)}).closest('.view')?.querySelector('.status-line-inline')`), "native select data and enabled control ready", 10000);
  const index = await evaluate(port, `[...document.querySelector(${JSON.stringify(selector)}).options].filter(option => !option.disabled && !option.closest('optgroup')?.disabled).findIndex(option => option.value === ${JSON.stringify(value)})`);
  if (index < 0) throw new Error(`Missing native select option for ${selector}`);
  await clickControl(port, selector);
  const cdp = await connectRenderer(port);
  try {
    for (const [key, virtualKeyCode] of [["Home", 36], ...Array.from({ length: index }, () => ["ArrowDown", 40]), ["Enter", 13]]) {
      await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code: key, windowsVirtualKeyCode: virtualKeyCode });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: virtualKeyCode });
    }
  } finally {
    cdp.close();
  }
  await waitFor(() => evaluateBoolean(port, `document.querySelector(${JSON.stringify(selector)})?.value === ${JSON.stringify(expectedValue)}`), "native select option committed", 10000);
}

async function evaluateBoolean(debugPort, expression) {
  return Boolean(await evaluate(debugPort, expression));
}

async function evaluateJson(debugPort, expression) {
  const value = await evaluate(debugPort, `JSON.stringify((${expression}))`);
  return JSON.parse(value);
}

async function evaluate(debugPort, expression) {
  const cdp = await connectRenderer(debugPort);
  try {
    await cdp.send("Runtime.enable");
    const result = await cdp.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (result.result.exceptionDetails) {
      throw new Error(JSON.stringify(result.result.exceptionDetails));
    }

    return result.result.result.value;
  } finally {
    cdp.close();
  }
}

async function clickControl(debugPort, selector, afterPointerDown) {
  return clickPointerControl(debugPort, selector, false, afterPointerDown);
}

async function clickDisabledControl(debugPort, selector) {
  return clickPointerControl(debugPort, selector, true);
}

async function clickPointerControl(debugPort, selector, disabled, afterPointerDown) {
  const state = disabled ? ":disabled" : ":not(:disabled)";
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector(${JSON.stringify(selector)})?.matches(${JSON.stringify(state)}))`), "pointer target state: " + selector, 10000);
  const cdp = await connectRenderer(debugPort);
  let originalTargetId;
  try {
    await cdp.send("Page.bringToFront");
    const geometry = await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        const selector = ${JSON.stringify(selector)};
        const control = document.querySelector(selector);
        if (!control) throw new Error("Click target was not found: " + selector);
        control.scrollIntoView({ block: "center", behavior: "instant" });
        const rect = control.getBoundingClientRect();
        const style = getComputedStyle(control);
        if (document.visibilityState !== 'visible' || control.matches(":disabled") !== ${JSON.stringify(disabled)} || rect.width <= 0 || rect.height <= 0 || style.visibility !== 'visible') throw new Error("Click target is unavailable or hidden: " + selector);
        const point = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        const hit = document.elementFromPoint(point.x, point.y);
        const disabledWrapper = ${JSON.stringify(disabled)} && style.pointerEvents === 'none' && hit && hit !== document.body && hit !== document.documentElement && hit.contains(control);
        if (!hit || (!control.contains(hit) && !disabledWrapper)) throw new Error("Click target is covered: " + selector + "; hit=" + hit?.tagName + "." + hit?.className);
        return { ...point, disabled: control.matches(':disabled'), hit: disabledWrapper ? 'disabled-wrapper' : 'control' };
      })()`, awaitPromise: true, returnByValue: true
    });
    if (geometry.result.exceptionDetails) throw new Error(JSON.stringify(geometry.result.exceptionDetails));
    const point = geometry.result.result.value;
    if (afterPointerDown) {
      const target = await cdp.send("Runtime.evaluate", { expression: `document.querySelector(${JSON.stringify(selector)})`, returnByValue: false });
      if (target.result.exceptionDetails || !target.result.result?.objectId) throw new Error("Native pointer target inspection is unavailable.");
      originalTargetId = target.result.result.objectId;
    }
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, button: "none" });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 });
    let observationError;
    try {
      if (afterPointerDown) await afterPointerDown({ ...point,
        async isOriginalTargetConnected() {
          const result = await cdp.send("Runtime.callFunctionOn", { objectId: originalTargetId,
            functionDeclaration: "function() { return this.isConnected; }", returnByValue: true });
          if (result.result.exceptionDetails) throw new Error("Native pressed target could not be inspected.");
          return result.result.result?.value === true;
        }
      });
    } catch (error) { observationError = error; throw error; }
    finally {
      try { await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1 }); }
      catch (error) { if (observationError) throw new AggregateError([observationError, error], "Native pointer observation and release failed."); throw error; }
    }
    return { selector, ...point };
  } finally {
    if (originalTargetId) await cdp.send("Runtime.releaseObject", { objectId: originalTargetId }).catch(() => {});
    cdp.close();
  }
}

async function insertText(debugPort, selector, text) {
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector(${JSON.stringify(selector)})?.matches(":not(:disabled)"))`), "enabled input: " + selector, 10000);
  const cdp = await connectRenderer(debugPort);
  try {
    await cdp.send("Page.bringToFront");
    await cdp.send("Runtime.enable");
    const focusResult = await cdp.send("Runtime.evaluate", {
      expression: `
        JSON.stringify((() => {
          const input = document.querySelector(${JSON.stringify(selector)});
          if (!input) throw new Error(${JSON.stringify(`Missing input selector: ${selector}`)});
          input.scrollIntoView({ block: "center", inline: "center" });
          const rect = input.getBoundingClientRect();
          if (input.matches(":disabled") || rect.width <= 0 || rect.height <= 0) throw new Error("Input is unavailable or hidden: " + ${JSON.stringify(selector)});
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          if (hit !== input && !input.contains(hit)) throw new Error("Input is covered: " + ${JSON.stringify(selector)});
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        })())
      `,
      awaitPromise: true,
      returnByValue: true
    });
    const pointJson = focusResult.result?.result?.value ?? focusResult.result?.value;
    if (!pointJson) {
      throw new Error(`Could not read input coordinates from CDP response: ${JSON.stringify(focusResult)}`);
    }
    const point = JSON.parse(pointJson);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, button: "none" });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1 });
    const focus = await cdp.send("Runtime.evaluate", { expression: `document.activeElement === document.querySelector(${JSON.stringify(selector)})`, returnByValue: true });
    if ((focus.result?.result?.value ?? focus.result?.value) !== true) throw new Error(`Native input did not focus ${selector}`);
    await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 2 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA", windowsVirtualKeyCode: 65 });
    await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
    for (const char of text) {
      if (char.charCodeAt(0) === 10) {
        await cdp.send("Input.dispatchKeyEvent", { type:"keyDown", key:"Enter", code:"Enter", windowsVirtualKeyCode:13, text:String.fromCharCode(13), unmodifiedText:String.fromCharCode(13) });
        await cdp.send("Input.dispatchKeyEvent", { type:"keyUp", key:"Enter", code:"Enter", windowsVirtualKeyCode:13 });
        continue;
      }
      await cdp.send("Input.dispatchKeyEvent", {
        type: "char",
        text: char,
        unmodifiedText: char
      });
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const valueResult = await cdp.send("Runtime.evaluate", {
      expression: `document.querySelector(${JSON.stringify(selector)})?.value || ""`,
      awaitPromise: true,
      returnByValue: true
    });
    const typedValue = valueResult.result?.result?.value ?? valueResult.result?.value;
    if (typedValue !== text) {
      throw new Error(`Keyboard text input failed: expected ${text}, got ${typedValue}`);
    }
  } finally {
    cdp.close();
  }
}

async function replaceInputText(debugPort, selector, text) {
  await insertText(debugPort, selector, text);
}

async function connectRenderer(debugPort) {
  await waitFor(async () => {
    try {
      const pages = await fetch(`http://127.0.0.1:${debugPort}/json/list`, { signal: AbortSignal.timeout(5000) }).then((response) => response.json());
      return pages.some((page) => String(page.url || "").includes("index.html"));
    } catch {
      return false;
    }
  }, "formal Desktop UI DevTools target", 20000);

  const pages = await fetch(`http://127.0.0.1:${debugPort}/json/list`, { signal: AbortSignal.timeout(5000) }).then((response) => response.json());
  const page = pages.find((entry) => String(entry.url || "").includes("index.html"));
  if (!page?.webSocketDebuggerUrl) {
    throw new Error("Formal Desktop UI DevTools target was not found.");
  }

  return connectCdpWebSocket(page.webSocketDebuggerUrl);
}

async function connectCdpWebSocket(webSocketDebuggerUrl) {
  const connection = await connectChromiumWebSocket(webSocketDebuggerUrl);
  return {
    async send(method, params = {}) {
      return { result: await connection.send(method, params) };
    },
    on(method, listener) { return connection.on(method, listener); },
    close() { connection.close(); }
  };
}


  async function withRequestGate(debugPort, patterns, action) {
    const cdp = await connectRenderer(debugPort), work = new Set(), held = new Set();
    const statuses = new Map(), delivered = new Set();
    const offResponse = cdp.on("Network.responseReceived", event => statuses.set(event.requestId, event.response.status));
    const offDelivery = cdp.on("Network.loadingFinished", event => delivered.add(event.requestId));
    let handler, failure;
    const track = promise => {
      work.add(promise);
      void promise.then(() => work.delete(promise), error => { work.delete(promise); failure ??= error; });
      return promise;
    };
    const off = cdp.on("Fetch.requestPaused", event => {
      held.add(event.requestId);
      track(handler ? Promise.resolve().then(() => handler(event)) : release(event));
    });
    async function release(event, fail = false) {
      await cdp.send(fail ? "Fetch.failRequest" : "Fetch.continueRequest", { requestId: event.requestId, ...(fail ? { errorReason: "ConnectionFailed" } : {}) });
      held.delete(event.requestId);
    }
    try {
      await cdp.send("Network.enable");
      await cdp.send("Fetch.enable", { patterns });
      await action({ handle: callback => { handler = callback; }, on: (method, listener) => cdp.on(method, listener), send: (...args) => cdp.send(...args), continue: event => release(event), fail: event => release(event, true),
        waitForResponse: (event, status) => waitFor(() => Boolean(event.networkId) && statuses.get(event.networkId) === status && delivered.has(event.networkId), "actual gated response body delivered", 10000) });
      await Promise.all([...work]);
      if (failure) throw failure;
    } finally {
      off();
      offResponse(); offDelivery();
      for (const requestId of held) await cdp.send("Fetch.failRequest", { requestId, errorReason: "Aborted" }).catch(() => {});
      await Promise.allSettled([...work]);
      await cdp.send("Fetch.disable").catch(() => {});
      cdp.close();
    }
  }

  return { selectOptionWithKeys, evaluateBoolean, evaluateJson, evaluate, clickControl, clickDisabledControl, insertText, replaceInputText, connectRenderer, connectCdpWebSocket, withRequestGate };
}

export function closeWindowsWithUserAction(pid) {
  const command = `Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W {
  public delegate bool E(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(E e, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
}
"@
$target=[uint32]${pid}
$count=0
[W]::EnumWindows({ param($h,$l)
  if ([W]::IsWindowVisible($h)) {
    $windowPid=[uint32]0
    [void][W]::GetWindowThreadProcessId($h,[ref]$windowPid)
    if ($windowPid -eq $target) {
      [void][W]::PostMessage($h,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)
      $script:count++
    }
  }
  return $true
},[IntPtr]::Zero) | Out-Null
Write-Output $count`;
  const result = spawnSync("powershell", ["-NoProfile", "-Command", command], {
    encoding: "utf8",
    windowsHide: true
  });

  if (result.status !== 0) {
    throw new Error(`Failed to post WM_CLOSE to profile window: ${result.stderr || result.stdout}`);
  }

  return Number(result.stdout.trim() || 0);
}
