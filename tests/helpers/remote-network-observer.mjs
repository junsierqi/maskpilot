import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { request } from "node:https";
import { isIPv4, isIPv6 } from "node:net";

export async function loadRemoteNetworkObserver(path = process.env.MASKPILOT_REMOTE_NETWORK_CONFIG) {
  assert.ok(path, "Select the private remote network observer configuration file");
  const value = JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/u, ""));
  assert.equal(value.schemaVersion, 1);
  assert.ok(isIPv4(value.bind4));
  assert.ok(!value.bind6 || isIPv6(value.bind6));
  assert.match(value.zone, /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/u);
  for (const key of ["http", "https", "proxy", "dns", "stun", "turn", "turnTls"])
    assert.ok(Number.isInteger(value.ports?.[key]) && value.ports[key] >= 1 && value.ports[key] <= 65535);
  for (const key of ["adminKey", "proxyUsername", "proxyPassword", "turnUsername", "turnPassword"])
    assert.ok(typeof value[key] === "string" && value[key].length > 0);
  assert.match(value.caPem, /-----BEGIN CERTIFICATE-----/u);
  return value;
}

export function remoteAddress(config, family = 4) {
  if (family === 4) return config.bind4;
  assert.equal(family, 6); assert.ok(config.bind6, "Remote IPv6 address is unavailable"); return config.bind6;
}

export function remoteAuthority(config, port, family = 4) {
  const host = remoteAddress(config, family);
  return `${family === 6 ? `[${host}]` : host}:${port}`;
}

/** Trust this task CA only in this request; never alter process/global certificate verification. */
export async function remoteObserverRequest(config, path, { authenticate = true, expected = 200, binary = false, family = 4 } = {}) {
  const target = new URL(`https://${remoteAuthority(config, config.ports.https, family)}${path}`);
  const response = await new Promise((done, reject) => {
    let settled = false;
    const fail = error => { if (!settled) { settled = true; clearTimeout(timer); reject(error); } };
    const outgoing = request(target, { ca: config.caPem, rejectUnauthorized: true, agent: false,
      headers: authenticate ? { "x-maskpilot-observer-key": config.adminKey } : {} }, incoming => {
      const chunks = []; let size = 0;
      incoming.on("error", fail);
      incoming.on("data", chunk => {
        size += chunk.length;
        if (size > 2 * 1024 ** 2) { outgoing.destroy(new Error("Remote observer response exceeds bound")); return; }
        chunks.push(chunk);
      });
      incoming.once("end", () => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        done({ status: incoming.statusCode, headers: incoming.headers, body: Buffer.concat(chunks) });
      });
      incoming.once("aborted", () => fail(new Error("Remote observer response aborted")));
    });
    const timer = setTimeout(() => outgoing.destroy(new Error("Remote observer request exceeded ten seconds")), 10000);
    outgoing.once("error", fail); outgoing.end();
  });
  assert.equal(response.status, expected, "Remote observer returned an unexpected HTTP status");
  return binary ? response : { ...response, body: JSON.parse(response.body.toString("utf8")) };
}

export async function remoteSnapshot(config) {
  return (await remoteObserverRequest(config, "/snapshot")).body;
}

export async function remoteEvents(config, snapshot) {
  const value = (await remoteObserverRequest(config, `/events?since=${snapshot.seq}`)).body;
  return assertRemoteEventWindow(value, snapshot);
}

export function assertRemoteEventWindow(value, snapshot) {
  assert.ok(typeof snapshot.boot === "string" && snapshot.boot.length > 0);
  assert.ok(Number.isSafeInteger(snapshot.seq) && snapshot.seq >= 0);
  assert.equal(value.boot, snapshot.boot, "Remote observer restarted during the observation window");
  assert.ok(Number.isSafeInteger(value.seq) && value.seq >= snapshot.seq);
  assert.ok(Array.isArray(value.events));
  assert.equal(value.events.length, value.seq - snapshot.seq, "Remote event window is incomplete or truncated");
  for (const [index, row] of value.events.entries()) {
    assert.equal(row.boot, snapshot.boot, "Event belongs to another observer boot");
    assert.equal(row.seq, snapshot.seq + index + 1, "Remote event sequence has a gap or duplicate");
  }
  return value.events;
}

export function remoteObserverPublicDescription(config) {
  return { schemaVersion: config.schemaVersion, ipv4: config.bind4, ipv6: config.bind6 ?? null, zone: config.zone,
    ports: config.ports, scope: "controlled remote endpoint; actual external Internet ingress is not inferred",
    harnessTls: "explicit per-request task CA; Native certificate policy unchanged" };
}
