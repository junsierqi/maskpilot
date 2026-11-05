import type { ExecutionPlan } from "../browser-bridge/index.js";

/** Translate the Bridge routing requirement into Chrome's native preference switch. */
export function chromiumWebRtcLaunchArgs(plan: ExecutionPlan | undefined): readonly string[] {
  const relayOnly = plan?.requirements.some(requirement =>
    requirement.id === "network.webRtc" && requirement.kind === "proxy" && requirement.expectedValue === "relay-only"
  );
  return relayOnly ? ["--webrtc-ip-handling-policy=disable_non_proxied_udp"] : [];
}
