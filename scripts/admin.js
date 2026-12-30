// The review endpoint behind the admin menu (ADR 0009). It changes the content files, so it only runs
// with `npm run admin`.
import { applyReview } from "../src/core/content.js";
import { formatContent, parseTexts, readTexts, writeTexts } from "./content-files.js";

const MAX_BODY = 1_000_000;
const MAX_UNDO = 50;

async function readBody(req) {
  let body = "";
  req.setEncoding("utf8"); // so a character split across two chunks stays whole
  for await (const chunk of req) {
    body += chunk;
    if (body.length > MAX_BODY) throw new Error("request too large");
  }
  return JSON.parse(body);
}

// Returns a handler for POST /admin/review, with the decisions applyReview takes, and POST
// /admin/undo. The handler returns [status, body].
// Undo lasts while the server runs. Nothing else remembers what was denied.
export function createReviewer(dataDir) {
  const history = []; // { before, after }, newest last

  function review(decisions) {
    const before = readTexts(dataDir);
    const after = formatContent(applyReview(parseTexts(before), decisions));
    writeTexts(dataDir, after);
    history.push({ before, after });
    if (history.length > MAX_UNDO) history.shift();
  }

  function undo() {
    const last = history.at(-1);
    if (!last) throw new Error("there is nothing to undo");
    const now = readTexts(dataDir);
    if (Object.keys(now).some((kind) => now[kind] !== last.after[kind])) {
      throw new Error("the files have changed since");
    }
    writeTexts(dataDir, last.before);
    history.pop();
  }

  return async (req) => {
    // A JSON body cannot be sent from another site without a preflight, which this server refuses.
    if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) {
      return [415, { error: "expected application/json" }];
    }
    try {
      const body = await readBody(req);
      if (req.url === "/admin/undo") undo();
      else review(body);
      return [200, { ok: true }];
    } catch (err) {
      return [400, { error: err.message }];
    }
  };
}
