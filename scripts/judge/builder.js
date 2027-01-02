// Plans a recipe that the admin typed (ADR 0019): asks the AI about the elements that do not exist yet, and how
// to make them from what is there. It saves nothing: the admin sees the plan first.
import { buildQuestion, readBuild, readDraft } from "../../src/core/build.js";
import { parseTexts, readTexts } from "../content-files.js";
import { isJson, readBody } from "../request.js";

const MAX_ROUNDS = 2;

// `ask` is createAsk's. Returns a handler for POST /admin/plan with { inputs: [name, name], output: name,
// remove: [recipe id], connections: { new id: [id, id] } }. It resolves to [status, { inputs, output, entries, trouble, model }]. When the AI cannot
// help, `trouble` says why, and the admin can fill in the plan by hand.
export function createBuilder({ dataDir, ask, log = console.log }) {
  async function plan(content, draft, remove) {
    let best = readBuild(content, draft, null);
    if (!draft.created.length) return { entries: [], trouble: null };
    if (!ask) return { entries: best.entries, trouble: "There is no AI to ask." };
    const isMissing = ({ entries }) =>
      entries.filter(({ item, isResult, ways }) => !item.emoji || (!isResult && !ways.length));
    const notes = [];
    let model = null;
    let trouble = null;
    for (let round = 1; round <= MAX_ROUNDS; round++) {
      try {
        const answer = await ask.text(buildQuestion(content, draft, notes), (m) => (model = m));
        const next = readBuild(content, draft, answer, remove);
        if (round === 1 || isMissing(next).length < isMissing(best).length) best = next;
        const missing = isMissing(next).map(({ item }) => item.name);
        if (!missing.length) break;
        notes.push(
          `An earlier answer had nothing usable for ${missing.join(", ")}. These pairs cannot be used: ${next.bad.join("; ") || "none were given"}. Give other pairs.`,
        );
      } catch (err) {
        log(`No plan from the AI: ${err.message}`);
        trouble = "The AI gave no answer.";
        break;
      }
    }
    const left = isMissing(best).map(({ item }) => item.name);
    if (!trouble && left.length) trouble = `The AI found no way to make ${left.join(", ")}.`;
    return { entries: best.entries, trouble: left.length ? trouble : null, model };
  }

  return async (req) => {
    if (!isJson(req)) return [415, { error: "expected application/json" }];
    try {
      const { inputs, output, connections, remove = [] } = await readBody(req);
      const content = parseTexts(readTexts(dataDir));
      const draft = readDraft(content, { inputs, output, connections });
      const planned = await plan(content, draft, remove);
      return [200, { inputs: draft.inputs, output: draft.output, ...planned }];
    } catch (err) {
      return [400, { error: err.message }];
    }
  };
}
