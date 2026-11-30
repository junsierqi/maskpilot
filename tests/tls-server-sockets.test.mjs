import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { trackTlsServerSockets } from "./helpers/tls-server-sockets.mjs";

test("controlled TLS fixture owns raw and CONNECT sockets separately and observes peer reset cleanup", () => {
  const server = new EventEmitter(), sockets = new Set(), raw = new EventEmitter(), secure = new EventEmitter();
  const observer = trackTlsServerSockets(server, sockets);
  server.emit("connection", raw); server.emit("secureConnection", secure); server.emit("secureConnection", secure);
  assert.equal(sockets.size, 2); assert.equal(secure.listenerCount("error"), 1);
  assert.doesNotThrow(() => secure.emit("error", Object.assign(new Error("peer closed"), { code: "ECONNRESET" })));
  assert.equal(observer.peerResets, 1); assert.deepEqual(observer.failures, []);
  secure.emit("close"); raw.emit("close"); assert.equal(sockets.size, 0);
});

test("controlled TLS fixture retains unexpected encrypted and handshake failures", () => {
  const server = new EventEmitter(), sockets = new Set(), secure = new EventEmitter();
  const observer = trackTlsServerSockets(server, sockets), socketError = Object.assign(new Error("unavailable peer"), { code: "EHOSTUNREACH" });
  server.emit("secureConnection", secure); secure.emit("error", socketError);
  const handshakeError = Object.assign(new Error("invalid handshake"), { code: "ERR_SSL_WRONG_VERSION_NUMBER" });
  server.emit("tlsClientError", handshakeError, secure);
  assert.deepEqual(observer.failures, [socketError, handshakeError]); assert.equal(observer.peerResets, 0);
});
