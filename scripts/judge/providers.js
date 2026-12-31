// Which AI the judge asks (ADR 0011). JUDGE_PROVIDER picks one of these, JUDGE_MODEL replaces its model,
// and JUDGE_EFFORT sets how long it thinks. Each provider has its own key.
import * as chat from "./chat.js";
import * as claude from "./claude.js";

const DEFAULT_PROVIDER = "anthropic";
const DEFAULT_EFFORT = "low";

export const PROVIDERS = {
  anthropic: { api: claude, keyName: "ANTHROPIC_API_KEY", model: "claude-opus-5-6" },
  openai: {
    api: chat,
    keyName: "OPENAI_API_KEY",
    model: "gpt-6.2-sol",
    url: "https://api.openai.com/v1/chat/completions",
    maxTokensField: "max_completion_tokens",
  },
  gemini: {
    api: chat,
    keyName: "GEMINI_API_KEY",
    model: "gemini-helium",
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    maxTokensField: "max_completion_tokens",
  },
  openrouter: {
    api: chat,
    keyName: "OPENROUTER_API_KEY",
    model: "openrouter/free", // picks a free model for each request
    url: "https://openrouter.ai/api/v1/chat/completions",
    maxTokensField: "max_tokens", // the free models list this one, not max_completion_tokens
    // Without this, a model that ignores the answer format could get the request.
    extra: { provider: { require_parameters: true } },
  },
};

export function chooseProvider(env = process.env) {
  const name = env.JUDGE_PROVIDER || DEFAULT_PROVIDER;
  if (!Object.hasOwn(PROVIDERS, name)) {
    throw new Error(`Unknown JUDGE_PROVIDER: ${name}. Use ${Object.keys(PROVIDERS).join(", ")}.`);
  }
  const provider = PROVIDERS[name];
  return {
    ...provider,
    name,
    model: env.JUDGE_MODEL || provider.model,
    effort: env.JUDGE_EFFORT || DEFAULT_EFFORT,
    apiKey: env[provider.keyName],
  };
}

// Returns an ask function for judgePair. `onUsage` gets the token counts and the model of each request.
export function createAsk(provider, { onUsage = () => {} } = {}) {
  const { api, apiKey, keyName, name } = provider;
  if (!apiKey) throw new Error(`${name} needs ${keyName}, in the environment or in .env`);
  return async (content, inputs) => {
    const { response, usage, model } = await api.send(
      api.buildRequest(content, inputs, provider),
      provider,
    );
    onUsage(usage, model);
    return api.parseResponse(response);
  };
}
