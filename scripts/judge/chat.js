// Asks a model through the Chat Completions API, which OpenAI, Gemini, and OpenRouter all offer
// (ADR 0011). The same single request and answer format as claude.js.
import { answerSchema } from "../../src/core/judge.js";
import { MAX_TOKENS, buildPrompt, parseAnswer } from "./prompt.js";

const TIMEOUT_MS = 120_000; // free models can be slow

// `maxTokensField` and `extra` hold what differs between providers.
export function buildRequest(content, inputs, { model, effort, maxTokensField, extra }) {
  const { system, question } = buildPrompt(content, inputs);
  return {
    model,
    [maxTokensField]: MAX_TOKENS,
    reasoning_effort: effort,
    messages: [
      { role: "system", content: system },
      { role: "user", content: question },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "judgement", strict: true, schema: answerSchema(content.items) },
    },
    ...extra,
  };
}

// OpenRouter can report an error inside a successful response, also on the choice itself.
export function parseResponse({ error, choices }) {
  const choice = choices?.[0];
  const failure = error ?? choice?.error;
  if (failure) throw new Error(`the model failed: ${failure.message ?? failure.code}`);
  if (choice?.message?.refusal) throw new Error("the model gave no usable answer (refusal)");
  if (choice?.finish_reason !== "stop") {
    throw new Error(`the model gave no usable answer (${choice?.finish_reason ?? "no choices"})`);
  }
  return parseAnswer(choice.message?.content);
}

export async function send(request, { apiKey, url }) {
  const reply = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await reply.text();
  let response;
  try {
    response = [JSON.parse(text)].flat()[0]; // Gemini wraps some errors in a list
  } catch {
    throw new Error(`${reply.status} from ${new URL(url).host}, and the reply is not JSON`);
  }
  if (!reply.ok) {
    throw new Error(
      `${reply.status} from ${new URL(url).host}: ${response?.error?.message ?? "no reason given"}`,
    );
  }
  const { usage = {} } = response;
  const { cached_tokens: cached = 0, cache_write_tokens: written = 0 } =
    usage.prompt_tokens_details ?? {};
  return {
    response,
    model: response.model ?? request.model, // openrouter/free says here which model it picked
    usage: {
      input: (usage.prompt_tokens ?? 0) - cached - written, // the total includes both
      cached,
      written,
      output: usage.completion_tokens ?? 0,
    },
  };
}
