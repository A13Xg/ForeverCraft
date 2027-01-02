// The review helper that asks a model itself (ADR 0015). It sends the list that the admin menu would export,
// to the one model that was picked, and returns it filled in. It saves nothing: the admin menu checks the
// list and shows it first, like an imported one.
import { BadAnswer } from "../../src/core/judge.js";
import { exportReview, fillReview, reviewQuestion } from "../../src/core/review.js";
import { parseTexts, readTexts } from "../content-files.js";
import { isJson, readBody } from "../request.js";

export const MAX_AT_ONCE = 50; // recipes in one request: more, and models get sloppy or are cut off
export const MAX_DEEP = 20; // with deep thinking, which takes longer for each
const EFFORTS = ["low", "medium", "high"];
const MAX_TOKENS = 32_000; // includes thinking
const TIMEOUT_MS = 240_000; // free models can need minutes for a full list

// What to tell the admin. What the provider said stays in the terminal.
function explain(err) {
  if (err instanceof BadAnswer) return "the answer was not usable";
  if (err.name === "TimeoutError" || /timed? ?out/i.test(err.message)) return "it took too long";
  if (err.status === 401) return "the key was refused";
  if (err.status === 402 || /credit balance/i.test(err.message)) return "there is no credit left";
  // Gemini gives a free key a limit of zero for its best models.
  if (err.status === 429 && /limit: 0\b/.test(err.message)) return "your plan does not include it";
  if (err.status === 429) return "it is at its limit, or busy";
  if (err.status >= 500) return "it is overloaded or down";
  return "see the terminal of the server";
}

// `health` (createHealth) knows which models can be asked, and `strong` is the same for the models that are
// only offered here.
export function createHelper({ dataDir, health, strong, log = console.log }) {
  const namesIn = async (source) =>
    ((await source?.getUsable()) ?? []).flatMap(({ name, models }) =>
      models.map((m) => `${name}/${m}`),
    );
  const listModels = async () => [
    ...new Set([...(await namesIn(health)), ...(await namesIn(strong))]),
  ];

  async function ask(id, list, effort) {
    const all = [...(await health.getUsable()), ...((await strong?.getUsable()) ?? [])];
    const provider = all.find(({ name, models }) => models.some((m) => `${name}/${m}` === id));
    const settings = {
      ...provider,
      models: [id.slice(provider.name.length + 1)],
      timeoutMs: TIMEOUT_MS,
      effort: effort ?? provider.effort,
    };
    const question = { ...reviewQuestion(list), maxTokens: MAX_TOKENS };
    const reply = await provider.api.send(
      provider.api.buildTextRequest(question, settings),
      settings,
    );
    const { input, cached, written, output } = reply.usage;
    const filled = fillReview(list, provider.api.parseResponse(reply.response));
    return { list: filled, tokens: { input: input + cached + written, output } };
  }

  // GET /admin/helper lists the models. POST /admin/helper takes { model, ids, effort }, and resolves to
  // { list, tokens }. Nothing tells it or the model whether the recipes were looked at before. Both return
  // [status, body].
  return async (req) => {
    if (req.method === "GET") {
      const [models, best] = [await listModels(), await namesIn(strong)];
      return [200, { models, strong: best, most: MAX_AT_ONCE, mostDeep: MAX_DEEP }];
    }
    if (!isJson(req)) return [415, { error: "expected application/json" }];
    let model;
    let list;
    let effort;
    try {
      const body = await readBody(req);
      ({ model, effort } = body);
      const most = effort === "high" ? MAX_DEEP : MAX_AT_ONCE;
      if (effort !== undefined && !EFFORTS.includes(effort)) {
        throw new Error(`effort must be ${EFFORTS.join(", ")}`);
      }
      if (!(await listModels()).includes(model)) throw new Error("this model cannot be asked now");
      if (!Array.isArray(body.ids) || body.ids.length > most) {
        throw new Error(`expected up to ${most} recipe ids`);
      }
      list = exportReview(parseTexts(readTexts(dataDir)), { ids: body.ids });
      if (!list.count) throw new Error("none of these recipes wait for the helper");
    } catch (err) {
      return [400, { error: err.message }];
    }
    try {
      const answer = await ask(model, list, effort);
      log(`The helper: ${model} looked at ${list.count} recipes.`);
      return [200, answer];
    } catch (err) {
      log(`The helper got no answer from ${model}: ${err.message}`);
      return [502, { error: explain(err) }];
    }
  };
}
