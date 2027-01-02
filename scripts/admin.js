// The review endpoint behind the admin menu (ADR 0009). It changes the content files, so it only runs
// with `npm run admin`.
import { applyDecision } from "../src/core/build.js";
import { formatContent, parseTexts, readTexts, writeTexts } from "./content-files.js";
import { isJson, readBody } from "./request.js";

const MAX_UNDO = 50;

// Returns a handler for POST /admin/review, with the decisions applyDecision takes, and POST
// /admin/undo. The handler returns [status, body].
// Undo lasts while the server runs. Nothing else remembers what was denied.
export function createReviewer(dataDir) {
  const history = []; // { before, after }, newest last

  function review(decisions) {
    const before = readTexts(dataDir);
    const after = formatContent(applyDecision(parseTexts(before), decisions));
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
    if (!isJson(req)) return [415, { error: "expected application/json" }];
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
