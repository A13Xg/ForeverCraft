// Asks Claude what a pair makes (ADR 0011). One request, no tools, and a fixed answer format.
import { answerSchema } from "../../src/core/judge.js";
import { buildPrompt, parseAnswer } from "./prompt.js";

const MAX_TOKENS = 4000; // includes thinking, and caps what one answer can cost

export function buildTextRequest(
  { system, question, schema, maxTokens = MAX_TOKENS },
  { models: [model], effort },
) {
  return {
    model,
    max_tokens: maxTokens,
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: question }],
    output_config: {
      effort,
      format: { type: "json_schema", schema },
    },
  };
}

export const buildRequest = (content, inputs, notes, settings) =>
  buildTextRequest(
    { ...buildPrompt(content, inputs, notes), schema: answerSchema(content.items) },
    settings,
  );

// Reads the answer out of a response. A refusal, a cut-off, or a broken format is an error, never "nothing".
export function parseResponse({ stop_reason: stop, content }) {
  if (stop !== "end_turn") throw new Error(`the model gave no usable answer (${stop})`);
  return parseAnswer(content.findLast((block) => block.type === "text")?.text);
}

// Streams the answer, so `onStage` hears when the model starts "thinking" and when it starts "answering".
// The SDK is loaded here, so everything else works without `npm install`.
export async function send(request, { apiKey, timeoutMs }, onStage = () => {}) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey, timeout: timeoutMs, maxRetries: 0 });
  const signal = AbortSignal.timeout(timeoutMs); // the client's own limit ends when the stream starts
  const stream = client.messages.stream(request, { signal });
  stream.once("connect", () => onStage("thinking"));
  stream.once("text", () => onStage("answering"));
  const response = await stream.finalMessage().catch((err) => {
    throw signal.aborted ? signal.reason : err;
  });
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
