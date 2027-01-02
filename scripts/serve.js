// Local static server for the slice. Zero dependencies (node:http only).
// With --admin it also saves review decisions (scripts/admin.js). With an AI key it also asks the judge
// about new pairs (scripts/judge/service.js). Both change files, so then it only listens on this computer.
// Maps: / -> src/client, /core/ -> src/core, /data/ -> src/data.
import { existsSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createReviewer } from "./admin.js";
import { ENV_FILE } from "./content-files.js";
import { createBuilder } from "./judge/builder.js";
import { createHealth } from "./judge/health.js";
import { createHelper } from "./judge/helper.js";
import { chooseProviders, chooseStrong, createAsk } from "./judge/providers.js";
import { createJudge } from "./judge/service.js";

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

const LINES = "application/x-ndjson";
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

// `ask` asks the AI about a pair (createAsk). Without it, a pair with no recipe makes nothing. With
// `health` the admin menu can also ask one of the models to help with the review, or one of `strong`. `askPlan` is
// for the plans of the admin, which are long questions.
export function createServer({
  admin = false,
  dataDir = DATA,
  ask = null,
  askPlan = ask,
  health,
  strong,
  dailyLimit,
  log,
} = {}) {
  const review = admin ? createReviewer(dataDir) : null;
  const helper = admin && health ? createHelper({ dataDir, health, strong, log }) : null;
  const plan = admin ? createBuilder({ dataDir, ask: askPlan, log }) : null;
  const judge = ask ? createJudge({ dataDir, ask, health, dailyLimit, log }) : null;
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
    // The status answers either way, so the client knows what is on without a failed request.
    if (req.method === "GET" && req.url === "/admin/status") return sendJson(200, { admin });
    if (req.method === "GET" && req.url === "/judge/status")
      return sendJson(200, judge?.getStatus() ?? { judge: false, state: "off" });
    if (admin && req.url === "/admin/helper" && ["GET", "POST"].includes(req.method)) {
      return sendJson(...(helper ? await helper(req) : [200, { models: [] }]));
    }
    if (judge && req.method === "POST" && req.url === "/judge") {
      // For a client that asks for it, each stage is a line of JSON, and { status, body } is the last one.
      const isLive = req.headers.accept?.includes(LINES);
      const sendLine = (line) => {
        if (!res.headersSent) {
          // Proxies must not hold the lines back to compress or collect them.
          const live = { "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" };
          res.writeHead(200, { ...headers, ...live, "Content-Type": LINES });
        }
        if (!res.destroyed) res.write(`${JSON.stringify(line)}\n`);
      };
      const [status, body] = await judge.handle(req, isLive ? sendLine : undefined);
      if (!res.headersSent) return sendJson(status, body);
      sendLine({ status, body });
      return res.end();
    }
    if (admin && req.method === "POST" && req.url === "/admin/plan") {
      return sendJson(...(await plan(req)));
    }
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

const PLAN_SECONDS = 60; // a plan is a long question, and the admin waits for it

// What only the admin menu asks with. These models have their own health, so that a slow plan never puts the
// judge of the players to rest, and a wrong setting here does not turn it off.
function adminSettings(onFallback) {
  const seconds = Math.max(PLAN_SECONDS, Number(process.env.JUDGE_TIMEOUT) || 0);
  const planners = chooseProviders({ ...process.env, JUDGE_TIMEOUT: String(seconds) });
  const planHealth = createHealth(planners);
  planHealth.check();
  const askPlan = createAsk(planners, { onFallback, health: planHealth });
  try {
    const strong = createHealth(chooseStrong());
    strong.check();
    return { askPlan, strong };
  } catch (err) {
    console.log(`No strong models for the review helper: ${err.message}`);
    return { askPlan };
  }
}

// The settings of the judge, or none when there is no key or a setting is wrong. The game works without it.
function judgeSettings(admin) {
  try {
    const providers = chooseProviders();
    if (!providers.some(({ apiKey }) => apiKey)) return {};
    const onFallback = (err, next) => console.log(`${err.message}. Asking ${next} instead.`);
    const dailyLimit = Number(process.env.JUDGE_DAILY_LIMIT) || undefined;
    const health = createHealth(providers);
    health.check().then(() => console.log(health.describe()));
    const ask = createAsk(providers, { onFallback, health });
    return { ask, health, dailyLimit, ...(admin && adminSettings(onFallback)) };
  } catch (err) {
    console.log(`The AI judge is off: ${err.message}`);
    return {};
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE); // keeps variables that are already set
  const port = Number(process.env.PORT) || 3000;
  const admin = process.argv.includes("--admin");
  const settings = judgeSettings(admin);
  const extras = [admin && "the admin menu", settings.ask && "the AI judge"].filter(Boolean);
  createServer({ admin, ...settings }).listen(port, extras.length ? "127.0.0.1" : undefined, () => {
    const also = extras.length ? ` with ${extras.join(" and ")}` : "";
    console.log(`ForeverCraft running at http://localhost:${port}${also}`);
  });
}
