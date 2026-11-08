import { BrowserStorageError, BrowserStorageUnavailableError } from "../../browser-storage/index.js";
import { AutomationInputValidationError, AutomationRouteUnavailableError, type AutomationBrowserStoragePort } from "../model.js";

/** Owner errors become transport problems at composition, never in public routing. */
function adapt<Args extends unknown[], Result>(operation: (...args: Args) => Promise<Result>): (...args: Args) => Promise<Result> {
  return async (...args) => {
    try { return await operation(...args); }
    catch (error) {
      if (error instanceof BrowserStorageUnavailableError) throw new AutomationRouteUnavailableError(error.message);
      if (error instanceof BrowserStorageError) throw new AutomationInputValidationError(error.message, {
        reason: "browser-storage-invalid", ...(error.field ? { field: error.field } : {}), ...error.constraints
      });
      throw error;
    }
  };
}

export function adaptBrowserStorageApiPort(port: AutomationBrowserStoragePort): AutomationBrowserStoragePort {
  return {
    read: adapt(port.read.bind(port)),
    importCookies: adapt(port.importCookies.bind(port)),
    exportCookies: adapt(port.exportCookies.bind(port)),
    clear: adapt(port.clear.bind(port)),
    ...(port.list ? { list: adapt(port.list.bind(port)) } : {}),
    ...(port.saveSnapshot ? { saveSnapshot: adapt(port.saveSnapshot.bind(port)) } : {}),
    ...(port.convertTransfer ? { convertTransfer: adapt(port.convertTransfer.bind(port)) } : {}),
    ...(port.renameSnapshot ? { renameSnapshot: adapt(port.renameSnapshot.bind(port)) } : {}),
    ...(port.deleteSnapshot ? { deleteSnapshot: adapt(port.deleteSnapshot.bind(port)) } : {})
  };
}
