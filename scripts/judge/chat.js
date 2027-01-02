// Asks a model through the Chat Completions API, which OpenAI, Gemini, and OpenRouter all offer
// (ADR 0011). The same single request and answer format as claude.js.
import { answerSchema } from "../../src/core/judge.js";
import { buildPrompt, parseAnswer } from "./prompt.js";

const MAX_TOKENS = 8000; // includes thinking. Free models think long, and a cut-off is no answer

// Providers disagree on the name of the token limit, so `maxTokensField` holds it.
// `maxModels` means that it takes a list of models and moves on by itself.
export function buildTextRequest(
  { system, question, schema, maxTokens = MAX_TOKENS },
  { models, effort, maxTokensField, maxModels },
) {
  return {
    ...(maxModels ? { models } : { model: models[0] }),
    [maxTokensField]: maxTokens,
    reasoning_effort: effort,
    messages: [
      { role: "system", content: system },
      { role: "user", content: question },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "judgement", strict: true, schema },
    },
  };
}

export const buildRequest = (content, inputs, notes, settings) =>
  buildTextRequest(
    { ...buildPrompt(content, inputs, notes), schema: answerSchema(content.items) },
    settings,
  );

// OpenRouter can report an error inside a successful response, also on the choice itself.
export function parseResponse({ error, choices }) {
  const choice = choices?.[0];
  const failure = error ?? choice?.error;
  if (failure) {
    const status = Number(failure.code) || 502;
    const details = JSON.stringify(failure);
    throw Object.assign(new Error(`the model failed: ${failure.message ?? status}`), {
      status,
      details,
    });
  }
  if (choice?.message?.refusal) throw new Error("the model gave no usable answer (refusal)");
  if (choice?.finish_reason !== "stop") {
    throw new Error(`the model gave no usable answer (${choice?.finish_reason ?? "no choices"})`);
  }
  return parseAnswer(choice.message?.content);
}

// Puts a streamed reply together in the form of a whole one. An error can also come halfway.
async function readStream(body, onStage) {
  const whole = { choices: [] };
  const message = { content: "" };
  let rest = "";
  const read = (line) => {
    const data = line.startsWith("data:") ? line.slice(5).trim() : "";
    if (!data || data === "[DONE]") return;
    const { model, usage, error, choices } = JSON.parse(data);
    if (model) whole.model = model;
    if (usage) whole.usage = usage;
    if (error) whole.error = error;
    const choice = choices?.[0];
    if (!choice) return;
    whole.choices[0] ??= { message };
    if (choice.finish_reason) whole.choices[0].finish_reason = choice.finish_reason;
    if (choice.error) whole.choices[0].error = choice.error;
    const { content, refusal } = choice.delta ?? {};
    if (refusal) message.refusal = (message.refusal ?? "") + refusal;
    if (!content) return;
    if (!message.content) onStage("answering");
    message.content += content;
  };
  for await (const part of body.pipeThrough(new TextDecoderStream())) {
    const lines = (rest + part).split("\n");
    rest = lines.pop();
    lines.forEach(read);
  }
  read(rest);
  return whole;
}

// Streams the answer, so `onStage` hears when the model starts "thinking" and when it starts "answering".
export async function send(request, { apiKey, url, timeoutMs }, onStage = () => {}) {
  const reply = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ ...request, stream: true, stream_options: { include_usage: true } }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const isStream = reply.ok && reply.headers.get("content-type")?.includes("text/event-stream");
  if (isStream) onStage("thinking");
  const text = isStream ? "" : await reply.text(); // an error comes whole
  const fail = (reason) =>
    Object.assign(new Error(`${reply.status} from ${new URL(url).host}: ${reason}`), {
      status: reply.status,
      details: text,
    });
  let response;
  try {
    // Gemini wraps some errors in a list.
    response = isStream ? await readStream(reply.body, onStage) : [JSON.parse(text)].flat()[0];
  } catch (err) {
    if (isStream) throw err;
    throw fail("the reply is not JSON");
  }
  if (!reply.ok) throw fail(response?.error?.message ?? "no reason given");
  const { usage = {} } = response;
  const { cached_tokens: cached = 0, cache_write_tokens: written = 0 } =
    usage.prompt_tokens_details ?? {};
  return {
    response,
    model: response.model ?? request.model ?? request.models[0], // the one that answered, which can be a fallback
    usage: {
      input: (usage.prompt_tokens ?? 0) - cached - written, // the total includes both
      cached,
      written,
      output: usage.completion_tokens ?? 0,
    },
  };
}
