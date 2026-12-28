// QS-2 Core unit tests: items, recipes, pair keys, inventory, and crafting.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadItems } from "../../src/core/items.js";
import { loadRecipes } from "../../src/core/recipes.js";
import { pairKey, resolveAuthored } from "../../src/core/resolver.js";
import { addItem, removeItem } from "../../src/core/inventory.js";
import { combine, craft } from "../../src/core/combine.js";
import { computeDepths, rulesFor } from "../../src/core/modes.js";
import { readFileSync } from "node:fs";

const load = (p) =>
  JSON.parse(readFileSync(new URL(`../../src/data/${p}`, import.meta.url), "utf8"));
const items = loadItems(load("items/starter.json"));
const book = loadRecipes(load("recipes/starter.json"), items);
const startItems = load("start.json").items;
const startDock = Object.fromEntries(startItems.map((id) => [id, 1]));
const depths = computeDepths(items, book);
const normal = rulesFor("normal", depths);
const hardcore = rulesFor("hardcore", depths);

const item = (id, extra = {}) => ({ id, name: id, emoji: "x", tags: [], ...extra });

test("QS-2 loads the starter items and recipes", () => {
  assert.equal(items.size, 17);
  assert.equal(book.size, 15);
});

test("QS-2 pairKey is order-independent", () => {
  assert.equal(pairKey(["water", "earth"]), pairKey(["earth", "water"]));
});

test("QS-2 combine is order-independent", () => {
  assert.deepEqual(combine(book, ["air", "earth"]), { output: "dust" });
  assert.deepEqual(combine(book, ["earth", "air"]), { output: "dust" });
});

test("QS-2 unknown pairs return null or unknown, without throwing", () => {
  assert.equal(combine(book, ["air", "fire"]), null);
  assert.deepEqual(resolveAuthored(book, ["air", "fire"]), { status: "unknown" });
});

test("QS-2 loadItems rejects duplicate ids and missing fields", () => {
  assert.throws(() => loadItems([item("a"), item("a")]), /duplicate item id/);
  assert.throws(() => loadItems([{ id: "a", emoji: "x", tags: [] }]), /missing a name/);
  assert.throws(() => loadItems([item("Bad Id")]), /invalid item id/);
});

test("QS-2 loadRecipes rejects references to missing items and duplicate pairs", () => {
  assert.throws(
    () => loadRecipes([{ id: "r", inputs: ["air", "ghost"], output: "dust" }], items),
    /unknown item: ghost/,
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
  assert.deepEqual(craft(book, startDock, ["air", "fire"], normal), {
    ok: false,
    reason: "no-recipe",
  });
});
