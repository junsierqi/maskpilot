import type { Profile } from "../../profile-core/index.js";
import { AutomationProfileProjectionUnavailableError, AutomationRouteUnavailableError } from "../model.js";
import { toProfileProjection } from "../projections.js";
import type { MaskPilotApplication } from "./model.js";

type ProjectionField = "proxy" | "runtimeSettings" | "diagnostics";
type Dependencies = Pick<MaskPilotApplication, "profiles" | "proxies" | "runtimeSettings" | "diagnosticSummaries" | "listProfiles">;

/** Owner command results and optional display reads have separate failure semantics. */
export function createProfileProjectionReader(app: Dependencies) {
  const read = <T>(operation: () => Promise<T>) => Promise.resolve().then(operation);
  async function command(profile: Profile) {
    const [proxy, settings, summaries] = await Promise.allSettled([
      read(() => app.proxies.read(profile.references.proxyId)), read(() => app.runtimeSettings.read(profile.references.runtimeSettingsId)), read(() => app.diagnosticSummaries([profile.id]))
    ]);
    const unavailable: ProjectionField[] = [];
    if (proxy.status === "rejected") unavailable.push("proxy");
    if (settings.status === "rejected" || !settings.value) unavailable.push("runtimeSettings");
    if (summaries.status === "rejected" || !summaries.value.has(profile.id)) unavailable.push("diagnostics");
    const projected = toProfileProjection(profile, app.profiles.runtimeActions(profile), {
      runtimeAvailability: app.profiles.runtimeAvailability(profile), configurationActions: app.profiles.configurationActions(profile),
      ...(proxy.status === "fulfilled" ? { proxy: proxy.value ?? null } : {}),
      ...(settings.status === "fulfilled" && settings.value ? { startupUrl: settings.value.startupUrl ?? "" } : {}),
      ...(summaries.status === "fulfilled" ? { diagnostics: summaries.value.get(profile.id) } : {})
    });
    if (unavailable.length) throw new AutomationProfileProjectionUnavailableError(projected, unavailable);
    return projected;
  }

  async function list() {
    const original = await app.listProfiles();
    await Promise.all(original.map(profile => app.profiles.reconcileStatus(profile.id)));
    const profiles = await app.listProfiles();
    const [proxies, settings, summaries] = await Promise.allSettled([
      read(() => app.proxies.list()), read(() => app.runtimeSettings.list()), read(() => app.diagnosticSummaries(profiles.map(profile => profile.id)))
    ]);
    const unavailable: ProjectionField[] = [];
    if (proxies.status === "rejected") unavailable.push("proxy");
    if (settings.status === "rejected") unavailable.push("runtimeSettings");
    if (summaries.status === "rejected" || profiles.some(profile => !summaries.value.has(profile.id))) unavailable.push("diagnostics");
    if (unavailable.length || proxies.status !== "fulfilled" || settings.status !== "fulfilled" || summaries.status !== "fulfilled") {
      throw new AutomationRouteUnavailableError("Profile display details are unavailable. Restore access and refresh.", { reason: "profile-projection-unavailable", unavailableFields: unavailable });
    }
    const byProxy = new Map(proxies.value.map(proxy => [proxy.id, proxy]));
    const bySettings = new Map(settings.value.map(record => [record.id, record]));
    if (profiles.some(profile => !bySettings.has(profile.references.runtimeSettingsId))) {
      throw new AutomationRouteUnavailableError("Profile Runtime Settings are unavailable. Restore access and refresh.", { reason: "profile-projection-unavailable", unavailableFields: ["runtimeSettings"] });
    }
    return profiles.map(profile => toProfileProjection(profile, app.profiles.runtimeActions(profile), {
      runtimeAvailability: app.profiles.runtimeAvailability(profile), configurationActions: app.profiles.configurationActions(profile),
      diagnostics: summaries.value.get(profile.id), startupUrl: bySettings.get(profile.references.runtimeSettingsId)!.startupUrl ?? "", proxy: byProxy.get(profile.references.proxyId) ?? null
    }));
  }
  return { command, list };
}
