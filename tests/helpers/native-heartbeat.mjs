/** Read only complete, contiguous observations from the owned writer journal. */
export function readNativeHeartbeat(text) {
  if (typeof text !== "string" || Buffer.byteLength(text, "utf8") > 64 * 1024) {
    throw new Error("Owned heartbeat journal exceeds its input bound.");
  }
  const end = text.lastIndexOf("\n");
  if (end < 0) return undefined;
  let count = 0;
  for (const line of text.slice(0, end).split("\n")) {
    const value = Number(line);
    if (!/^[1-9][0-9]*$/u.test(line) || !Number.isSafeInteger(value) || value !== count + 1) {
      throw new Error("Owned heartbeat journal contains an invalid complete record.");
    }
    count = value;
  }
  // A writer suspended during its last append cannot manufacture completed progress.
  return count;
}
