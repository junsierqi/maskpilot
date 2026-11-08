import { agentTool } from "./definition-builders.js";
import { type AgentToolApiContract, type AgentToolDefinition, AUTOMATION_API_NAMESPACE } from "./model.js";
import { booleanSchema, literalSchema, objectSchema, stringSchema } from "./schema-builders.js";

export function buildAgentToolDefinitions(): readonly AgentToolDefinition[] {
  return [
    agentTool("discoverCapabilities", "capabilities.read", false, "low", ["discovery:read"], ["capabilities.read"], "Return API capabilities.", objectSchema({ tool: literalSchema("discoverCapabilities") })),
    agentTool("createProfile", "profile.create", false, "medium", ["management:write", "profile:write"], ["profile.create"], "Create a profile through Profile Core.", objectSchema({ tool: literalSchema("createProfile"), profile: objectSchema({}) })),
    agentTool("selectProfile", "profile.list", false, "low", ["management:read", "profile:read"], ["profile.list"], "Select an existing profile by ID.", objectSchema({ tool: literalSchema("selectProfile"), profileId: stringSchema() })),
    agentTool(
      "updateFingerprint",
      "fingerprint.update",
      false,
      "medium",
      ["management:write", "fingerprint:write"],
      ["fingerprint.update"],
      "Update fingerprint data through Fingerprint Core.",
      objectSchema({ tool: literalSchema("updateFingerprint"), fingerprintId: stringSchema(), fingerprint: objectSchema({}) })
    ),
    agentTool("launchProfile", "profile.launch", false, "high", ["launch:run"], ["profile.launch"], "Launch a MaskPilot profile.", objectSchema({ tool: literalSchema("launchProfile"), profileId: stringSchema() })),
    agentTool("startProfile", "profile.launch", false, "high", ["launch:run"], ["profile.launch"], "Start a MaskPilot profile.", objectSchema({ tool: literalSchema("startProfile"), profileId: stringSchema() })),
    agentTool("inspectProfile", "profile.list", false, "low", ["management:read", "profile:read", "diagnostics:read"], ["profile.list", "diagnostics.read"], "Inspect profile metadata and diagnostics summaries.", objectSchema({ tool: literalSchema("inspectProfile"), profileId: stringSchema() })),
    agentTool("readDiagnostics", "diagnostics.read", false, "low", ["diagnostics:read"], ["diagnostics.read"], "Read diagnostics reports.", objectSchema({ tool: literalSchema("readDiagnostics"), profileId: stringSchema() })),
    agentTool("runDiagnostics", "diagnostics.run", false, "medium", ["diagnostics:run"], ["diagnostics.run"], "Run diagnostics through Diagnostics Center.", objectSchema({ tool: literalSchema("runDiagnostics"), profileId: stringSchema() })),
    agentTool(
      "capturePageState",
      "browserControl.pageState",
      true,
      "low",
      ["browser-control:run"],
      ["browserControl.pageState"],
      "Capture current page state.",
      objectSchema({ tool: literalSchema("capturePageState"), profileId: stringSchema() })
    ),
    agentTool(
      "captureScreenshot",
      "browserControl.screenshot",
      true,
      "medium",
      ["browser-control:run"],
      ["browserControl.screenshot"],
      "Capture a screenshot from a running profile.",
      objectSchema({ tool: literalSchema("captureScreenshot"), profileId: stringSchema(), fullPage: booleanSchema() })
    ),
    agentTool(
      "capturePageBundle",
      "browserControl.pageState",
      true,
      "medium",
      ["browser-control:run", "diagnostics:read"],
      ["browserControl.pageState", "browserControl.screenshot", "diagnostics.read"],
      "Capture page state, screenshot metadata, and diagnostics summary.",
      objectSchema({ tool: literalSchema("capturePageBundle"), profileId: stringSchema() })
    ),
    agentTool(
      "actOnPage",
      "browserControl.click",
      true,
      "medium",
      ["browser-control:run"],
      ["browserControl.navigate", "browserControl.waitForSelector", "browserControl.click", "browserControl.type"],
      "Run a bounded browser action.",
      objectSchema({ tool: literalSchema("actOnPage"), profileId: stringSchema(), action: stringSchema(), selector: stringSchema() }),
      ["navigate", "waitForSelector", "click", "type"]
    )
  ];
}

export function buildAgentToolApiContract(): AgentToolApiContract {
  return {
    endpoint: `${AUTOMATION_API_NAMESPACE}/agent/run`,
    manifestVersion: 1,
    rawCdpAllowed: false,
    arbitraryScriptAllowed: false,
    externalBrowserLaunchAllowed: false,
    tools: buildAgentToolDefinitions()
  };
}
