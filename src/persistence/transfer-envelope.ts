import { createCipheriv, createDecipheriv, randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { deflateRaw, inflateRaw } from "node:zlib";

export const PORTABLE_TRANSFER_MAX_BYTES = 256 * 1024 * 1024;
const magic = Buffer.from("MPTPACK1", "ascii");
const headerBytes = magic.length + 16 + 12;
const tagBytes = 16;
const compress = promisify(deflateRaw), expand = promisify(inflateRaw);

export class TransferEnvelopeError extends Error {
  readonly code = "MP_TRANSFER_ENVELOPE_INVALID";
  constructor() {
    super("Transfer package or password is invalid, unsupported, or exceeds its supported size.");
    this.name = "TransferEnvelopeError";
  }
}

function bound(options: { readonly maximumBytes?: number }): number {
  const value = options.maximumBytes ?? PORTABLE_TRANSFER_MAX_BYTES;
  if (!Number.isSafeInteger(value) || value < 1 || value > PORTABLE_TRANSFER_MAX_BYTES) throw new TransferEnvelopeError();
  return value;
}

async function keyFor(password: unknown, salt: Buffer): Promise<Buffer> {
  if (typeof password !== "string" || password.length > 1024 || Buffer.byteLength(password) > 1024 || [...password].length < 12 || !password.trim()) throw new TransferEnvelopeError();
  const bytes = Buffer.from(password, "utf8");
  try {
    if (bytes.toString("utf8") !== password) throw new TransferEnvelopeError();
    return await new Promise<Buffer>((done, reject) => {
      scrypt(bytes, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => error ? reject(error) : done(key));
    });
  } finally { bytes.fill(0); }
}

/** Portable protection is independent of local OS secrets; callers own payload meaning. */
export async function sealTransferBytes(input: Uint8Array, password: string, options: { readonly maximumBytes?: number } = {}): Promise<Buffer> {
  let plaintext: Buffer | undefined, compressed: Buffer | undefined, key: Buffer | undefined;
  try {
    const maximum = bound(options);
    if (!(input instanceof Uint8Array) || input.byteLength > maximum) throw new TransferEnvelopeError();
    plaintext = Buffer.from(input);
    const header = Buffer.concat([magic, randomBytes(16), randomBytes(12)]);
    key = await keyFor(password, header.subarray(magic.length, magic.length + 16));
    compressed = await compress(plaintext);
    const cipher = createCipheriv("aes-256-gcm", key, header.subarray(magic.length + 16));
    cipher.setAAD(header);
    const ciphertext = Buffer.concat([cipher.update(compressed), cipher.final()]);
    return Buffer.concat([header, cipher.getAuthTag(), ciphertext]);
  } catch { throw new TransferEnvelopeError(); }
  finally { plaintext?.fill(0); compressed?.fill(0); key?.fill(0); }
}

/** Authenticate compressed bytes before expansion, with a caller-restrictable hard bound. */
export async function openTransferBytes(input: Uint8Array, password: string, options: { readonly maximumBytes?: number } = {}): Promise<Buffer> {
  let key: Buffer | undefined, partial: Buffer | undefined, final: Buffer | undefined, compressed: Buffer | undefined;
  try {
    const maximum = bound(options);
    if (!(input instanceof Uint8Array) || input.byteLength < headerBytes + tagBytes + 2 || input.byteLength > maximum + 1024 * 1024) throw new TransferEnvelopeError();
    const envelope = Buffer.from(input);
    if (!envelope.subarray(0, magic.length).equals(magic)) throw new TransferEnvelopeError();
    const header = envelope.subarray(0, headerBytes);
    key = await keyFor(password, header.subarray(magic.length, magic.length + 16));
    const decipher = createDecipheriv("aes-256-gcm", key, header.subarray(magic.length + 16));
    decipher.setAAD(header);
    decipher.setAuthTag(envelope.subarray(headerBytes, headerBytes + tagBytes));
    partial = decipher.update(envelope.subarray(headerBytes + tagBytes));
    final = decipher.final();
    compressed = Buffer.concat([partial, final]);
    return await expand(compressed, { maxOutputLength: maximum });
  } catch { throw new TransferEnvelopeError(); }
  finally { key?.fill(0); partial?.fill(0); final?.fill(0); compressed?.fill(0); }
}
