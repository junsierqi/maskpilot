import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { tsImport } from "tsx/esm/api";
import { randomBytes } from "node:crypto";

const { sealTransferBytes, openTransferBytes, TransferEnvelopeError, PORTABLE_TRANSFER_MAX_BYTES } = await tsImport("../src/persistence/transfer-envelope.ts", import.meta.url);
const password = "test-only portable passphrase";
const isSafeError = error => error instanceof TransferEnvelopeError && error.code === "MP_TRANSFER_ENVELOPE_INVALID" && !error.message.includes(password);

test("portable protection roundtrips independent buffers and randomizes every package", async () => {
  const plain = Buffer.concat([Buffer.from('private profile state: '), randomBytes(4096)]), original = Buffer.from(plain);
  const a = await sealTransferBytes(plain, password), b = await sealTransferBytes(plain, password);
  assert.notDeepEqual(a, b); assert.deepEqual(plain, original);
  assert.equal(a.includes(Buffer.from('private profile state: ')), false);
  assert.deepEqual(await openTransferBytes(new Uint8Array(a), password), plain);
  assert.deepEqual(await openTransferBytes(b, password), plain);
  assert.deepEqual(await openTransferBytes(await sealTransferBytes(Buffer.alloc(0), password), password), Buffer.alloc(0));
});

test("wrong passwords and modified header salt nonce tag or ciphertext never return plaintext", async () => {
  const sealed = await sealTransferBytes(randomBytes(256), password);
  await assert.rejects(openTransferBytes(sealed, password + '!'), isSafeError);
  for (const offset of [0, 7, 8, 24, 36, sealed.length - 1]) {
    const corrupt = Buffer.from(sealed); corrupt[offset] ^= 1;
    await assert.rejects(openTransferBytes(corrupt, password), isSafeError);
  }
  await assert.rejects(openTransferBytes(sealed.subarray(0, 40), password), isSafeError);
});

test("bounded readers reject authenticated oversized expansion and caller bound overrides", async () => {
  const plain = Buffer.alloc(8192, 65), sealed = await sealTransferBytes(plain, password);
  assert.ok(sealed.length < 1024);
  await assert.rejects(openTransferBytes(sealed, password, { maximumBytes: 1024 }), isSafeError);
  await assert.rejects(sealTransferBytes(plain, password, { maximumBytes: 1024 }), isSafeError);
  for (const maximumBytes of [0, -1, 1.5, PORTABLE_TRANSFER_MAX_BYTES + 1]) {
    await assert.rejects(sealTransferBytes(Buffer.alloc(0), password, { maximumBytes }), isSafeError);
    await assert.rejects(openTransferBytes(sealed, password, { maximumBytes }), isSafeError);
  }
});

test("invalid inputs and passwords fail with static errors without modifying caller data", async () => {
  for (const value of [undefined, null, {}, 'plaintext']) await assert.rejects(sealTransferBytes(value, password), isSafeError);
  for (const key of ['', 'short', ' '.repeat(20), 'x'.repeat(1025), 'x'.repeat(12) + '\ud800']) {
    await assert.rejects(sealTransferBytes(Buffer.from('private'), key), isSafeError);
  }
  const sealed = await sealTransferBytes(Buffer.from('private'), password);
  for (const value of [null, {}, 'plaintext', sealed.subarray(0, 10)]) await assert.rejects(openTransferBytes(value, password), isSafeError);
});
