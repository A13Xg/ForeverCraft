// QS-2 The AI judge's rules in code. No test calls a model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { addBatch, applyReview, emptyReview } from "../../src/core/content.js";
import {
  answerSchema,
  describePair,
  findPrecedents,
  judgePair,
  readAnswer,
  settle,
} from "../../src/core/judge.js";
import * as chat from "../../scripts/judge/chat.js";
import * as claude from "../../scripts/judge/claude.js";
import { createHealth } from "../../scripts/judge/health.js";
import {
  PROVIDERS,
  chooseProviders,
  chooseStrong,
  createAsk,
} from "../../scripts/judge/providers.js";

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
const START = ["earth", "steam"]; // a pair of the real game
const answer = (result) => ({ reason: "Because.", result });
const volcano = { kind: "new", name: "Volcano", emoji: "🌋", tags: ["hot"] };

// Replies in the Chat Completions format: with any text, or with a good answer.
const said = (content, model) =>
  Response.json({ choices: [{ finish_reason: "stop", message: { content } }], model });
const good = (model) => said(JSON.stringify(answer({ kind: "nothing" })), model);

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
  const twin = readAnswer(game, pair, answer({ ...volcano, name: "FIRE" }));
  assert.deepEqual([twin.kind, twin.output], ["existing", "fire"]);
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
    answer({ kind: "existing", id: "lava" }), // one of the two inputs
    answer({ ...volcano, name: "Lava" }),
    answer({ ...volcano, name: 5 }),
    answer({ ...volcano, name: "" }),
    answer({ ...volcano, name: "x".repeat(31) }),
    answer({ ...volcano, name: "<b>Volcano</b>" }),
    answer({ ...volcano, emoji: "🌋🔥" }),
    answer({ ...volcano, emoji: "V" }),
    answer({ ...volcano, emoji: ["🌋"] }),
    answer({ ...volcano, tags: [] }),
    answer({ ...volcano, tags: ["source"] }),
    answer({ ...volcano, tags: ["made-up"] }),
    answer({ ...volcano, tags: 5 }),
  ];
  for (const a of bad) assert.throws(() => readAnswer(game, pair, a), Error, JSON.stringify(a));
});

test("QS-2 an idea that the judge itself rates weak never wins", async () => {
  const idea = (name, fit, listed = "") => ({ name, listed, fit, link: "Because." });
  const withIdeas = (result, ...ideas) => ({ ...answer(result), ideas });
  const fire = { kind: "existing", id: "fire" };
  const weak = [
    withIdeas(volcano, idea("Volcanoes", "weak"), idea("Fire", "strong", "fire")),
    withIdeas(fire, idea("Flame", "weak", "fire"), idea("Volcano", "fair")),
    withIdeas(volcano, idea("Fire", "weak", "fire")), // not among the ideas, and none of them holds
  ];
  for (const a of weak) assert.throws(() => readAnswer(game, pair, a), /weak/);
  const fine = [
    withIdeas(volcano, idea("Volcano", "fair"), idea("Fire", "weak", "fire")),
    withIdeas(volcano, idea("Fire", "fair", "fire")),
    withIdeas({ kind: "nothing" }, idea("Volcano", "weak")),
  ];
  for (const a of fine) assert.doesNotThrow(() => readAnswer(game, pair, a));

  const seen = [];
  const replies = [weak[0], fine[2]];
  const ask = async (content, inputs, notes) => (seen.push(notes.at(-1)?.note), replies.shift());
  assert.equal((await judgePair(game, pair, ask)).kind, "nothing");
  assert.match(seen[1], /rated this idea weak/);
  const stubborn = judgePair(game, pair, async () => weak[0]);
  await assert.rejects(stubborn, /weak/, "nothing is saved when it insists");
});

test("QS-2 nothing in spite of a good idea is asked about once, and may stay nothing", async () => {
  const nothing = (...ideas) => ({
    ...answer({ kind: "nothing" }),
    ideas: ideas.map(([name, fit, listed = ""]) => ({ name, listed, fit, link: "Because." })),
  });
  const dropped = nothing(["Volcano", "fair"]);
  const changed = script(dropped, answer(volcano));
  const notes = [];
  const made = await judgePair(game, pair, changed.ask, { onNote: (note) => notes.push(note) });
  assert.equal(made.output, "volcano");
  assert.match(notes[0], /"Volcano" \(fair\)/);

  const stays = script(dropped, dropped, answer(volcano));
  assert.equal((await judgePair(game, pair, stays.ask)).kind, "nothing");
  assert.equal(stays.seen.length, 2);
  const last = script({}, {}, dropped); // no requests left to ask again
  assert.equal((await judgePair(game, pair, last.ask)).kind, "nothing");

  // An idea that cannot be the answer is no reason to ask: weak, "nothing", or one of the inputs.
  const fine = script(
    nothing(["Volcano", "weak"], ["Nothing", "strong"], ["Input", "fair", pair[0]]),
  );
  assert.equal((await judgePair(game, pair, fine.ask)).kind, "nothing");
  assert.equal(fine.seen.length, 1);
});

test("QS-2 a new item is tidied before it is added", () => {
  const messy = {
    ...volcano,
    name: "  snow  piñata ",
    emoji: "❄", // without its last part, as models often write it
    tags: ["hot", "made-up", "hot"],
    description: " Cold\n and  sweet. ",
    also_called: ["Snow Pinatas", "Ice Piñata", "ice pinata", "??"],
  };
  const [made] = readAnswer(game, pair, answer(messy)).batch.items;
  assert.deepEqual(made, {
    id: "snow-pinata",
    name: "Snow Pinata",
    emoji: "❄️",
    tags: ["hot"],
    aliases: ["Ice Pinata"],
    description: "Cold and sweet.",
  });
});

test("QS-2 a new item that the game already has under another spelling becomes a recipe for it", () => {
  const output = (name) =>
    readAnswer(real, START, answer({ ...volcano, name, tags: ["fun"] })).output;
  for (const { id, name } of real.items) {
    if (START.includes(id)) continue;
    for (const spelling of [name.toUpperCase(), `The ${name}`, name.replaceAll(" ", "-")]) {
      assert.equal(output(spelling), id, spelling);
    }
  }
  const plurals = { Zombies: "zombie", Volcanoes: "volcano", Wolves: "wolf", Snowmen: "snowman" };
  for (const [name, id] of Object.entries(plurals)) assert.equal(output(name), id);
  assert.deepEqual([output("Glasses"), output("Glass")], ["glasses", "glass"]);
});

// Gives the answers one by one, and keeps the notes that came with each request.
function script(...answers) {
  const seen = [];
  const ask = async (content, inputs, notes) => {
    seen.push(notes.map(({ note }) => note));
    return answers[seen.length - 1];
  };
  return { ask, seen };
}
const magma = { ...volcano, name: "Molten Rock", also_called: ["Lava"] };

test("QS-2 the judge looks again when a new item may be in the game already", async () => {
  const inputs = ["earth", "fire"];
  const open = { ...game, recipes: [], none: [] };
  const reuse = script(answer(magma), answer({ kind: "existing", id: "lava" }));
  const found = await judgePair(open, inputs, reuse.ask);
  assert.deepEqual([found.kind, found.output], ["existing", "lava"]);
  assert.deepEqual(found.batch.items, []);
  assert.equal(found.batch.recipes.length, 1);
  assert.deepEqual([reuse.seen.length, reuse.seen[0]], [2, []]);
  assert.match(reuse.seen[1][0], /- lava: Lava \(material, hot\)/);

  const insist = script(answer(magma), answer(magma));
  const kept = await judgePair(open, inputs, insist.ask);
  assert.deepEqual([kept.kind, kept.output], ["new", "molten-rock"]);
});

test("QS-2 the judge gets two more tries, for a broken answer or a glued name", async () => {
  const glued = answer({ ...volcano, name: "Earth Lava" });
  const notes = [];
  const third = script(glued, {}, answer(volcano));
  const found = await judgePair(game, pair, third.ask, { onNote: (note) => notes.push(note) });
  assert.equal(found.output, "volcano");
  assert.match(notes[0], /only joins the names/);
  assert.match(notes[1], /cannot be used: the answer has no reason/);

  const never = script({}, {}, {}, answer(volcano));
  await assert.rejects(judgePair(game, pair, never.ask), /no reason/);
  assert.equal(never.seen.length, 3);
  const late = script({}, {}, glued, answer(volcano));
  await assert.rejects(judgePair(game, pair, late.ask), /no settled answer/);

  let asked = 0;
  const lost = () => Promise.reject(new Error(`offline ${++asked}`));
  await assert.rejects(judgePair(game, pair, lost), /offline 1/); // no more tries for a lost connection
});

test("QS-2 an earlier answer and its note are in the next question", () => {
  const [first, second] = [[], [{ answer: answer(volcano), note: "Look again." }]].map((notes) =>
    describePair(game, pair, notes),
  );
  assert.ok(second.startsWith(first));
  assert.match(second.slice(first.length), /"Volcano"[^]*Look again\./);
});

test("QS-2 an answer is fitted to what changed while the judge was thinking", () => {
  const made = readAnswer(game, pair, answer(volcano));
  const later = addBatch(game, {
    ...made.batch,
    recipes: [{ inputs: ["fire", "lava"], output: "volcano" }],
  }).content;
  const reused = settle(later, pair, made);
  assert.deepEqual([reused.kind, reused.output, reused.batch.items], ["existing", "volcano", []]);
  addBatch(later, reused.batch);

  assert.equal(settle(addBatch(game, made.batch).content, pair, made).kind, "known");
  const fire = readAnswer(game, pair, answer({ kind: "existing", id: "fire" }));
  const without = { ...game, items: game.items.filter(({ id }) => id !== "fire") };
  assert.throws(() => settle({ ...without, recipes: [] }, pair, fire), /was removed/);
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

const CLAUDE = { JUDGE_FALLBACK: "anthropic/claude-opus-5-6" };
const requestFor = (inputs, env) => {
  const [provider] = chooseProviders(env);
  return provider.api.buildRequest(real, inputs, [], provider);
};

test("QS-2 the request keeps its cached part the same for every pair", () => {
  const [one, two] = [
    ["fox", "brick"],
    ["sun", "wolf"],
  ].map((p) => requestFor(p, CLAUDE));
  assert.deepEqual(one.system, two.system);
  assert.notDeepEqual(one.messages, two.messages);
  assert.deepEqual([one.model, one.output_config.effort], ["claude-opus-5-6", "low"]);

  const reply = { stop_reason: "end_turn", content: [{ type: "text", text: '{"a":1}' }] };
  assert.deepEqual(claude.parseResponse(reply), { a: 1 });
  assert.throws(() => claude.parseResponse({ ...reply, stop_reason: "refusal" }), /refusal/);
  assert.throws(() => claude.parseResponse({ stop_reason: "end_turn", content: [] }), /empty/);
});

test("QS-2 a name can have a slash, as in 9/11 Attack", () => {
  const { batch } = readAnswer(game, pair, answer({ ...volcano, name: "9/11 Attack" }));
  assert.deepEqual([batch.items[0].id, batch.items[0].name], ["9-11-attack", "9/11 Attack"]);
});

test("QS-2 the review helper has its own list of strong models", () => {
  const own = chooseStrong({ REVIEW_MODELS: "openai/big", JUDGE_FALLBACK: "openai/small" });
  assert.deepEqual(own[0].models, ["big"]);
  assert.ok(chooseStrong({}).length > 1);
  assert.throws(() => chooseStrong({ REVIEW_MODELS: "big" }), /REVIEW_MODELS needs/);
});

test("QS-2 each provider gets its own model, key, and settings", () => {
  for (const name of ["openai", "gemini", "openrouter"]) {
    const env = { JUDGE_FALLBACK: `${name}/maker/model` };
    const request = requestFor(pair, env);
    if (name === "openrouter") assert.deepEqual(request.models, ["maker/model"]);
    else assert.equal(request.model, "maker/model");
    assert.equal(request.reasoning_effort, "low");
    assert.equal(request.response_format.json_schema.strict, true);
    assert.equal(request[PROVIDERS[name].maxTokensField], 8000);
    assert.equal("provider" in request, false); // require_parameters would shut out Nemotron
    assert.equal(requestFor(pair, { ...env, JUDGE_EFFORT: "high" }).reasoning_effort, "high");
    // Another provider's key does not count.
    const noKey = chooseProviders({ ...env, ANTHROPIC_API_KEY: "x" });
    assert.throws(() => createAsk(noKey), new RegExp(PROVIDERS[name].keyName));
  }
});

test("QS-2 a model that cannot answer is followed by the next, but a bad answer is not", async (t) => {
  const settings = {
    JUDGE_FALLBACK: "openai/one,openai/two,openai/three",
    OPENAI_API_KEY: "k",
  };
  const failed = (status) => Response.json({ error: { message: "no" } }, { status });
  let replies;
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    asked.push(JSON.parse(body).model);
    return replies.shift()();
  });
  let asked;
  const ask = (...list) => {
    [replies, asked] = [list, []];
    return createAsk(chooseProviders(settings))(game, pair, []);
  };
  const lost = () => {
    throw new TypeError("fetch failed");
  };

  await ask(() => failed(429), lost, good);
  assert.deepEqual(asked, ["one", "two", "three"]);
  await assert.rejects(
    ask(
      () => failed(503),
      () => failed(404),
      () => failed(500),
    ),
    /500/,
  );
  await assert.rejects(
    ask(() => failed(401), good),
    /401/,
  );
  assert.deepEqual(asked, ["one"]);
  await assert.rejects(
    ask(() => said("Sure!"), good),
    /not JSON/,
  );
  assert.deepEqual(asked, ["one"]);
});

test("QS-2 OpenRouter is asked for the rest of its list only when a model is too slow", async (t) => {
  const asked = [];
  let replies;
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    asked.push(JSON.parse(body).models);
    return replies.shift()();
  });
  const slow = () => Promise.reject(new DOMException("too slow", "TimeoutError"));
  const full = () => Response.json({ error: { message: "full" } }, { status: 429 });
  const ask = createAsk(
    chooseProviders({
      OPENROUTER_API_KEY: "k",
      JUDGE_FALLBACK: "openrouter/a/1,openrouter/a/2,openrouter/a/3",
    }),
  );
  replies = [slow, full];
  await assert.rejects(ask(game, pair, []), /full/);
  assert.deepEqual(asked, [
    ["a/1", "a/2", "a/3"],
    ["a/2", "a/3"],
  ]);
});

test("QS-2 the order is one list that can mix providers", () => {
  const orderOf = (JUDGE_FALLBACK) =>
    chooseProviders({ JUDGE_FALLBACK }).map(({ name, models }) => [name, models]);
  const list =
    '["Google/g-4", "Anthropic/haiku", "OpenRouter/a/one:free", "OpenRouter/free", "gemini/g-3"]';
  assert.deepEqual(orderOf(list), [
    ["gemini", ["g-4"]],
    ["anthropic", ["haiku"]],
    ["openrouter", ["a/one:free", "openrouter/free"]], // neighbours share a request
    ["gemini", ["g-3"]],
  ]);
  assert.deepEqual(orderOf(" openai/a,openai/b , openai/a, "), [["openai", ["a", "b"]]]);
  for (const bad of ["nope/model", "gemini", "gemini/", "toString/x"]) {
    assert.throws(() => orderOf(bad), /needs provider\/model, not/, bad);
  }
  assert.throws(() => orderOf(","), /empty/);
  assert.throws(() => chooseProviders({ JUDGE_TIMEOUT: "soon" }), /JUDGE_TIMEOUT/);
  assert.throws(() => chooseProviders({ JUDGE_MODEL: "x" }), /now one list/); // the old settings
});

test("QS-2 the next provider is asked when one is full, slow, or refuses its key", async (t) => {
  const asked = [];
  const replies = {};
  t.mock.method(globalThis, "fetch", async (url, { body }) => {
    const { model, models } = JSON.parse(body);
    asked.push(models ?? model);
    return replies[new URL(url).host]();
  });
  const fail = (status) => () => Response.json({ error: { message: "no" } }, { status });
  const providers = chooseProviders({
    JUDGE_FALLBACK:
      "openrouter/a/1,openrouter/a/2,openrouter/a/3,openrouter/free,anthropic/c,gemini/g,openai/o,gemini/h",
    OPENROUTER_API_KEY: "k",
    GEMINI_API_KEY: "k",
    OPENAI_API_KEY: "k",
  });
  const steps = [];
  let ask;
  const run = async () => {
    asked.length = steps.length = 0;
    ask = createAsk(providers, { onFallback: (_, next) => steps.push(next) });
    return ask(game, pair, []);
  };
  const [router, google, openai] = [
    "openrouter.ai",
    "generativelanguage.googleapis.com",
    "api.openai.com",
  ];

  // Full everywhere on OpenRouter, which takes three models at a time. Anthropic has no key.
  Object.assign(replies, { [router]: fail(503), [google]: fail(401), [openai]: good });
  assert.equal((await run()).result.kind, "nothing");
  assert.deepEqual(asked, [["a/1", "a/2", "a/3"], ["openrouter/free"], "g", "o"]);
  assert.deepEqual(steps, ["openrouter/openrouter/free", "gemini/g", "openai/o"]);
  // A key that is refused later on is skipped from then on, and a full provider for a few minutes.
  asked.length = 0;
  await ask(game, pair, []);
  assert.deepEqual(asked, ["o"]);

  // An error inside a successful reply counts too. A wrong key skips the rest of that provider.
  const inside = () => Response.json({ error: { code: 503, message: "busy" } });
  Object.assign(replies, { [router]: fail(401), [google]: inside });
  await run();
  assert.deepEqual(asked, [["a/1", "a/2", "a/3"], "g", "o"]);

  replies[openai] = fail(500);
  await assert.rejects(run(), /busy/);
});

test("QS-2 keys and models are checked at startup, and bad ones are skipped", async (t) => {
  const providers = chooseProviders({
    JUDGE_FALLBACK:
      "openai/o,gemini/g,anthropic/gone,anthropic/haiku,openrouter/a/old:free,openrouter/a/new:free",
    OPENAI_API_KEY: "k-openai",
    GEMINI_API_KEY: "k-gemini",
    ANTHROPIC_API_KEY: "k-anthropic",
    OPENROUTER_API_KEY: "k-openrouter",
  });
  const reply = (status, body = {}) => Response.json(body, { status });
  const haiku = "https://api.anthropic.com/v1/models/haiku";
  const answers = {
    "https://api.openai.com/v1/models/o": () => reply(401),
    "https://generativelanguage.googleapis.com/v1beta/openai/models/g": () =>
      reply(400, { error: { message: "Please pass a valid API key" } }),
    "https://api.anthropic.com/v1/models/gone": () => reply(404),
    [haiku]: () => reply(200),
    "https://openrouter.ai/api/v1/key": () => reply(200),
    "https://openrouter.ai/api/v1/models": () => reply(200, { data: [{ id: "a/new:free" }] }),
  };
  const fetched = t.mock.method(globalThis, "fetch", async (url) => answers[url]());
  const health = createHealth(providers);
  const checked = health.check();
  assert.equal(health.getStatus().state, "checking");
  await checked;
  const usable = (await health.getUsable()).map(({ name, models }) => [name, models]);
  assert.deepEqual(usable, [
    ["anthropic", ["haiku"]],
    ["openrouter", ["a/new:free"]],
  ]);
  const status = health.getStatus();
  assert.deepEqual([status.judge, status.state], [true, "fallback"]);
  assert.equal(status.model, "anthropic/haiku");
  assert.equal(JSON.stringify(status).includes("k-"), false); // the game shows it, so no keys
  assert.match(health.describe(), /Skipped gemini: GEMINI_API_KEY is not valid/);
  const sent = fetched.mock.calls.map((call) => call.arguments).find(([url]) => url === haiku);
  assert.equal(sent[1].headers["x-api-key"], "k-anthropic");

  // Trouble with the check itself proves nothing about a key.
  for (const url of Object.keys(answers)) answers[url] = () => Promise.reject(new Error("offline"));
  const unsure = createHealth(providers);
  await unsure.check();
  assert.deepEqual([unsure.getStatus().state, (await unsure.getUsable()).length], ["ready", 4]);
});

test("QS-2 the status follows the answers: first choice, fallback, or down", async (t) => {
  const providers = chooseProviders({
    JUDGE_FALLBACK: "openai/one,gemini/two",
    OPENAI_API_KEY: "k",
    GEMINI_API_KEY: "k",
  });
  const full = () => Response.json({}, { status: 503 });
  let replies;
  t.mock.method(globalThis, "fetch", async () => replies.shift()());
  const health = createHealth(providers);
  const ask = createAsk(providers, { health });
  const after = async (...list) => {
    replies = list;
    await ask(game, pair, []).catch(() => {});
    const { state, model } = health.getStatus();
    return [state, model];
  };
  assert.deepEqual(await after(good), ["ready", "openai/one"]);
  assert.deepEqual(await after(full, good), ["fallback", "gemini/two"]);
  assert.equal((await after(full, full))[0], "down");
  assert.deepEqual(await after(good), ["ready", "openai/one"]);
});

test("QS-2 the status names the model that OpenRouter picked", async (t) => {
  const served = async (list, model) => {
    t.mock.method(globalThis, "fetch", async () => good(model));
    const JUDGE_FALLBACK = list.map((m) => `openrouter/${m}`).join();
    const providers = chooseProviders({ JUDGE_FALLBACK, OPENROUTER_API_KEY: "k" });
    const health = createHealth(providers);
    await createAsk(providers, { health })(game, pair, []);
    return health.getStatus().model;
  };
  const free = ["a/one:free", "free"];
  assert.equal(await served(free, "a/one:free"), "openrouter/a/one:free");
  assert.equal(await served(free, "b/random:free"), "openrouter/openrouter/free");
  assert.equal(await served(["a/x", "a/x-mini"], "a/x-mini-0101"), "openrouter/a/x-mini");
});

test("QS-2 the example file holds the default order, and others that end with free models", () => {
  const example = readFileSync(new URL("../../.env.example", import.meta.url), "utf8");
  const settings = parseEnv(example);
  assert.equal(example.match(/^JUDGE_FALLBACK=/gm).length, 1); // one is in use
  assert.deepEqual(chooseProviders(settings), chooseProviders({ ...settings, JUDGE_FALLBACK: "" }));
  const orders = example
    .match(/^#?JUDGE_FALLBACK=.+$/gm)
    .map((line) => parseEnv(line.replace("#", "")));
  assert.ok(orders.length > 5);
  for (const order of orders) {
    const chosen = chooseProviders(order);
    const models = chosen.flatMap((p) => p.models.map((m) => `${p.name}/${m}`));
    assert.equal(new Set(models).size, order.JUDGE_FALLBACK.split(",").length, "no doubles");
    assert.equal(models.at(-1), "openrouter/openrouter/free");
    assert.match(chosen.at(-1).models[0], /:free$/); // free and paid are never in one request
  }
});

test("QS-2 when every model is at its limit, nobody is asked for six hours", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 0 });
  const providers = chooseProviders({
    JUDGE_FALLBACK: "openai/one,gemini/two",
    OPENAI_API_KEY: "k",
    GEMINI_API_KEY: "k",
  });
  const no = (status, text) => () => Response.json({ error: { message: text } }, { status });
  const quota = no(429, "You exceeded your current quota (insufficient_quota)");
  const perDay = () =>
    Response.json(
      { error: { message: "Please retry in 30s", details: [{ quotaId: "RequestsPerDay" }] } },
      { status: 429 },
    );
  let replies;
  const fetched = t.mock.method(globalThis, "fetch", async () => replies.shift()());
  const health = createHealth(providers);
  const ask = createAsk(providers, { health });
  const run = (...list) => {
    replies = list;
    return ask(game, pair, []);
  };

  // Full for a moment, or too many in a minute: both are asked again next time.
  const busy = [no(429, "a/one is temporarily rate-limited upstream"), no(429, "5 per minute")];
  await assert.rejects(run(...busy), (err) => !err.isLimit);
  assert.equal(health.getStatus().state, "down");

  // One at its limit is skipped, and the other goes on.
  await run(quota, good);
  await run(good);
  assert.equal(fetched.mock.callCount(), 5);
  assert.deepEqual(
    [health.getStatus().state, health.getStatus().model],
    ["fallback", "gemini/two"],
  );

  await assert.rejects(run(perDay), (err) => err.isLimit);
  const { judge, state, model, retryAt, skipped } = health.getStatus();
  assert.deepEqual([judge, state, model, retryAt], [false, "limit", null, 6 * 3600_000]);
  assert.deepEqual(skipped[1], { what: "gemini/two", problem: "limit reached", retryAt });
  await assert.rejects(run(), (err) => err.isLimit);
  assert.equal(fetched.mock.callCount(), 6, "nothing is sent");

  t.mock.timers.tick(6 * 3600_000);
  assert.equal(health.getStatus().judge, true);
  await run(good);
  assert.equal(health.getStatus().state, "ready");
});

test("QS-2 a slow or overloaded model is skipped for five minutes, unless only such models are left", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 0 });
  const asked = [];
  let replies;
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    asked.push(JSON.parse(body).model);
    return replies.shift()();
  });
  const providers = chooseProviders({
    JUDGE_FALLBACK: "openai/one,gemini/two",
    OPENAI_API_KEY: "k",
    GEMINI_API_KEY: "k",
  });
  const health = createHealth(providers);
  const ask = createAsk(providers, { health });
  const run = async (...list) => {
    [replies, asked.length] = [list, 0];
    await ask(game, pair, []).catch(() => {});
    return [...asked];
  };
  const slow = () => {
    throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  };
  const overloaded = () => Response.json({ error: { message: "high demand" } }, { status: 503 });
  const refusal = () => Response.json({ choices: [{ finish_reason: "content_filter" }] });

  assert.deepEqual(await run(slow, good), ["one", "two"]);
  assert.deepEqual(await run(good), ["two"]);
  const { state, skipped } = health.getStatus();
  assert.equal(state, "fallback");
  assert.deepEqual(skipped, [
    { what: "openai/one", problem: "slow or overloaded", retryAt: 5 * 60_000 },
  ]);
  assert.deepEqual(await run(overloaded), ["two"]);
  assert.equal(health.getStatus().judge, true, "busy is not the same as at the limit");
  assert.deepEqual(await run(overloaded, good), ["one", "two"]); // only busy ones are left
  t.mock.timers.tick(5 * 60_000);
  assert.deepEqual(await run(refusal, good), ["one", "two"]); // says nothing about other pairs
  assert.deepEqual(await run(good), ["one"]);
});

test("QS-2 without credits, paid models are skipped and free ones still answer", async (t) => {
  const asked = [];
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    const { models } = JSON.parse(body);
    asked.push(models);
    return models[0].endsWith(":free")
      ? good("a/3:free")
      : Response.json({ error: { message: "no credits" } }, { status: 402 });
  });
  const providers = chooseProviders({
    JUDGE_FALLBACK: ["a/1", "a/2", "a/3:free", "free"].map((m) => `openrouter/${m}`).join(),
    OPENROUTER_API_KEY: "k",
  });
  await createAsk(providers)(game, pair, []);
  assert.deepEqual(asked, [
    ["a/1", "a/2"],
    ["a/3:free", "openrouter/free"],
  ]);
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

// A streamed reply, cut into small pieces to show that lines may break anywhere.
function streamed(chunks) {
  const text = [": PROCESSING", ...chunks.map((c) => `data: ${JSON.stringify(c)}`), "data: [DONE]"];
  const bytes = new TextEncoder().encode(`${text.join("\r\n\r\n")}\r\n\r\n`);
  const body = new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
      controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

test("QS-2 a streamed reply is put together, and each stage is reported", async (t) => {
  const delta = (content) => ({ model: "one", choices: [{ delta: { content } }] });
  const text = JSON.stringify({ ...answer({ kind: "nothing" }), reason: "Größe 🗿" });
  const usage = { prompt_tokens: 10, completion_tokens: 4 };
  const whole = [
    { model: "one", choices: [{ delta: { role: "assistant", content: "" } }] },
    delta(text.slice(0, 9)),
    delta(text.slice(9)),
    { model: "one", choices: [{ delta: {}, finish_reason: "stop" }] },
    { model: "one", choices: [], usage },
  ];
  const broken = [delta("{"), { error: { code: 502, message: "lost it" }, choices: [] }];
  const replies = [broken, whole, whole.slice(0, 2)];
  const fetched = t.mock.method(globalThis, "fetch", async () => streamed(replies.shift()));
  const providers = chooseProviders({
    JUDGE_FALLBACK: "openai/one,gemini/two",
    OPENAI_API_KEY: "k",
    GEMINI_API_KEY: "k",
  });
  const stages = [];
  const used = [];
  const ask = createAsk(providers, { onUsage: (u) => used.push(u) });
  const reply = await ask(game, pair, [], undefined, ({ stage, model }) =>
    stages.push(`${stage} ${model}`),
  );
  assert.equal(reply.reason, "Größe 🗿");
  assert.deepEqual(stages, [
    "sent openai/one",
    "thinking openai/one",
    "answering openai/one",
    "sent gemini/two",
    "thinking gemini/two",
    "answering gemini/two",
  ]);
  assert.deepEqual(used.at(-1), { input: 10, cached: 0, written: 0, output: 4 });
  assert.equal(JSON.parse(fetched.mock.calls[0].arguments[1].body).stream, true);
  // One that stops halfway is not an answer.
  await assert.rejects(createAsk(providers.slice(0, 1))(game, pair, []), /no usable answer/);
});

test("QS-2 a chat request sends the key, counts tokens once, and reports errors", async (t) => {
  const providers = chooseProviders({ OPENROUTER_API_KEY: "test-key" });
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
  const ask = createAsk(providers, { onUsage: (...args) => seen.push(args) });
  assert.equal((await judgePair(game, pair, ask)).kind, "nothing");
  const [url, { headers }] = fetched.mock.calls[0].arguments;
  assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(headers.authorization, "Bearer test-key");
  assert.deepEqual(seen, [[{ input: 40, cached: 60, written: 0, output: 7 }, "some/model:free"]]);

  reply = () => Response.json([{ error: { message: "bad key" } }], { status: 400 });
  await assert.rejects(ask(game, pair, []), /400 from openrouter.ai: bad key/);
  reply = () => new Response("<html>", { status: 502 });
  await assert.rejects(ask(game, pair, []), /502 .* not JSON/);
});
