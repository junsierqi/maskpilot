import { resolve } from "node:path";

// Directory protection pins a quiescent tree; managed creation and cleanup share its scope.
const directoryOperations = new Map<string, Promise<void>>();

export async function acquireChromiumConfigurationDirectory(directory: string): Promise<() => void> {
  const absolute = resolve(directory);
  const key = process.platform === "win32" ? absolute.toLowerCase() : absolute;
  const previous = directoryOperations.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>(complete => { release = complete; });
  const tail = previous.then(() => current);
  directoryOperations.set(key, tail);
  await previous;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    release();
    if (directoryOperations.get(key) === tail) directoryOperations.delete(key);
  };
}

export async function withChromiumConfigurationDirectory<T>(directory: string, operation: () => Promise<T>): Promise<T> {
  const release = await acquireChromiumConfigurationDirectory(directory);
  try { return await operation(); }
  finally { release(); }
}
