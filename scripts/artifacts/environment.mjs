import { engineeringTmpdir, resolveEngineeringOutput } from "./paths.mjs";
// Loaded only by engineering commands and fixtures, never by an installed product.
engineeringTmpdir();
for (const key of ["MASKPILOT_APP_DATA", "MASKPILOT_ELECTRON_USER_DATA", "MASKPILOT_DESKTOP_READY_FILE", "MASKPILOT_DESKTOP_PHASE_FILE", "MASKPILOT_LOCAL_API_READY_FILE"]) {
    if (process.env[key])
        process.env[key] = resolveEngineeringOutput(process.env[key]);
}
