const { contextBridge, ipcRenderer } = require("electron");

function readConnection() {
  const arg = process.argv.find((entry) => entry.startsWith("--maskpilot-local-api="));
  if (!arg) return undefined;

  try {
    return JSON.parse(decodeURIComponent(arg.slice("--maskpilot-local-api=".length)));
  } catch {
    return undefined;
  }
}

const connection = readConnection();

contextBridge.exposeInMainWorld("maskPilotDesktop", {
  getConnection() {
    return connection;
  },
  onShutdownState(callback) {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, status) => {
      if (status === "pending" || status === "failed") callback(status);
    };
    ipcRenderer.on("maskpilot.desktop.shutdown-state", listener);
    return () => ipcRenderer.removeListener("maskpilot.desktop.shutdown-state", listener);
  }
});
