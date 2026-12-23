// Local static server for the slice. Zero dependencies (node:http only).
// Maps: / -> src/client, /core/ -> src/core, /data/ -> src/data.
import { createServer as createHttpServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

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

const MOUNTS = [
  { prefix: "/core/", dir: join(ROOT, "core") },
  { prefix: "/data/", dir: join(ROOT, "data") },
  { prefix: "/", dir: join(ROOT, "client") },
];

// Returns the absolute file path for a URL path, or null if it is not allowed.
export function resolveFile(urlPath) {
  const pathOnly = decodeURIComponent(urlPath.split("?")[0]);
  const mount = MOUNTS.find((m) => pathOnly.startsWith(m.prefix));
  if (!mount) return null;
  let rel = pathOnly.slice(mount.prefix.length);
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  const file = normalize(join(mount.dir, rel));
  const inside = relative(mount.dir, file);
  if (inside.startsWith("..") || inside.startsWith(sep) || inside === "") return null;
  return file;
}

export function createServer() {
  return createHttpServer(async (req, res) => {
    const headers = { "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff" };
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { ...headers, Allow: "GET, HEAD" }).end();
      return;
    }
    const file = resolveFile(req.url || "/");
    try {
      if (!file) throw new Error("not found");
      const info = await stat(file);
      if (!info.isFile()) throw new Error("not found");
      const body = await readFile(file);
      res.writeHead(200, {
        ...headers,
        "Content-Type": MIME[extname(file)] || "application/octet-stream",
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
  createServer().listen(port, () => {
    console.log(`ForeverCraft running at http://localhost:${port}`);
  });
}
