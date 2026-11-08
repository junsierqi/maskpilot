/** Private parent/sidecar channel; it exposes no HTTP shutdown or browser control operation. */
export function installDesktopControl(input: { readonly shutdown: () => Promise<void> }): void {
  if (!process.send) return;
  const waiting = new Set<string>();
  let closing: Promise<void> | undefined;

  async function reply(id: string, status: "closed" | "failed"): Promise<void> {
    if (!process.connected || !process.send) return;
    await new Promise<void>(resolve => process.send!({ type: "maskpilot.shutdown.result", id, status }, () => resolve()));
  }

  function close(): void {
    if (closing) return;
    closing = (async () => {
      await input.shutdown();
      while (waiting.size) {
        const ids = [...waiting]; waiting.clear();
        await Promise.all(ids.map(id => reply(id, "closed")));
      }
      process.exitCode = 0;
      if (process.connected) process.disconnect();
    })().catch(async () => {
      const ids = [...waiting]; waiting.clear();
      await Promise.all(ids.map(id => reply(id, "failed")));
      if (!process.connected) console.error("MP_APPLICATION_SHUTDOWN_FAILED: The local service retains ownership after shutdown failure.");
    }).finally(() => { closing = undefined; });
  }

  process.on("message", (value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const message = value as Record<string, unknown>;
    if (message.type !== "maskpilot.shutdown" || typeof message.id !== "string" || !/^[a-z0-9-]{1,128}$/iu.test(message.id)) return;
    waiting.add(message.id); close();
  });
  process.on("disconnect", close);
}
