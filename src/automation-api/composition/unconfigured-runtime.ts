import { type RuntimeAdapter } from "../../runtime-adapter/index.js";

export function createUnconfiguredRuntimeAdapter(): RuntimeAdapter {
  return {
    kind: "chromium",
    async launch() {
      throw new Error("Runtime Adapter is not configured.");
    },
    async shutdown() {
      throw new Error("Runtime Adapter is not configured.");
    },
    async status() {
      return undefined;
    },
    async attachCdp(session, requestedAt) {
      return {
        sessionId: session.id,
        cdpEndpoint: "",
        attachedAt: requestedAt,
        status: "failed"
      };
    }
  };
}
