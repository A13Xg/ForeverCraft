// QS-2 Making a recipe by hand: reading the names, the ideas of the model, and what is saved.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyDecision,
  buildQuestion,
  buildRecipe,
  readBuild,
  readDraft,
} from "../../src/core/build.js";
import { applyReview, emptyReview } from "../../src/core/content.js";

const item = (id, tags = ["thing"]) => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  emoji: "✨",
  tags,
});
const recipe = (id, a, b, output, reviewed = true) => ({ id, inputs: [a, b], output, reviewed });
const game = {
  ...emptyReview(),
  items: [
    item("fire", ["source"]),
    item("water", ["source"]),
    item("plant"),
    item("honey"),
    item("sweet"),
    item("cake"),
  ],
  recipes: [
    recipe("r-1", "fire", "water", "plant"),
    recipe("r-2", "plant", "water", "honey"),
    recipe("r-3", "honey", "plant", "sweet", false),
    recipe("r-4", "fire", "sweet", "cake"),
  ],
  none: ["fire+plant"],
};
const cocoa = { id: "cocoa", name: "Cocoa", emoji: "🫘", tags: ["thing"], aliases: [] };
const make = (inputs, output) => ({ inputs, output });
const plan = {
  items: [cocoa],
  recipes: [make(["honey", "cocoa"], "sweet"), make(["plant", "fire"], "cocoa")],
  remove: ["r-3"],
};
const find = (content, output) => content.recipes.filter((r) => r.output === output);

test("QS-2 typed names become elements, or new ones once each", () => {
  const draft = readDraft(game, { inputs: ["cocoa", "HONEY"], output: "Cocoa Bar" });
  assert.deepEqual(
    draft.inputs.map(({ id, isNew }) => [id, isNew]),
    [
      ["cocoa", true],
      ["honey", false],
    ],
  );
  assert.deepEqual(
    draft.created.map(({ name }) => name),
    ["Cocoa", "Cocoa Bar"],
  );
  assert.equal(readDraft(game, { inputs: ["egg", "Egg"], output: "fire" }).created.length, 1);
  for (const bad of [
    { inputs: ["", "fire"], output: "cake" },
    { inputs: ["fire", "<b>"], output: "cake" },
    { inputs: ["fire", "water"], output: "Fire" },
    { inputs: ["fire"], output: "cake" },
  ]) {
    assert.throws(() => readDraft(game, bad));
  }
});

test("QS-2 an element that was picked is used by its id", () => {
  const draft = readDraft(game, { inputs: [{ id: "honey" }, "cocoa"], output: { id: "sweet" } });
  assert.deepEqual([draft.inputs[0].name, draft.output.name], ["Honey", "Sweet"]);
  assert.throws(
    () => readDraft(game, { inputs: [{ id: "moon" }, "fire"], output: "cake" }),
    /moon/,
  );
});

test("QS-2 a connection recipe takes two elements of the game, and the AI is not asked for one", () => {
  const draft = (cocoaPair, inputs = ["cocoa", "honey"], more = {}) =>
    readDraft(game, { inputs, output: "sweet", connections: { cocoa: cocoaPair, ...more } });
  const chosen = draft(["plant", "fire"]);
  assert.match(buildQuestion(game, chosen).question, /need `made_by`: none/);
  const { entries } = readBuild(game, chosen, null);
  assert.deepEqual(
    entries[0].ways.map((way) => way.inputs),
    [["plant", "fire"]],
  );
  assert.throws(() => draft(["plant", "moon"]), /in the game/);
  assert.throws(() => draft(["fire", "water"]), /makes Plant already/);
  assert.throws(() => draft(["fire", "sweet"]), /needed for/);
  assert.throws(() => draft("fire"), /in the game/);
  const both = [["plant", "fire"], ["cocoa", "milk"], { milk: ["fire", "plant"] }];
  assert.throws(() => draft(...both), /used twice/);
  assert.deepEqual(Object.keys(draft(["moon", "x"], ["fire", "honey"]).connections), []); // no longer needed
});

test("QS-2 odd names and new names that are alike do not break a plan", () => {
  const odd = readDraft(game, { inputs: ["Constructor", "fire"], output: "cake" });
  assert.match(buildQuestion(game, odd).question, /need `made_by`: Constructor/);
  assert.deepEqual(readBuild(game, odd, null).entries[0].ways, []);
  const two = readDraft(game, { inputs: ["Nougat", "fire"], output: "Bar" });
  const onlyBar = { elements: [{ name: "Bar", emoji: "🍫", made_by: [] }] };
  assert.deepEqual(
    readBuild(game, two, onlyBar).entries.map(({ item }) => item.emoji),
    [null, "🍫"],
  );
  const twins = readDraft(game, { inputs: ["Zorb", "Zorbs"], output: "cake" });
  const { entries } = readBuild(game, twins, null);
  assert.deepEqual(
    entries.map(({ alike }) => alike),
    [["Zorbs"], ["Zorb"]],
  );
});

test("QS-2 a plan is refused when its pair makes something else than the admin saw", () => {
  const recipes = [make(["fire", "water"], "cake")];
  assert.throws(() => buildRecipe(game, { recipes, replaces: null }), /makes Plant by now/);
  assert.throws(
    () => buildRecipe(game, { recipes: [make(["fire", "honey"], "cake")], replaces: "sweet" }),
    /makes nothing by now/,
  );
  const ok = buildRecipe(game, { recipes: [make(["water", "honey"], "cake")], replaces: null });
  assert.equal(find(ok, "cake").length, 2);
});

test("QS-2 only ways that are free and can be made are offered for a new ingredient", () => {
  const draft = readDraft(game, { inputs: ["cocoa", "honey"], output: "sweet" });
  const way = (first, second) => ({ first, second, why: "Because" });
  const made_by = [
    way("fire", "water"), // taken
    way("sweet", "plant"), // the result itself
    way("fire", "moon"), // no such element
    way("plant", "fire"),
    way("fire", "plant"), // the same again
  ];
  const answer = { elements: [{ name: "Cocoa", emoji: "x", tags: ["source", "thing"], made_by }] };
  const { entries, bad } = readBuild(game, draft, answer, ["r-3"]);
  assert.deepEqual(entries[0].ways, [{ inputs: ["plant", "fire"], why: "Because" }]);
  assert.deepEqual([entries[0].item.emoji, entries[0].item.tags], [null, ["thing"]]);
  assert.equal(bad.length, 4);
  for (const broken of [null, {}, { elements: [null] }, { elements: "x" }]) {
    assert.equal(readBuild(game, draft, broken).entries[0].ways.length, 0);
  }
});

test("QS-2 a plan replaces a recipe and connects the new ingredient, all at once", () => {
  const next = applyDecision(game, { build: plan });
  assert.deepEqual(
    find(next, "sweet").map(({ id, inputs, reviewed }) => [id, inputs, reviewed]),
    [["r-0005", ["cocoa", "honey"], true]],
  );
  assert.deepEqual(find(next, "cocoa")[0].inputs, ["fire", "plant"]);
  assert.deepEqual([next.none, next.removed.items], [[], []]);
  assert.deepEqual(
    next.removed.recipes.map(({ id }) => id),
    ["r-3"],
  );
  assert.ok(
    next.items.some(({ id }) => id === "cake"),
    "what needs the result stays",
  );
});

test("QS-2 a plan can take over a pair, and says what goes", () => {
  const taken = { recipes: [make(["plant", "water"], "cake")] };
  const { removed } = buildRecipe(game, taken);
  assert.deepEqual(
    removed.items.map(({ id }) => id),
    ["honey", "sweet"],
  );
  assert.deepEqual(
    removed.recipes.map(({ id }) => id),
    ["r-2", "r-3", "r-4"],
  );
});

test("QS-2 a plan that would not hold adds nothing", () => {
  const refuse = (change, why) =>
    assert.throws(() => buildRecipe(game, { ...plan, ...change }), why);
  const [main, way] = plan.recipes;
  refuse({ recipes: [main] }, /nothing makes Cocoa/);
  refuse({ recipes: [main, make(["sweet", "water"], "cocoa")] }, /nothing makes/);
  refuse({ recipes: [main, make(["fire", "water"], "cocoa")] }, /makes Plant already/);
  refuse({ recipes: [main, way, way] }, /used twice/);
  refuse({ recipes: [make(["fire", "sweet"], "cake"), way] }, /already/);
  refuse({ recipes: [] }, /no recipe/);
  refuse({ remove: ["r-9"] }, /unknown recipe/);
  refuse({ items: [{ ...cocoa, emoji: null }] }, /needs an icon/);
  refuse({ items: [{ ...cocoa, tags: ["source"] }] }, /starting element/);
  refuse({ items: [{ ...cocoa, name: "<b>" }] }, /usable name/);
});

test("QS-2 what the helper decided can be acknowledged, and nothing else", () => {
  const auto = applyReview(game, { auto: { approve: { "r-3": "Fits" } } });
  const next = applyReview(auto, { acknowledge: ["r-3"] });
  const seen = next.recipes.find(({ id }) => id === "r-3");
  assert.deepEqual([seen.reviewed, seen.why, seen.seen], ["auto", "Fits", true]);
  assert.throws(() => applyReview(game, { acknowledge: ["r-1"] }), /unknown recipe/);
  const denied = {
    ...game,
    denied: [{ id: "r-8", inputs: ["fire", "honey"], output: "cake", why: "No" }],
  };
  assert.equal(applyReview(denied, { acknowledge: ["r-8"] }).denied[0].seen, true);
});
