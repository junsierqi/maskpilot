export function trackTlsServerSockets(server, sockets) {
  const failures = [];
  let peerResets = 0;
  const observeError = error => {
    if (error.code === "ECONNRESET") peerResets++;
    else failures.push(error);
  };
  const track = socket => {
    if (sockets.has(socket)) return;
    sockets.add(socket);
    socket.on("error", observeError);
    socket.on("close", () => sockets.delete(socket));
  };
  server.on("connection", track);
  server.on("secureConnection", track);
  server.on("tlsClientError", observeError);
  return { failures, get peerResets() { return peerResets; } };
}
