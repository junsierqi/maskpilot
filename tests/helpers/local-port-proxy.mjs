import { createServer, request as requestHttp } from "node:http";
import { connect } from "node:net";

/** Wire one controlled HTTP proxy route; WebSocket framing stays in the ws provider. */
export async function createLocalPortProxy(hostname, allowedPorts) {
  const requests = [], sockets = new Set();
  const watch = socket => {
    if (sockets.has(socket)) return socket;
    sockets.add(socket);
    socket.on("error", () => {});
    socket.on("close", () => sockets.delete(socket));
    return socket;
  };
  const destination = value => {
    try {
      const url = new URL(value);
      const port = Number(url.port || (url.protocol === "https:" || url.protocol === "wss:" ? 443 : 80));
      return url.hostname === hostname && allowedPorts.includes(port) ? { url, port } : undefined;
    } catch { return undefined; }
  };
  const server = createServer((request, response) => {
    const target = destination(request.url);
    if (!target) { response.writeHead(502); response.end(); return; }
    requests.push({ method: request.method, hostname, port: target.port });
    const headers = { ...request.headers };
    delete headers["proxy-authorization"];
    delete headers["proxy-connection"];
    const upstream = requestHttp({ hostname: "127.0.0.1", port: target.port, path: target.url.pathname + target.url.search, method: request.method, headers }, result => {
      response.writeHead(result.statusCode, result.headers);
      result.pipe(response);
    });
    upstream.on("socket", watch);
    upstream.on("error", () => { if (!response.headersSent) response.writeHead(502); response.end(); });
    request.pipe(upstream);
  });
  server.on("connection", watch);
  function tunnel(request, client, head, target, upgrade) {
    requests.push({ method: upgrade ? "UPGRADE" : "CONNECT", hostname, port: target.port });
    const upstream = watch(connect(target.port, "127.0.0.1"));
    upstream.on("error", () => client.destroy());
    upstream.once("connect", () => {
      if (client.destroyed) { upstream.destroy(); return; }
      if (upgrade) {
        const headers = [];
        for (let index = 0; index < request.rawHeaders.length; index += 2) {
          if (request.rawHeaders[index].toLowerCase() !== "proxy-authorization") headers.push(`${request.rawHeaders[index]}: ${request.rawHeaders[index + 1]}`);
        }
        upstream.write(`${request.method} ${target.url.pathname + target.url.search} HTTP/${request.httpVersion}\r\n${headers.join("\r\n")}\r\n\r\n`);
      } else client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) upstream.write(head);
      client.pipe(upstream); upstream.pipe(client);
    });
    client.once("close", () => upstream.destroy());
    upstream.once("close", () => client.destroy());
  }
  server.on("connect", (request, client, head) => {
    const target = destination(`https://${request.url}`);
    if (!target) { client.end("HTTP/1.1 502 Bad Gateway\r\n\r\n"); return; }
    tunnel(request, client, head, target, false);
  });
  server.on("upgrade", (request, client, head) => {
    const target = destination(request.url);
    if (!target) { client.destroy(); return; }
    tunnel(request, client, head, target, true);
  });
  server.on("clientError", (_error, client) => client.destroy());
  await new Promise((complete, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => { server.off("error", reject); complete(); });
  });
  return {
    port: server.address().port,
    requests,
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise(complete => server.close(complete));
    }
  };
}
