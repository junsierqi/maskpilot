const { contextBridge } = require("electron");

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
  }
});
