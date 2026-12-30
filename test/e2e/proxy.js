// Serves the game under /proxy/3000/, the way code-server's port proxy does, for the browser tests.
// Like code-server, it adds the base path to redirects but never adds a missing trailing slash.
import { createServer as createHttpServer, request } from "node:http";
import { fileURLToPath } from "node:url";
import { createServer } from "../../scripts/serve.js";

const BASE = "/proxy/3000";

// Resolves to the proxy server, listening on the given port (0 picks a free one).
export async function startProxy(options, port = 0) {
  const game = createServer(options);
  await new Promise((done) => game.listen(0, "127.0.0.1", done));
  const proxy = createHttpServer((req, res) => {
    if (!`${req.url}/`.startsWith(`${BASE}/`)) return res.writeHead(404).end();
    const path = req.url.slice(BASE.length) || "/";
    const target = { host: "127.0.0.1", port: game.address().port, path };
    const forward = request({ ...target, method: req.method, headers: req.headers }, (from) => {
      const { location } = from.headers;
      if (location?.startsWith("/")) from.headers.location = BASE + location;
      res.writeHead(from.statusCode, from.headers);
      from.pipe(res);
    });
    forward.on("error", () => res.writeHead(502).end());
    req.pipe(forward);
  });
  proxy.on("close", () => {
    game.close();
    game.closeAllConnections();
  });
  await new Promise((done) => proxy.listen(port, done));
  return proxy;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await startProxy({}, Number(process.env.PORT));
}
