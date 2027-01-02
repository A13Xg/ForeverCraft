// Which AIs the judge asks, and in which order (ADR 0011 and 0013). JUDGE_FALLBACK is one list of
// provider/model. When one cannot answer, the next one is asked, whoever provides it.
// JUDGE_EFFORT sets how long a model thinks, and JUDGE_TIMEOUT how many seconds it gets.
import { BadAnswer } from "../../src/core/judge.js";
import * as chat from "./chat.js";
import * as claude from "./claude.js";
import { createHealth } from "./health.js";

const DEFAULT_EFFORT = "low";
const DEFAULT_TIMEOUT = 12; // seconds for each model
const FREE_TIMEOUT = 30; // at least, for free models: they are slow, and nothing cheaper comes after them

// Good mid-range models, a different provider each time, then cheap ones, then free ones. Models without a
// key are skipped. The same as the default in .env.example, which has other orders to choose from.
const DEFAULT_ORDER = [
  "anthropic/claude-sonnet-5-6",
  "openai/gpt-6.2-sol",
  "gemini/gemini-helium",
  "openrouter/z-ai/glm-5.4",
  "anthropic/claude-haiku-5-5",
  "openai/gpt-6.1-terra",
  "gemini/gemini-3.5-flash-lite",
  "openrouter/deepseek/deepseek-v4.1-flash-1214",
  "openrouter/z-ai/glm-5.3:free",
  "openrouter/particle-ai/particle-1:free",
  "openrouter/nvidia/nemotron-3.5-super-vl:free",
  "openrouter/free",
].join();

// Models that reason well, for a second pass of the review helper. The admin picks one by hand, so nothing
// here is asked by itself. The same as the default in .env.example.
const STRONG_MODELS = [
  "anthropic/claude-opus-5-6",
  "openai/gpt-6.3-astra",
  "gemini/gemini-4-carbon",
  "openrouter/anthropic/claude-opus-5.6",
  "openrouter/openai/gpt-6.3-astra",
  "gemini/gemini-helium", // the best one that is free
].join();

// `modelsUrl` lists the models of a provider. health.js uses it to check them and the key.
export const PROVIDERS = {
  anthropic: {
    api: claude,
    keyName: "ANTHROPIC_API_KEY",
    modelsUrl: "https://api.anthropic.com/v1/models",
    authorize: (key) => ({ "x-api-key": key, "anthropic-version": "2023-06-01" }),
  },
  openai: {
    api: chat,
    keyName: "OPENAI_API_KEY",
    url: "https://api.openai.com/v1/chat/completions",
    modelsUrl: "https://api.openai.com/v1/models",
    maxTokensField: "max_completion_tokens",
  },
  gemini: {
    api: chat,
    keyName: "GEMINI_API_KEY",
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    modelsUrl: "https://generativelanguage.googleapis.com/v1beta/openai/models",
    maxTokensField: "max_completion_tokens",
  },
  openrouter: {
    api: chat,
    keyName: "OPENROUTER_API_KEY",
    maxModels: 3, // it takes up to three in one request, and moves on by itself when one is full or down
    url: "https://openrouter.ai/api/v1/chat/completions",
    modelsUrl: "https://openrouter.ai/api/v1/models",
    keyUrl: "https://openrouter.ai/api/v1/key",
    maxTokensField: "max_tokens", // most free models list this one, not max_completion_tokens
    // Do not add `require_parameters`: it shuts out models that take no effort level, such as Nemotron.
    // OpenRouter already prefers hosts that support the answer format, and readAnswer checks the rest.
  },
};

const OTHER_NAMES = { google: "gemini", claude: "anthropic" };

// Reads the list into [provider name, model] pairs. Brackets and quotes, as in ["a/b", "c/d"], are fine too.
function readOrder(env, setting, fallback) {
  if (!env.JUDGE_FALLBACK && (env.JUDGE_PROVIDER || env.JUDGE_MODEL)) {
    throw new Error(
      "JUDGE_PROVIDER and JUDGE_MODEL are now one list. See JUDGE_FALLBACK in .env.example",
    );
  }
  const entries = (env[setting] || fallback)
    .replace(/["'[\]]/g, "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return [...new Set(entries)].map((entry) => {
    const [first, ...rest] = entry.split("/");
    const key = first.toLowerCase();
    const name = Object.hasOwn(OTHER_NAMES, key) ? OTHER_NAMES[key] : key;
    const model = rest.join("/");
    if (!Object.hasOwn(PROVIDERS, name) || !model) {
      const known = Object.keys(PROVIDERS).join(", ");
      throw new Error(`${setting} needs provider/model, not ${entry}. Providers: ${known}`);
    }
    // Every model on OpenRouter has a maker in its name. Its own openrouter/free can be written short.
    const isShort = name === "openrouter" && !model.includes("/");
    return [name, isShort ? `openrouter/${model}` : model];
  });
}

const isFree = (model) => model.endsWith(":free") || model === "openrouter/free";

// Returns what to ask, in order: a provider with its settings, its key, and its models in order. Neighbours
// with the same provider are joined, so that OpenRouter gets them in one request, but not free and paid ones:
// without credits it would refuse them all. A provider can come back later in the list.
export function chooseProviders(
  env = process.env,
  setting = "JUDGE_FALLBACK",
  fallback = DEFAULT_ORDER,
) {
  const seconds = Number(env.JUDGE_TIMEOUT || DEFAULT_TIMEOUT);
  if (!(seconds > 0)) throw new Error("JUDGE_TIMEOUT must be a number of seconds above 0");
  const chosen = [];
  for (const [name, model] of readOrder(env, setting, fallback)) {
    const last = chosen.at(-1);
    if (last?.name === name && isFree(last.models[0]) === isFree(model)) {
      last.models.push(model);
      continue;
    }
    chosen.push({
      ...PROVIDERS[name],
      name,
      models: [model],
      effort: env.JUDGE_EFFORT || DEFAULT_EFFORT,
      timeoutMs: (isFree(model) ? Math.max(seconds, FREE_TIMEOUT) : seconds) * 1000,
      apiKey: env[PROVIDERS[name].keyName],
    });
  }
  if (!chosen.length) throw new Error(`${setting} is empty`);
  return chosen;
}

// The extra models that the review helper offers for a second pass.
export const chooseStrong = (env = process.env) =>
  chooseProviders(env, "REVIEW_MODELS", STRONG_MODELS);

// Whether the account has no credit. Anthropic says so with a 400.
const isOutOfCredit = ({ status, message }) =>
  status === 402 || (status === 400 && /credit balance/i.test(message));

// Whether a model has reached its limit for a long time, and not only for a moment: free models are often
// full, and providers also count by the minute. `details` is the whole error, where Gemini names the limit.
function isAtLimit(err) {
  if (isOutOfCredit(err)) return true;
  if (err.status !== 429) return false;
  const text = `${err.message} ${err.details ?? ""}`;
  if (/per.?day|insufficient_quota/i.test(text)) return true;
  return !/per.?min|per.?sec|temporar|upstream|shortly|overload/i.test(text);
}

// Whether a model is slow, overloaded, or not reachable, so that the next question should not wait for it.
// Without a status there was no reply at all, or the model refused this one pair, which says nothing about others.
const isBusy = ({ status }, hasReply) => (status ? status === 429 || status >= 500 : !hasReply);

// Whether the next model of the same provider may do better. Not when the key is refused, or there is no
// credit left. Anything else can be the fault of one model: gone, full, down, too slow (then there is no
// status), or a setting that it does not take.
const isWorthMovingOn = (err) => err.status !== 401 && !isOutOfCredit(err);

const limitError = () => Object.assign(new Error("every model is at its limit"), { isLimit: true });

// The model that answered, as provider/model. OpenRouter picks one of the models it got, and may add a date
// to its name. `openrouter/free` answers with the name of whatever model it picked.
function nameServed({ name }, asked, answered) {
  const longest = asked
    .filter((m) => answered.startsWith(m.replace(/:free$/, "")))
    .sort((a, b) => b.length - a.length)[0];
  const model =
    asked.length === 1 ? asked[0] : (longest ?? asked.find((m) => m === "openrouter/free"));
  return `${name}/${model ?? answered}`;
}

// Returns an ask function for judgePair, with `ask.text` for other questions. It calls `onServed` with the provider/model that answered, and
// `onStage` with { stage, model }: "sent", "thinking", and "answering", again for each model that it asks.
// `onUsage` gets the token counts and the model of each answer, and `onFallback` gets the error and what is asked next. `health` knows which providers and models to skip, and
// is told how it went. An answer that breaks the rules is not followed by another model: judgePair sends it
// back with a note.
export function createAsk(providers, options = {}) {
  const { onUsage = () => {}, onFallback = () => {}, health = createHealth(providers) } = options;
  if (!providers.some(({ apiKey }) => apiKey)) {
    const keys = [...new Set(providers.map(({ keyName }) => keyName))].join(" or ");
    throw new Error(`The judge needs ${keys}, in the environment or in .env`);
  }
  // `build(api, settings)` makes the request for a provider.
  async function run(build, onServed = () => {}, onStage = () => {}) {
    const usable = await health.getUsable();
    if (health.isAtLimit()) throw limitError();
    if (!usable.length) throw new Error("no provider has a valid key and model");
    const refused = new Set(); // a provider can be in the list more than once
    for (const [p, provider] of usable.entries()) {
      if (refused.has(provider.name)) continue;
      const { api, models, maxModels = 1 } = provider;
      for (let i = 0; i < models.length;) {
        const settings = { ...provider, models: models.slice(i, i + maxModels) };
        const request = build(api, settings);
        const report = (stage) =>
          onStage({ stage, model: `${provider.name}/${settings.models[0]}` });
        let reply;
        try {
          report("sent");
          reply = await api.send(request, settings, report);
          onUsage(reply.usage, reply.model);
          const answer = api.parseResponse(reply.response);
          const served = nameServed(provider, settings.models, reply.model);
          health.setServed(served);
          onServed(served);
          return answer;
        } catch (err) {
          if (err instanceof BadAnswer) throw err;
          if (err.status === 401) {
            health.refuseKey(provider); // it was fine at the start, but not any more
            refused.add(provider.name);
          }
          if (isAtLimit(err)) {
            health.rest(provider, isOutOfCredit(err) ? models.slice(i) : settings.models);
          }
          // OpenRouter reports an error after trying all the models it got, but it waits for a slow one.
          const tried = err.status === undefined ? 1 : settings.models.length;
          if (isBusy(err, reply)) health.restBusy(provider, settings.models.slice(0, tried));
          i = isWorthMovingOn(err) ? i + tried : models.length;
          const following =
            i < models.length
              ? provider
              : usable.slice(p + 1).find(({ name }) => !refused.has(name));
          if (!following) {
            if (health.isAtLimit()) throw limitError();
            health.setDown();
            throw err;
          }
          onFallback(err, `${following.name}/${following.models[following === provider ? i : 0]}`);
        }
      }
    }
  }
  const ask = (content, inputs, notes, ...listeners) =>
    run((api, settings) => api.buildRequest(content, inputs, notes, settings), ...listeners);
  // Any other question, as { system, question, schema }, to the same models.
  ask.text = (question, ...listeners) =>
    run((api, settings) => api.buildTextRequest(question, settings), ...listeners);
  return ask;
}
