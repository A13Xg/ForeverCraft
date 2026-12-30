// Local static server for the slice. Zero dependencies (node:http only).
// With --admin it also saves review decisions (scripts/admin.js), and only listens on this computer.
// Maps: / -> src/client, /core/ -> src/core, /data/ -> src/data.
import { createServer as createHttpServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createReviewer } from "./admin.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)), "src");

export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const DATA = join(ROOT, "data");

// Returns the absolute file path for a URL path, or null if it is not allowed.
export function resolveFile(urlPath, dataDir = DATA) {
  const pathOnly = decodeURIComponent(urlPath.split("?")[0]);
  const mounts = [
    { prefix: "/core/", dir: join(ROOT, "core") },
    { prefix: "/data/", dir: dataDir },
    { prefix: "/", dir: join(ROOT, "client") },
  ];
  const mount = mounts.find((m) => pathOnly.startsWith(m.prefix));
  if (!mount) return null;
  let rel = pathOnly.slice(mount.prefix.length);
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  const file = normalize(join(mount.dir, rel));
  const inside = relative(mount.dir, file);
  if (inside.startsWith("..") || inside.startsWith(sep) || inside === "") return null;
  return file;
}

export function createServer({ admin = false, dataDir = DATA } = {}) {
  const review = admin ? createReviewer(dataDir) : null;
  return createHttpServer(async (req, res) => {
    const headers = { "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff" };
    const sendJson = (status, body) =>
      res
        .writeHead(status, {
          ...headers,
          "Content-Type": MIME[".json"],
          "Cache-Control": "no-store",
        })
        .end(JSON.stringify(body));
    // The status answers either way, so the client can hide the menu without a failed request.
    if (req.method === "GET" && req.url === "/admin/status") return sendJson(200, { admin });
    if (admin && req.method === "POST" && ["/admin/review", "/admin/undo"].includes(req.url)) {
      return sendJson(...(await review(req)));
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { ...headers, Allow: "GET, HEAD" }).end();
      return;
    }
    // Behind an editor's port proxy the page can open at /proxy/3000, with no trailing slash, where its
    // relative paths would miss. The proxy adds its base to this redirect, so they resolve.
    const [path, query] = (req.url || "/").split("?");
    if (path === "/") {
      const location = query ? `/index.html?${query}` : "/index.html";
      res.writeHead(302, { ...headers, Location: location, "Cache-Control": "no-store" }).end();
      return;
    }
    try {
      const file = resolveFile(req.url, dataDir); // throws when the address is malformed
      if (!file) throw new Error("not found");
      const info = await stat(file);
      if (!info.isFile()) throw new Error("not found");
      const body = await readFile(file);
      res.writeHead(200, {
        ...headers,
        "Content-Type": MIME[extname(file)] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      res
        .writeHead(404, { ...headers, "Content-Type": "text/plain; charset=utf-8" })
        .end("Not found");
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const admin = process.argv.includes("--admin");
  createServer({ admin }).listen(port, admin ? "127.0.0.1" : undefined, () => {
    console.log(
      `ForeverCraft running at http://localhost:${port}${admin ? " with the admin menu" : ""}`,
    );
  });
}
