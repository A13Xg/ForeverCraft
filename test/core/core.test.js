// QS-2 Core unit tests: items, recipes, pair keys, inventory, and crafting.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadItems } from "../../src/core/items.js";
import { loadRecipes } from "../../src/core/recipes.js";
import { pairKey, resolveAuthored } from "../../src/core/resolver.js";
import { addItem, removeItem } from "../../src/core/inventory.js";
import { combine, craft } from "../../src/core/combine.js";
import { readFileSync } from "node:fs";

const load = (p) =>
  JSON.parse(readFileSync(new URL(`../../src/data/${p}`, import.meta.url), "utf8"));
const items = loadItems(load("items/starter.json"));
const book = loadRecipes(load("recipes/starter.json"), items);
const startDock = load("start.json").inventory;

const item = (id, extra = {}) => ({ id, name: id, emoji: "x", tags: [], ...extra });

test("QS-2 loads the starter items and recipes", () => {
  assert.equal(items.size, 7);
  assert.equal(book.size, 3);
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

test("QS-2 a successful craft uses one of each input and adds the output", () => {
  const result = craft(book, startDock, ["air", "earth"]);
  assert.equal(result.ok, true);
  assert.equal(result.output, "dust");
  assert.equal(result.isNew, true);
  assert.deepEqual(result.dock, { earth: 9, fire: 10, water: 10, air: 9, dust: 1 });
  assert.equal(startDock.earth, 10, "input dock is unchanged");
});

test("QS-2 a repeat craft is not a discovery", () => {
  const first = craft(book, startDock, ["air", "earth"]);
  const second = craft(book, first.dock, ["earth", "air"]);
  assert.equal(second.isNew, false);
  assert.equal(second.dock.dust, 2);
});

test("QS-2 a craft with too few counts fails and uses nothing", () => {
  const dock = { earth: 0, air: 5 };
  const result = craft(book, dock, ["air", "earth"]);
  assert.deepEqual(result, { ok: false, reason: "insufficient" });
  assert.deepEqual(dock, { earth: 0, air: 5 });
});

test("QS-2 a craft with no recipe fails with no-recipe", () => {
  assert.deepEqual(craft(book, startDock, ["air", "fire"]), { ok: false, reason: "no-recipe" });
});

test("QS-2 the same id twice needs a count of at least 2", () => {
  assert.deepEqual(craft(book, { earth: 1 }, ["earth", "earth"]), {
    ok: false,
    reason: "no-recipe",
  });
  // An authored recipe for a pair of the same id is not in the slice; check the count rule directly.
  const selfBook = new Map([["earth+earth", { output: "dust" }]]);
  assert.equal(craft(selfBook, { earth: 1 }, ["earth", "earth"]).reason, "insufficient");
  const ok = craft(selfBook, { earth: 2 }, ["earth", "earth"]);
  assert.equal(ok.ok, true);
  assert.equal(ok.dock.earth, 0);
});
