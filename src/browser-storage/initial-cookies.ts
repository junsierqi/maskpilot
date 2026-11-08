import type { BrowserCookie, BrowserStorageReference } from "./model.js";

export interface CookieInitialization {
  readonly browserStorageId: string;
  readonly profileId: string;
  readonly generation: string;
  readonly status: "pending" | "applied";
  readonly cookies: readonly BrowserCookie[];
  readonly cookieCount: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CookieInitializationRepository {
  readonly read: (storageId: string) => Promise<CookieInitialization | undefined>;
  readonly save: (record: CookieInitialization) => Promise<void>;
  readonly acknowledge: (reference: BrowserStorageReference, generation: string, now: Date) => Promise<void>;
}

export function mergeCookieInitialization(current: CookieInitialization | undefined, incoming: CookieInitialization): CookieInitialization {
  if (current && (current.browserStorageId !== incoming.browserStorageId || current.profileId !== incoming.profileId)) throw new Error("Cookie initialization belongs to a different Profile or Browser Storage.");
  return { ...incoming, createdAt: current?.createdAt ?? incoming.createdAt };
}

export function acknowledgeCookieInitialization(current: CookieInitialization | undefined, reference: BrowserStorageReference, generation: string, now: Date): CookieInitialization | undefined {
  if (!current) return undefined;
  mergeCookieInitialization(current, { ...current, browserStorageId: reference.id, profileId: reference.profileId });
  if (current.generation !== generation || current.status !== "pending") return current;
  return { ...current, status: "applied", cookies: [], updatedAt: now };
}

export function createCookieInitializationService(input: {
  readonly repository: CookieInitializationRepository;
  readonly assertReference: (reference: BrowserStorageReference) => Promise<void>;
  readonly parseCookies: (cookies: unknown) => readonly BrowserCookie[];
  readonly importCookies: (reference: BrowserStorageReference, cookies: readonly BrowserCookie[], now: Date) => Promise<unknown>;
}) {
  async function prepare(reference: BrowserStorageReference, now = new Date()) {
    await input.assertReference(reference);
    const record = await input.repository.read(reference.id);
    if (!record) return undefined;
    mergeCookieInitialization(record, { ...record, browserStorageId: reference.id, profileId: reference.profileId });
    if (record.status !== "pending") return undefined;
    await input.importCookies(reference, input.parseCookies(record.cookies), now);
    return { browserStorageId: reference.id, profileId: reference.profileId, generation: record.generation };
  }
  async function acknowledge(reference: BrowserStorageReference, token: { readonly browserStorageId: string; readonly profileId: string; readonly generation: string }, now = new Date()) {
    await input.assertReference(reference);
    if (token.browserStorageId !== reference.id || token.profileId !== reference.profileId || typeof token.generation !== "string" || !token.generation) throw new Error("Cookie initialization acknowledgement belongs to a different task.");
    await input.repository.acknowledge(reference, token.generation, now);
  }
  return {
    async schedule(reference: BrowserStorageReference, cookies: unknown, generation: string, now = new Date()) {
      const parsed = input.parseCookies(cookies);
      await input.assertReference(reference);
      if (!generation) throw new Error("Cookie initialization generation is required.");
      await input.repository.save({ browserStorageId: reference.id, profileId: reference.profileId, generation,
        status: "pending", cookies: parsed, cookieCount: parsed.length, createdAt: now, updatedAt: now });
    },
    async describe(reference: BrowserStorageReference) {
      await input.assertReference(reference);
      const record = await input.repository.read(reference.id);
      if (!record) return undefined;
      mergeCookieInitialization(record, { ...record, browserStorageId: reference.id, profileId: reference.profileId });
      return { status: record.status, cookieCount: record.cookieCount };
    },
    prepare,
    acknowledge,
    async apply(reference: BrowserStorageReference, now = new Date()) {
      const token = await prepare(reference, now);
      if (token) await acknowledge(reference, token, now);
    }
  };
}
