import assert from "node:assert/strict";

/** An unavailable connection is not evidence that a native counter is zero. */
export async function nativeHistogramCount(connection, name) {
  let result;
  try { result = await connection.send("Browser.getHistogram", { name, delta: false }); }
  catch (error) {
    let protocol;
    try { protocol = JSON.parse(error.message); } catch { throw error; }
    if (protocol?.code === -32602 && protocol.message === `Cannot find histogram: ${name}`) return 0;
    throw error;
  }
  assert.ok(Number.isSafeInteger(result?.histogram?.count) && result.histogram.count >= 0,
    "Native histogram count must be available and well-formed");
  return result.histogram.count;
}
