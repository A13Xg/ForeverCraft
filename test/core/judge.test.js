// QS-2 The AI judge's rules in code. No test calls a model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addBatch, applyReview, emptyReview } from "../../src/core/content.js";
import { answerSchema, findPrecedents, judgePair, readAnswer } from "../../src/core/judge.js";
import * as chat from "../../scripts/judge/chat.js";
import * as claude from "../../scripts/judge/claude.js";
import { PROVIDERS, chooseProvider, createAsk } from "../../scripts/judge/providers.js";

const read = (path) =>
  JSON.parse(readFileSync(new URL(`../../src/data/${path}/starter.json`, import.meta.url), "utf8"));
const real = { items: read("items"), recipes: read("recipes"), ...emptyReview() };

const item = (id, ...tags) => ({ id, name: id[0].toUpperCase() + id.slice(1), emoji: "🔥", tags });
const game = {
  ...emptyReview(),
  items: [
    item("earth", "element", "source"),
    item("fire", "element", "source"),
    item("lava", "material", "hot"),
  ],
  recipes: [{ id: "r-0001", inputs: ["earth", "fire"], output: "lava", reviewed: true }],
  none: ["earth+earth"],
};
const pair = ["lava", "earth"];
const answer = (result) => ({ reason: "Because.", result });
const volcano = { kind: "new", name: "Volcano", emoji: "🌋", tags: ["hot"] };

test("QS-2 a known pair never reaches the judge", async () => {
  const ask = () => assert.fail("asked");
  assert.equal((await judgePair(game, ["fire", "earth"], ask)).output, "lava");
  assert.equal((await judgePair(game, ["earth", "earth"], ask)).output, null);
  await assert.rejects(judgePair(game, ["earth", "nope"], ask), /Unknown item: nope/);
});

test("QS-2 a generated item is playable at once, kept when approved, and gone when denied", async () => {
  const { kind, output, batch } = await judgePair(game, pair, async () => answer(volcano));
  assert.deepEqual([kind, output], ["new", "volcano"]);
  const { content } = addBatch(game, batch);
  const recipe = content.recipes.at(-1);
  assert.deepEqual(recipe.inputs, ["earth", "lava"]);
  assert.deepEqual([recipe.origin, recipe.reviewed], ["generated", false]);
  assert.equal(content.items.at(-1).origin, "generated");
  assert.equal((await judgePair(content, pair, () => assert.fail("asked"))).output, "volcano");

  const approved = applyReview(content, { approve: [recipe.id] }).recipes.at(-1);
  assert.deepEqual([approved.origin, approved.reviewed], ["generated", true]);
  const denied = applyReview(content, { deny: [recipe.id] });
  assert.equal(
    denied.items.some((i) => i.id === "volcano"),
    false,
  );
});

test("QS-2 the judge can reuse an item or find nothing", () => {
  const reuse = readAnswer(game, pair, answer({ kind: "existing", id: "fire" }));
  assert.equal(addBatch(game, reuse.batch).content.items.length, 3);
  const twin = readAnswer(game, pair, answer({ ...volcano, name: "LAVA" }));
  assert.deepEqual([twin.kind, twin.output], ["existing", "lava"]);
  const nothing = readAnswer(game, pair, answer({ kind: "nothing" }));
  assert.equal(nothing.output, null);
  assert.deepEqual(addBatch(game, nothing.batch).content.none, ["earth+earth", "earth+lava"]);
});

test("QS-2 an answer that breaks a rule is refused", () => {
  const bad = [
    null,
    { result: volcano },
    answer(undefined),
    answer({ kind: "existing", id: "nope" }),
    answer({ ...volcano, name: "" }),
    answer({ ...volcano, name: "x".repeat(31) }),
    answer({ ...volcano, name: "<b>Volcano</b>" }),
    answer({ ...volcano, emoji: "🌋🔥" }),
    answer({ ...volcano, emoji: "V" }),
    answer({ ...volcano, tags: [] }),
    answer({ ...volcano, tags: ["source"] }),
    answer({ ...volcano, tags: ["made-up"] }),
  ];
  for (const a of bad) assert.throws(() => readAnswer(game, pair, a), Error, JSON.stringify(a));
});

test("QS-2 the judge sees a short list of close recipes", () => {
  for (const inputs of [
    ["fox", "brick"],
    ["fire", "water"],
    ["wolf", "wolf"],
  ]) {
    const found = findPrecedents(real, inputs);
    assert.ok(found.length > 5 && found.length <= 40, `${inputs}: ${found.length}`);
    assert.equal(new Set(found).size, found.length);
  }
  const forWolf = findPrecedents(real, ["fox", "sand"]).map((r) => r.inputs.join("+"));
  assert.ok(forWolf.some((key) => key.split("+").includes("fox")));
});

const requestFor = (inputs, env = {}) => {
  const provider = chooseProvider(env);
  return provider.api.buildRequest(real, inputs, provider);
};

test("QS-2 the request keeps its cached part the same for every pair", () => {
  const [one, two] = [
    ["fox", "brick"],
    ["sun", "wolf"],
  ].map((p) => requestFor(p));
  assert.deepEqual(one.system, two.system);
  assert.notDeepEqual(one.messages, two.messages);
  assert.deepEqual([one.model, one.output_config.effort], ["claude-opus-5-6", "low"]);
  assert.equal("fallbacks" in one, true);
  assert.equal("fallbacks" in requestFor(pair, { JUDGE_MODEL: "claude-haiku-5-5" }), false);

  const reply = { stop_reason: "end_turn", content: [{ type: "text", text: '{"a":1}' }] };
  assert.deepEqual(claude.parseResponse(reply), { a: 1 });
  assert.throws(() => claude.parseResponse({ ...reply, stop_reason: "refusal" }), /refusal/);
  assert.throws(() => claude.parseResponse({ stop_reason: "end_turn", content: [] }), /empty/);
});

test("QS-2 each provider gets its own model, key, and settings", () => {
  const models = { openai: "gpt-6.2-sol", gemini: "gemini-helium", openrouter: "openrouter/free" };
  for (const [name, model] of Object.entries(models)) {
    const request = requestFor(pair, { JUDGE_PROVIDER: name });
    assert.deepEqual([request.model, request.reasoning_effort], [model, "low"]);
    assert.equal(request.response_format.json_schema.strict, true);
    assert.equal(request[PROVIDERS[name].maxTokensField], 4000);
    assert.equal(request.provider?.require_parameters, name === "openrouter" ? true : undefined);
    const own = { JUDGE_PROVIDER: name, JUDGE_MODEL: "other", JUDGE_EFFORT: "high" };
    assert.deepEqual(
      [requestFor(pair, own).model, requestFor(pair, own).reasoning_effort],
      ["other", "high"],
    );
    // Another provider's key does not count.
    const noKey = chooseProvider({ JUDGE_PROVIDER: name, ANTHROPIC_API_KEY: "x" });
    assert.throws(() => createAsk(noKey), new RegExp(PROVIDERS[name].keyName));
  }
  assert.throws(() => chooseProvider({ JUDGE_PROVIDER: "toString" }), /Unknown JUDGE_PROVIDER/);
});

test("QS-2 the answer format only uses what every provider supports", () => {
  const schema = answerSchema(real.items);
  assert.equal(JSON.stringify(schema).includes('"source"'), false);
  const check = (node) => {
    if (node.anyOf) {
      assert.deepEqual(Object.keys(node), ["anyOf"]);
      return node.anyOf.forEach(check);
    }
    assert.ok(["object", "array", "string"].includes(node.type));
    const allowed = ["type", "properties", "required", "additionalProperties", "items", "enum"];
    for (const key of Object.keys(node)) assert.ok(allowed.includes(key), key);
    if (node.type === "array") check(node.items);
    if (node.type !== "object") return;
    assert.equal(node.additionalProperties, false);
    assert.deepEqual(node.required, Object.keys(node.properties));
    Object.values(node.properties).forEach(check);
  };
  assert.equal(schema.type, "object"); // OpenAI does not take anyOf at the top
  check(schema);
});

test("QS-2 a chat reply is an answer only when it is whole", () => {
  const reply = (choice) => ({
    choices: [{ finish_reason: "stop", message: { content: '{"a":1}' }, ...choice }],
  });
  assert.deepEqual(chat.parseResponse(reply()), { a: 1 });
  const bad = [
    [{ error: { message: "busy" } }, /busy/],
    [reply({ error: { message: "lost" } }), /lost/],
    [reply({ finish_reason: "length" }), /length/],
    [reply({ message: { refusal: "no", content: null } }), /refusal/],
    [reply({ message: { content: "" } }), /empty/],
    [reply({ message: { content: "Sure! It is" } }), /not JSON/],
    [{ choices: [] }, /no choices/],
  ];
  for (const [response, message] of bad) {
    assert.throws(() => chat.parseResponse(response), message);
  }
});

test("QS-2 a chat request sends the key, counts tokens once, and reports errors", async (t) => {
  const provider = chooseProvider({ JUDGE_PROVIDER: "openrouter", OPENROUTER_API_KEY: "test-key" });
  const body = {
    model: "some/model:free",
    choices: [
      { finish_reason: "stop", message: { content: JSON.stringify(answer({ kind: "nothing" })) } },
    ],
    usage: {
      prompt_tokens: 100,
      completion_tokens: 7,
      prompt_tokens_details: { cached_tokens: 60 },
    },
  };
  let reply = () => Response.json(body);
  const fetched = t.mock.method(globalThis, "fetch", async () => reply());
  const seen = [];
  const ask = createAsk(provider, { onUsage: (...args) => seen.push(args) });
  assert.equal((await judgePair(game, pair, (c) => ask(c, pair))).kind, "nothing");
  const [url, { headers }] = fetched.mock.calls[0].arguments;
  assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(headers.authorization, "Bearer test-key");
  assert.deepEqual(seen, [[{ input: 40, cached: 60, written: 0, output: 7 }, "some/model:free"]]);

  reply = () => Response.json([{ error: { message: "bad key" } }], { status: 400 });
  await assert.rejects(ask(game, pair), /400 from openrouter.ai: bad key/);
  reply = () => new Response("<html>", { status: 502 });
  await assert.rejects(ask(game, pair), /502 .* not JSON/);
});
