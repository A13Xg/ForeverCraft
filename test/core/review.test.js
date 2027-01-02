// QS-2 The review helper: what it exports, what it accepts back, and what it leaves to a person.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addBatch, applyReview, emptyReview } from "../../src/core/content.js";
import {
  exportReview,
  fillReview,
  parseReview,
  planReview,
  recipeLimit,
  reviewQuestion,
} from "../../src/core/review.js";

const item = (id, tags = ["thing"]) => ({ id, name: id.toUpperCase(), emoji: "✨", tags });
const recipe = (id, a, b, output, reviewed = false) => ({ id, inputs: [a, b], output, reviewed });
const game = {
  ...emptyReview(),
  items: [item("a", ["source"]), item("b"), item("c"), item("d")],
  recipes: [
    recipe("r-1", "a", "a", "b", true),
    recipe("r-2", "a", "b", "c"),
    recipe("r-3", "b", "b", "c"),
    recipe("r-4", "a", "c", "d"),
    recipe("r-5", "b", "c", "b"),
  ],
};
// Fills in an export: { id: [decision, reason] }.
const fill = (content, answers) => {
  const list = structuredClone(exportReview(content));
  for (const entry of list.recipes) [entry.decision, entry.reason] = answers[entry.id] ?? [null];
  return list;
};

test("QS-2 the export holds what waits, and leaves out pairs that are for a person", () => {
  const list = exportReview(game);
  assert.equal(list.count, 4);
  assert.deepEqual(list.recipes[0], {
    id: "r-2",
    pair: "A + B",
    makes: "C",
    decision: null,
    reason: null,
  });
  const clashes = [{ id: "r-6", inputs: ["a", "b"], output: "d" }];
  const held = { ...game, clashes, suggestions: { "b+b": "Kite" } };
  assert.deepEqual(
    exportReview(held).recipes.map(({ id }) => id),
    ["r-4", "r-5"],
  );
  assert.equal(exportReview(game, { most: 2 }).count, 2);
  assert.equal(exportReview(game, { ids: ["r-4", "r-1", "nope"] }).count, 1);
});

test("QS-2 the decisions of a model that is asked directly are put into the list", () => {
  const list = exportReview(game);
  const { question, schema } = reviewQuestion(list);
  assert.match(question, /^r-2: A \+ B = C$/m);
  assert.deepEqual(schema.properties.recipes.items.required, ["id", "reason", "decision"]);
  const say = (id, decision) => ({ id, decision, reason: "Because" });
  const answer = { recipes: [say("r-2", "approve"), say("r-3", "deny"), say("r-3", "approve")] };
  const { auto, problems } = planReview(game, fillReview(list, answer));
  assert.deepEqual(auto.approve, { "r-2": "Because" });
  assert.deepEqual(auto.deny, {});
  assert.equal(problems.length, 3, "given twice, or left out");
  for (const broken of [null, {}, { recipes: [null] }]) {
    assert.deepEqual(fillReview(list, broken), list);
  }
});

test("QS-2 what the helper was unsure about can be asked again, with exactly the same question", () => {
  const unsure = (content, id) =>
    applyReview(content, { auto: { leave: { [id]: "Far-fetched" } } });
  const idsOf = (content, options) => exportReview(content, options).recipes.map(({ id }) => id);
  let now = unsure(unsure(game, "r-2"), "r-5");
  assert.deepEqual(
    [idsOf(now), idsOf(now, { again: true })],
    [
      ["r-3", "r-4"],
      ["r-2", "r-5"],
    ],
  );
  const ids = ["r-2", "r-5"];
  assert.deepEqual(exportReview(now, { ids }), exportReview(game, { ids }));
  assert.deepEqual(exportReview(now, { again: true }), exportReview(game, { ids }));

  // What was asked again goes to the back, so that the next part is not the same one.
  now = unsure(now, "r-2");
  assert.equal(now.recipes.find((r) => r.id === "r-2").looks, 2);
  assert.deepEqual(idsOf(now, { again: true }), ["r-5", "r-2"]);
  const { auto } = planReview(now, fill(now, {}));
  assert.deepEqual(auto.approve, {});
  const done = applyReview(now, { auto: { approve: { "r-2": "A joke" } } });
  const settled = done.recipes.find((r) => r.id === "r-2");
  assert.deepEqual([settled.reviewed, settled.why, settled.looks], ["auto", "A joke", undefined]);
});

test("QS-2 a review can change an icon, to one real emoji only", () => {
  const next = applyReview(game, { icons: { c: "🧑‍🚀" } });
  assert.equal(next.items.find(({ id }) => id === "c").emoji, "🧑‍🚀");
  assert.deepEqual(next.recipes, game.recipes);
  assert.deepEqual(next.removed, { items: [], recipes: [] });
  for (const bad of ["", "x", "🔥🔥", "<b>", null]) {
    assert.throws(() => applyReview(game, { icons: { c: bad } }), /not one emoji/);
  }
  assert.throws(() => applyReview(game, { icons: { nope: "🔥" } }), /unknown item/);
});

test("QS-2 a filled-in list is read with text around it, and refused when it is cut off", () => {
  const text = JSON.stringify(exportReview(game));
  assert.equal(parseReview(`Sure!\n\`\`\`json\n${text}\n\`\`\``).count, 4);
  assert.throws(() => parseReview(text.slice(0, -40)), /cut off/);
  assert.throws(() => parseReview("{}"), /not a list/);
});

test("QS-2 the helper's decisions are marked as its own, and a person can confirm or reverse them", () => {
  const answers = {
    "r-2": ["approve", "Well-known phrase"],
    "r-3": ["deny", "Against physics"],
    "r-4": ["unsure", "Far-fetched"],
    "r-5": ["deny", "No link"],
  };
  const { auto, problems } = planReview(game, fill(game, answers));
  assert.deepEqual(problems, []);
  const next = applyReview(game, { auto });
  const find = (content, id) => content.recipes.find((r) => r.id === id);
  assert.deepEqual(
    [find(next, "r-2").reviewed, find(next, "r-2").why],
    ["auto", "Well-known phrase"],
  );
  assert.deepEqual([find(next, "r-4").reviewed, find(next, "r-4").why], [false, "Far-fetched"]);
  assert.deepEqual(
    next.denied.map(({ id, why }) => [id, why]),
    [
      ["r-3", "Against physics"],
      ["r-5", "No link"],
    ],
  );
  assert.equal(next.removed.items.length, 0);
  assert.equal(exportReview(next).count, 0, "nothing is asked twice");

  const settled = applyReview(next, { approve: ["r-2"], restore: ["r-3"] });
  for (const id of ["r-2", "r-3"]) {
    assert.deepEqual([find(settled, id).reviewed, find(settled, id).why], [true, undefined]);
  }
  assert.deepEqual(
    settled.denied.map(({ id }) => id),
    ["r-5"],
  );
  assert.throws(() => applyReview(next, { auto }), /r-3|reviewed already/);

  // The idea can come back, and then the old record goes.
  const again = addBatch(next, { recipes: [{ inputs: ["b", "b"], output: "c" }] }).content;
  assert.deepEqual(
    again.denied.map(({ id }) => id),
    ["r-5"],
  );
  assert.equal(again.recipes.at(-1).id, "r-0006", "ids of denied recipes are not used again");
});

test("QS-2 a denial without a reason, or one that removes an element, is left to a person", () => {
  const answers = { "r-2": ["deny", "Bad"], "r-3": ["deny", "Bad"], "r-5": ["deny", " "] };
  const { auto } = planReview(game, fill(game, answers));
  assert.deepEqual(auto.deny, { "r-2": "Bad" }); // c can still be made with r-3
  assert.deepEqual(Object.keys(auto.leave), ["r-3", "r-5"]);
  assert.match(auto.leave["r-3"], /Denying removes C/);
});

test("QS-2 wrong, double, changed, and missing entries change nothing", () => {
  const list = fill(game, { "r-2": ["approve"], "r-3": ["maybe"], "r-5": ["approve"] });
  list.recipes[0].makes = "D";
  list.recipes.push({ ...list.recipes.at(-1) }, { id: "r-99", decision: "approve" }, null);
  const { auto, problems } = planReview(game, list);
  assert.deepEqual(auto, { approve: {}, deny: {}, leave: {} });
  const has = (pattern) =>
    assert.ok(
      problems.some((p) => pattern.test(p)),
      String(pattern),
    );
  has(/the game has A \+ B = C/);
  has(/no known decision/);
  has(/more than once/);
  has(/r-99: not waiting/);
  has(/not filled in/);

  const short = fill(game, {});
  short.recipes.pop();
  assert.ok(planReview(game, short).problems.includes("1 of 4 entries are missing"));
});

test("QS-2 the soft limit is 100 by depth, and the rest is left to a person", () => {
  assert.deepEqual([0, 1, 2, 3, 10].map(recipeLimit), [Infinity, 100, 50, 34, 10]);
  // 101 extra sources, each of which makes the same thing at depth 1.
  const sources = Array.from({ length: 101 }, (_, i) => item(`s${i}`, ["source"]));
  const crowded = {
    ...emptyReview(),
    items: [...sources, item("z")],
    recipes: sources.map(({ id }, i) => recipe(`r-${i + 1}`, id, id, "z")),
  };
  const all = Object.fromEntries(crowded.recipes.map(({ id }) => [id, ["approve", "Fine"]]));
  const { auto } = planReview(crowded, fill(crowded, all));
  assert.equal(Object.keys(auto.approve).length, 100);
  assert.deepEqual(Object.values(auto.leave), ["Z has 100 recipes, the limit at its depth"]);
});
