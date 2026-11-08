import { browserControlAction } from "./definition-builders.js";
import { AUTOMATION_API_NAMESPACE, type BrowserControlApiContract } from "./model.js";
import { arraySchema, booleanSchema, browserActionStringSchema, browserJsonValueSchema, literalSchema, numberSchema, objectSchema, stringSchema } from "./schema-builders.js";
import { PROFILE_BROWSER_ACTION_LIMITS } from "../profile-core/index.js";

export function buildBrowserControlApiContract(): BrowserControlApiContract {
  return {
    endpoint: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/browser-control`,
    attachment: "running-maskpilot-profile",
    rawCdpAllowed: false,
    externalBrowserAttachmentAllowed: false,
    arbitraryScriptAllowed: false,
    routeThrough: ["Profile Core", "Browser Bridge", "Runtime Adapter", "Diagnostics Center"],
    actions: [
      browserControlAction("listPages", "browserControl.listPages", "low", objectSchema({ action: literalSchema("listPages") }), objectSchema({ pages: arraySchema(objectSchema({ id: stringSchema(), url: stringSchema(), title: stringSchema() })) }), []),
      browserControlAction("pageState", "browserControl.pageState", "low", objectSchema({ action: literalSchema("pageState") }), objectSchema({ pageState: objectSchema({ url: stringSchema(), title: stringSchema(), readyState: stringSchema() }) }), []),
      browserControlAction("screenshot", "browserControl.screenshot", "medium", { ...objectSchema({ action: literalSchema("screenshot"), fullPage: booleanSchema() }), required: ["action"] }, objectSchema({ screenshot: objectSchema({ mimeType: literalSchema("image/png"), encoding: literalSchema("base64"), data: { type: "string", maxLength: 3 * 1024 * 1024 } }) }), ["screenshot.data"]),
      browserControlAction("navigate", "browserControl.navigate", "medium", objectSchema({ action: literalSchema("navigate"), url: browserActionStringSchema("url", false, "HTTP or HTTPS without embedded credentials.") }), objectSchema({ navigation: objectSchema({ url: stringSchema(), status: stringSchema() }) }), []),
      browserControlAction("waitForSelector", "browserControl.waitForSelector", "low", objectSchema({ action: literalSchema("waitForSelector"), selector: browserActionStringSchema("selector"), timeoutMs: { type: "integer", minimum: 0, maximum: PROFILE_BROWSER_ACTION_LIMITS.timeoutMs } }), objectSchema({ wait: objectSchema({ selector: stringSchema(), found: booleanSchema() }) }), []),
      browserControlAction("click", "browserControl.click", "medium", objectSchema({ action: literalSchema("click"), selector: browserActionStringSchema("selector") }), objectSchema({ input: objectSchema({ selector: stringSchema() }) }), []),
      browserControlAction("type", "browserControl.type", "high", objectSchema({ action: literalSchema("type"), selector: browserActionStringSchema("selector"), text: browserActionStringSchema("text", true) }), objectSchema({ input: objectSchema({ selector: stringSchema() }) }), ["input.text", "text", "typedText"]),
      browserControlAction("evaluateJson", "browserControl.evaluateJson", "high", objectSchema({ action: literalSchema("evaluateJson"), expression: browserActionStringSchema("expression", false, "Bounded DOM/native data query in an isolated reader world. At most 256 syntax nodes and 32 levels; functions, callbacks, constructors, assignments and page-defined globals are unsupported.") }), objectSchema({ evaluation: objectSchema({ type: stringSchema(), value: browserJsonValueSchema() }) }), ["expression", "evaluation.value", "rawEvaluation"]),
      browserControlAction("listDownloads", "browserControl.listDownloads", "low", objectSchema({ action: literalSchema("listDownloads") }), objectSchema({ downloads: arraySchema(objectSchema({ name: stringSchema(), size: numberSchema() })) }), [])
    ]
  };
}
