// Asks Claude what a pair makes (ADR 0011). One request, no tools, and a fixed answer format.
import { answerSchema } from "../../src/core/judge.js";
import { MAX_TOKENS, buildPrompt, parseAnswer } from "./prompt.js";

const TIMEOUT_MS = 30_000;

export function buildRequest(content, inputs, { model, effort }) {
  const { system, question } = buildPrompt(content, inputs);
  const request = {
    model,
    max_tokens: MAX_TOKENS,
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: question }],
    output_config: {
      effort,
      format: { type: "json_schema", schema: answerSchema(content.items) },
    },
  };
  // If the safety filter declines a pair, another model tries. Haiku does not take this setting.
  if (model.includes("haiku")) return request;
  return { ...request, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };
}

// Reads the answer out of a response. A refusal, a cut-off, or a broken format is an error, never "nothing".
export function parseResponse({ stop_reason: stop, content }) {
  if (stop !== "end_turn") throw new Error(`the model gave no usable answer (${stop})`);
  return parseAnswer(content.findLast((block) => block.type === "text")?.text);
}

// The SDK is loaded here, so everything else works without `npm install`.
export async function send(request, { apiKey }) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });
  const response = await client.beta.messages.create(request);
  const { usage } = response;
  return {
    response,
    model: response.model,
    usage: {
      input: usage.input_tokens,
      cached: usage.cache_read_input_tokens ?? 0,
      written: usage.cache_creation_input_tokens ?? 0,
      output: usage.output_tokens,
    },
  };
}
