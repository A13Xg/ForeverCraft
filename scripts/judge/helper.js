// The review helper that asks a model itself (ADR 0015). It sends the list that the admin menu would export,
// to the one model that was picked, and returns it filled in. It saves nothing: the admin menu checks the
// list and shows it first, like an imported one.
import { BadAnswer } from "../../src/core/judge.js";
import { exportReview, fillReview, reviewQuestion } from "../../src/core/review.js";
import { parseTexts, readTexts } from "../content-files.js";
import { isJson, readBody } from "../request.js";

export const MAX_AT_ONCE = 50; // recipes in one request: more, and models get sloppy or are cut off
const MAX_TOKENS = 16_000; // includes thinking
const TIMEOUT_MS = 240_000; // free models can need minutes for a full list

// What to tell the admin. What the provider said stays in the terminal.
function explain(err) {
  if (err instanceof BadAnswer) return "the answer was not usable";
  if (err.name === "TimeoutError" || /timed? ?out/i.test(err.message)) return "it took too long";
  if (err.status === 401) return "the key was refused";
  if (err.status === 402 || /credit balance/i.test(err.message)) return "there is no credit left";
  if (err.status === 429) return "it is at its limit, or busy";
  if (err.status >= 500) return "it is overloaded or down";
  return "see the terminal of the server";
}

// `health` (createHealth) knows which models can be asked.
export function createHelper({ dataDir, health, log = console.log }) {
  const listModels = async () =>
    (await health.getUsable()).flatMap(({ name, models }) => models.map((m) => `${name}/${m}`));

  async function ask(id, list) {
    const provider = (await health.getUsable()).find(({ name, models }) =>
      models.some((m) => `${name}/${m}` === id),
    );
    const settings = {
      ...provider,
      models: [id.slice(provider.name.length + 1)],
      timeoutMs: TIMEOUT_MS,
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

  // GET /admin/helper lists the models. POST /admin/helper takes { model, ids }, and resolves to
  // { list, tokens }. Both return [status, body].
  return async (req) => {
    if (req.method === "GET") return [200, { models: await listModels(), most: MAX_AT_ONCE }];
    if (!isJson(req)) return [415, { error: "expected application/json" }];
    let model;
    let list;
    try {
      const body = await readBody(req);
      model = body.model;
      if (!(await listModels()).includes(model)) throw new Error("this model cannot be asked now");
      if (!Array.isArray(body.ids) || body.ids.length > MAX_AT_ONCE) {
        throw new Error(`expected up to ${MAX_AT_ONCE} recipe ids`);
      }
      list = exportReview(parseTexts(readTexts(dataDir)), { ids: body.ids });
      if (!list.count) throw new Error("none of these recipes wait for the helper");
    } catch (err) {
      return [400, { error: err.message }];
    }
    try {
      const answer = await ask(model, list);
      log(`The helper: ${model} looked at ${list.count} recipes.`);
      return [200, answer];
    } catch (err) {
      log(`The helper got no answer from ${model}: ${err.message}`);
      return [502, { error: explain(err) }];
    }
  };
}
