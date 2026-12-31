// QS-2 Core unit tests: items, recipes, pair keys, inventory, and crafting.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadItems } from "../../src/core/items.js";
import { loadRecipes } from "../../src/core/recipes.js";
import { pairKey, resolveAuthored } from "../../src/core/resolver.js";
import { addItem, removeItem } from "../../src/core/inventory.js";
import { combine, craft } from "../../src/core/combine.js";
import { computeDepths, countFree, rulesFor } from "../../src/core/modes.js";
import {
  addBatch,
  applyReview,
  groupClashes,
  listSuggestions,
  loadContent,
} from "../../src/core/content.js";
import { describeItems, listItems } from "../../src/core/listing.js";
import { findGaps } from "../../src/core/sweep.js";
import { readFileSync } from "node:fs";

const load = (p) =>
  JSON.parse(readFileSync(new URL(`../../src/data/${p}`, import.meta.url), "utf8"));
const { items, book } = loadContent(load("items/starter.json"), load("recipes/starter.json"));
const startItems = load("start.json").items;
const startDock = Object.fromEntries(startItems.map((id) => [id, 1]));
const depths = computeDepths(items, book);
const normal = rulesFor("normal", depths);
const hardcore = rulesFor("hardcore", depths);

const item = (id, extra = {}) => ({ id, name: id, emoji: "x", tags: [], ...extra });

test("QS-2 loads the starter items and recipes", () => {
  assert.ok(items.size >= 17);
  assert.ok(book.size >= 15);
});

test("QS-2 recipe ids and item names are unique", () => {
  const isUnique = (list) => assert.equal(new Set(list).size, list.length);
  isUnique(load("recipes/starter.json").map((r) => r.id));
  isUnique([...items.values()].map((i) => i.name));
});

test("QS-2 copies on the workspace hold a limited count, but never an unlimited one", () => {
  const dock = { ...startDock, mud: 2 };
  const board = [{ item: "mud" }, { item: "earth" }];
  assert.equal(countFree(dock, board, "mud", hardcore), 1);
  assert.equal(countFree(dock, [...board, ...board, ...board], "mud", hardcore), 0);
  assert.equal(countFree(dock, board, "brick", hardcore), 0);
  assert.equal(countFree(dock, board, "earth", hardcore), Infinity);
  assert.equal(countFree(dock, board, "mud", normal), Infinity);
});

test("QS-2 pairKey is order-independent", () => {
  assert.equal(pairKey(["water", "earth"]), pairKey(["earth", "water"]));
});

test("QS-2 combine is order-independent", () => {
  assert.deepEqual(combine(book, ["air", "earth"]), { output: "dust" });
  assert.deepEqual(combine(book, ["earth", "air"]), { output: "dust" });
});

test("QS-2 unknown pairs return null or unknown, without throwing", () => {
  assert.equal(combine(book, ["fire", "fire"]), null);
  assert.deepEqual(resolveAuthored(book, ["fire", "fire"]), { status: "unknown" });
});

test("QS-2 loadItems rejects duplicate ids and missing fields", () => {
  assert.throws(() => loadItems([item("a"), item("a")]), /duplicate item id/);
  assert.throws(() => loadItems([{ id: "a", emoji: "x", tags: [] }]), /missing a name/);
  assert.throws(() => loadItems([item("Bad Id")]), /invalid item id/);
});

test("QS-2 loadRecipes rejects references to missing items and duplicate pairs", () => {
  assert.throws(
    () => loadRecipes([{ id: "r", inputs: ["air", "no-such-item"], output: "dust" }], items),
    /unknown item: no-such-item/,
  );
  assert.throws(
    () =>
      loadRecipes(
        [
          { id: "r1", inputs: ["air", "earth"], output: "dust" },
          { id: "r2", inputs: ["air", "earth"], output: "mud" },
        ],
        items,
      ),
    /duplicate recipe/,
  );
  assert.throws(
    () => loadRecipes([{ id: "r", inputs: ["fire", "air"], output: "dust" }], items),
    /must be sorted/,
  );
});

test("QS-2 addItem and removeItem never mutate their input", () => {
  const dock = { earth: 1 };
  const added = addItem(dock, "earth", 2);
  const removed = removeItem(dock, "earth", 1);
  assert.deepEqual(dock, { earth: 1 });
  assert.equal(added.earth, 3);
  assert.equal(removed.earth, 0);
});

test("QS-2 removeItem throws when the dock is short", () => {
  assert.throws(() => removeItem({ earth: 0 }, "earth", 1), /insufficient earth/);
});

test("QS-2 the starting items are exactly the sources", () => {
  const sources = [...items.values()].filter((i) => i.tags.includes("source")).map((i) => i.id);
  assert.deepEqual([...startItems].sort(), sources.sort());
});

test("QS-2 depth is one more than the deeper input, and every item is reachable", () => {
  assert.equal(depths.size, items.size);
  assert.equal(depths.get("earth"), 0);
  assert.equal(depths.get("lava"), 1);
  assert.equal(depths.get("rain"), 1, "the later cloud + water route does not change depth");
  assert.equal(depths.get("brick"), 2);
  assert.equal(depths.get("house"), 3);
});

test("QS-2 computeDepths rejects items that cannot be made from sources", () => {
  const some = loadItems([item("a", { tags: ["source"] }), item("b"), item("c")]);
  assert.throws(() => computeDepths(some, new Map()), /b cannot be made/);
  const loop = loadRecipes(
    [
      { id: "r1", inputs: ["a", "c"], output: "b" },
      { id: "r2", inputs: ["a", "b"], output: "c" },
    ],
    some,
  );
  assert.throws(() => computeDepths(some, loop), /cannot be made/);
});

test("QS-2 normal mode never uses anything up", () => {
  const first = craft(book, startDock, ["air", "earth"], normal);
  assert.equal(first.isNew, true);
  assert.deepEqual(first.dock, { ...startDock, dust: 1 });
  const second = craft(book, first.dock, ["earth", "air"], normal);
  assert.equal(second.isNew, false);
  assert.deepEqual(second.dock, first.dock);
  assert.equal(craft(book, { brick: 0 }, ["brick", "brick"], normal).ok, true);
});

test("QS-2 hardcore yields 10 copies at depth 1 and one fewer per depth, never below 1", () => {
  assert.equal(craft(book, startDock, ["earth", "water"], hardcore).dock.mud, 10);
  assert.equal(craft(book, { ...startDock, mud: 10 }, ["fire", "mud"], hardcore).dock.brick, 9);
  const deep = rulesFor(
    "hardcore",
    new Map([
      ["x", 10],
      ["y", 25],
    ]),
  );
  assert.equal(deep.yieldOf("x"), 1);
  assert.equal(deep.yieldOf("y"), 1);
});

test("QS-2 hardcore uses up counted inputs but never the sources", () => {
  const dock = { ...startDock, mud: 10 };
  const result = craft(book, dock, ["fire", "mud"], hardcore);
  assert.deepEqual(result.dock, { ...startDock, mud: 9, brick: 9 });
  assert.equal(dock.mud, 10, "input dock is unchanged");
});

test("QS-2 a hardcore craft with too few counts fails and names what is short", () => {
  assert.deepEqual(craft(book, { ...startDock, mud: 0 }, ["fire", "mud"], hardcore), {
    ok: false,
    reason: "insufficient",
    short: "mud",
  });
  assert.equal(craft(book, { brick: 1 }, ["brick", "brick"], hardcore).reason, "insufficient");
  assert.equal(craft(book, { brick: 2 }, ["brick", "brick"], hardcore).dock.brick, 0);
});

test("QS-2 a craft with no recipe fails with no-recipe", () => {
  assert.deepEqual(craft(book, startDock, ["fire", "fire"], normal), {
    ok: false,
    reason: "no-recipe",
  });
});

const small = [item("a", { tags: ["source"] }), item("b"), item("c"), item("d")];
const chain = [
  { id: "r1", inputs: ["a", "a"], output: "b", reviewed: false },
  { id: "r2", inputs: ["a", "b"], output: "c", reviewed: false },
  { id: "r3", inputs: ["a", "c"], output: "b", reviewed: false },
  { id: "r4", inputs: ["a", "d"], output: "c", reviewed: false },
  { id: "r5", inputs: ["b", "b"], output: "d", reviewed: false },
];

test("QS-2 depth skips a first recipe that leads back to the item", () => {
  const looped = [chain[2], chain[0], chain[1]];
  const content = loadContent(small.slice(0, 3), looped);
  assert.deepEqual(Object.fromEntries(computeDepths(content.items, content.book)), {
    a: 0,
    b: 1,
    c: 2,
  });
});

const reviewed = (decisions) => applyReview({ items: small, recipes: chain }, decisions);
const ids = (records) => records.map((r) => r.id);

test("QS-2 denying removes a recipe, and every item and recipe that needed it", () => {
  const one = reviewed({ deny: ["r5"] });
  assert.deepEqual(ids(one.items), ["a", "b", "c"]);
  assert.deepEqual(ids(one.recipes), ["r1", "r2", "r3"], "r4 used d, which is gone");
  assert.deepEqual(ids(one.removed.items), ["d"]);
  assert.deepEqual(ids(one.removed.recipes), ["r4", "r5"]);
  const all = reviewed({ deny: ["r1"] });
  assert.deepEqual(ids(all.items), ["a"], "b, c, and d only make each other");
  assert.deepEqual(all.recipes, []);
});

test("QS-2 approving marks a recipe reviewed without changing the input", () => {
  const { recipes, removed } = reviewed({ approve: ["r1"] });
  assert.equal(recipes[0].reviewed, true);
  assert.equal(chain[0].reviewed, false);
  assert.deepEqual(removed, { items: [], recipes: [] });
  assert.throws(() => reviewed({ deny: ["nope"] }), /unknown recipe/);
});

// a + a makes b now, and c is another idea for the same pair.
const clashing = {
  items: small.slice(0, 3),
  recipes: [
    { id: "r1", inputs: ["a", "a"], output: "b", reviewed: false },
    { id: "r2", inputs: ["a", "b"], output: "c", reviewed: true },
  ],
  clashes: [{ id: "r3", inputs: ["a", "a"], output: "c" }],
  none: ["b+b"],
};
const pairs = (records) => records.map((r) => `${r.inputs.join("+")}=${r.output}`);

test("QS-2 settling a clash keeps one result for the pair", () => {
  const stay = applyReview(clashing, { picks: { "a+a": "b" } });
  assert.deepEqual(pairs(stay.recipes), ["a+a=b", "a+b=c"]);
  assert.equal(stay.recipes[0].reviewed, true);
  assert.deepEqual(stay.clashes, []);

  const swap = applyReview(clashing, { picks: { "a+a": "c" } });
  assert.deepEqual(pairs(swap.recipes), ["a+a=c"]);
  assert.deepEqual(ids(swap.removed.items), ["b"], "nothing else makes b");
  assert.deepEqual(swap.none, [], "a pair with a removed item gets a fresh look");

  const neither = applyReview(clashing, { picks: { "a+a": null } });
  assert.deepEqual(ids(neither.items), ["a"]);
  assert.throws(() => applyReview(clashing, { picks: { "a+a": "a" } }), /not a choice/);
  assert.throws(() => applyReview(clashing, { picks: { "a+b": "c" } }), /no clash/);
});

test("QS-2 denying a recipe lets a clashing idea take the pair, still to be reviewed", () => {
  const { recipes, clashes } = applyReview(clashing, { deny: ["r1"] });
  assert.deepEqual(pairs(recipes), ["a+a=c"]);
  assert.equal(recipes[0].reviewed, false);
  assert.deepEqual(clashes, []);
});

test("QS-2 a batch adds free pairs, and turns taken pairs into clashes", () => {
  const { content, report } = addBatch(clashing, {
    items: [{ id: "e", name: "E", emoji: "x" }],
    recipes: [
      { inputs: ["b", "a"], output: "e" },
      { inputs: ["c", "b"], output: "e" },
      { inputs: ["a", "a"], output: "c" },
      { inputs: ["b", "b"], output: "c" },
    ],
    none: [["c", "c"]],
  });
  assert.deepEqual(pairs(report.added), ["b+c=e", "b+b=c"]);
  assert.deepEqual(pairs(report.clashes), ["a+b=e"]);
  assert.deepEqual(pairs(report.skipped), ["a+a=c"]);
  assert.deepEqual(content.none, ["c+c"], "b + b has a recipe now");
  assert.equal(new Set(ids([...content.recipes, ...content.clashes])).size, 6);
  assert.equal(content.recipes.at(-1).reviewed, false);
});

test("QS-2 a batch that is not valid throws", () => {
  const add = (batch) => () => addBatch(clashing, batch);
  assert.throws(add({ recipes: [{ inputs: ["a", "zz"], output: "b" }] }), /unknown item: zz/);
  const e = { id: "e", name: "E", emoji: "x" };
  assert.throws(add({ items: [e] }), /no free pair makes: e/);
  assert.throws(
    add({ items: [e], recipes: [{ inputs: ["a", "b"], output: "e" }] }),
    /no free pair makes: e/,
    "a clash alone cannot make a new item",
  );
});

test("QS-2 a denied idea can be suggested again", () => {
  const denied = applyReview(clashing, { deny: ["r2"], picks: { "a+a": "b" } });
  assert.deepEqual(ids(denied.items), ["a", "b"]);
  const { report } = addBatch(denied, {
    items: [item("c")],
    recipes: [{ inputs: ["a", "b"], output: "c" }],
  });
  assert.deepEqual(pairs(report.added), ["a+b=c"]);
});

test("QS-2 the real clashes are all for taken pairs, with another result", () => {
  const real = { recipes: load("recipes/starter.json"), clashes: load("review/clashes.json") };
  for (const { current, ideas } of groupClashes(real)) {
    for (const idea of ideas) {
      assert.ok(items.has(idea.output));
      assert.notEqual(current?.output ?? idea.output, idea.output);
    }
  }
});

test("QS-2 the short listing shows items and recipes in both directions", () => {
  const item = (id) => ({ id, tags: ["t"] });
  const content = {
    items: ["a", "b", "c"].map(item),
    recipes: [
      { inputs: ["a", "b"], output: "c" },
      { inputs: ["b", "c"], output: "a" },
    ],
    clashes: [{ inputs: ["a", "b"], output: "a" }],
    none: ["c+c"],
  };
  assert.deepEqual(listItems(content), ["a (t)", "b (t)", "c (t)"]);
  assert.deepEqual(listItems(content, { recipes: true }), [
    "a (t) = b + c",
    "b (t)",
    "c (t) = a + b",
  ]);
  assert.deepEqual(describeItems(content, ["c", "a"]), [
    "c (t)",
    "  made by: a + b",
    "  makes: b + c = a",
    "  makes nothing: c+c",
    "a (t)",
    "  made by: b + c",
    "  makes: a + b = c",
    "  clashing ideas: a + b = a",
  ]);
  assert.throws(() => describeItems(content, ["x"]), /Unknown item: x/);
});

test("QS-2 the sweep suggests pairs from similar items, in both directions", () => {
  const game = {
    items: [
      item("forest"),
      item("wolf", { tags: ["animal"] }),
      item("fox", { tags: ["animal"] }),
      item("den", { tags: ["home"] }),
      item("nest", { tags: ["home"] }),
    ],
    recipes: [{ id: "r1", inputs: ["forest", "wolf"], output: "den" }],
    none: [],
  };
  assert.deepEqual(
    findGaps(game).pairs.map((p) => p.key),
    ["forest+fox"],
  );
  const none = { ...game, none: ["forest+fox"] };
  assert.deepEqual(findGaps(none).pairs, []);
  assert.equal(findGaps(none).unchecked, findGaps(game).unchecked - 1);
  const [result] = findGaps(none, { focus: ["nest"] }).results;
  assert.deepEqual([result.key, result.makes, result.recheck], ["forest+fox", "nest", true]);
});

test("QS-2 a suggestion waits with its pair, and neither approves nor denies", () => {
  const next = applyReview(clashing, { suggest: { "a+a": "  Hot   Air " } });
  assert.deepEqual(next.suggestions, { "a+a": "Hot Air" });
  assert.deepEqual(next.recipes, clashing.recipes);
  assert.deepEqual(next.clashes, clashing.clashes);
  assert.deepEqual(applyReview(next, { suggest: { "a+a": null } }).suggestions, {});
  assert.deepEqual(applyReview(next, { deny: ["r1"] }).suggestions, {}, "gone with its recipe");
  for (const bad of ["", "   ", "x".repeat(41), 5]) {
    assert.throws(() => applyReview(clashing, { suggest: { "a+a": bad } }), /1 to 40 characters/);
  }
  assert.throws(() => applyReview(clashing, { suggest: { "c+c": "x" } }), /no recipe for/);
});

test("QS-2 suggestions are listed with the item that already has the name", () => {
  const next = applyReview(clashing, { suggest: { "a+a": "C", "a+b": "Zeppelin" } });
  assert.deepEqual(
    listSuggestions(next).map(({ key, now, word, match }) => [key, now, word, match]),
    [
      ["a+a", "b", "C", "c"],
      ["a+b", "c", "Zeppelin", null],
    ],
  );
});

test("QS-2 a batch answers a suggestion by replacing the recipe, for review", () => {
  const asked = applyReview(clashing, { suggest: { "a+b": "E" } });
  const e = { id: "e", name: "E", emoji: "x" };
  const answer = { items: [e], recipes: [{ inputs: ["a", "b"], output: "e" }] };
  const { content, report } = addBatch(asked, answer);
  assert.deepEqual(pairs(content.recipes), ["a+a=b", "a+b=e"]);
  assert.equal(content.recipes[1].reviewed, false);
  assert.deepEqual(content.suggestions, {});
  assert.deepEqual([report.answered[0].was, report.removed], ["c", ["c"]]);
  assert.deepEqual(content.clashes, [], "the clash wanted c, which is gone");
});

test("QS-2 answering a suggestion never removes other items silently", () => {
  const asked = applyReview(clashing, { suggest: { "a+a": "E" } });
  const answer = {
    items: [{ id: "e", name: "E", emoji: "x" }],
    recipes: [{ inputs: ["a", "a"], output: "e" }],
  };
  assert.throws(() => addBatch(asked, answer), /also removes c/);
  const { content } = addBatch(asked, { ...answer, remove: ["c"] });
  assert.deepEqual(ids(content.items), ["a", "e"]);
});
