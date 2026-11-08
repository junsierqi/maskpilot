import type { ProfileApplicationService } from "../../profile-core/index.js";
import type { RuntimeExecutionBridge } from "../../runtime-adapter/index.js";
import { AutomationRouteUnavailableError } from "../model.js";

/** Reconciliation and Stop remain Profile Core commands, restricted to this application's sessions. */
export async function shutdownOwnedProfiles(profiles: ProfileApplicationService, runtime: RuntimeExecutionBridge): Promise<{ readonly terminalProfileIds: readonly string[] }> {
  const terminalProfileIds: string[] = [];
  const results = await Promise.allSettled((await profiles.list()).map(async profile => {
    const sessions = await runtime.listByProfile(profile.id);
    if (!sessions.some(session => session.status === "starting" || session.status === "running")) return;
    const current = await profiles.reconcileStatus(profile.id);
    if (!current) throw new Error("Owned Profile disappeared during shutdown.");
    if (profiles.runtimeActions(current).includes("stop")) {
      const stopped = await profiles.stop(profile.id);
      if (stopped.status !== "stopped") throw new Error("Owned Profile did not reach stopped state.");
    } else if (!["stopped", "failed", "crashed"].includes(current.status)) {
      throw new Error("Owned Profile shutdown could not establish a terminal state.");
    }
    terminalProfileIds.push(profile.id);
  }));
  if (results.some(result => result.status === "rejected")) throw new AutomationRouteUnavailableError("Some owned Profiles could not be stopped. The service remains available; inspect current states before retrying Quit.");
  return { terminalProfileIds: terminalProfileIds.sort() };
}
