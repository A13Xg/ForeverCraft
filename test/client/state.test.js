// QS-3 Save round trip: loading, saving, and rejecting saves (docs/SAVE_FORMAT.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadItems } from "../../src/core/items.js";
import { parseSave, toSave } from "../../src/client/state.js";

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const items = loadItems(readJson("../../src/data/items/starter.json"));
const fixture = () => readJson("../fixtures/saves/schema-1.json");

test("QS-3 save round trip", () => {
  const first = toSave(parseSave(fixture(), items));
  const second = toSave(parseSave(first, items));
  assert.deepEqual({ ...first, saved: "" }, { ...fixture(), saved: "" });
  assert.deepEqual({ ...second, saved: "" }, { ...first, saved: "" });
});

test("QS-3 a save without a mode continues as normal", () => {
  const save = fixture();
  delete save.mode;
  assert.equal(parseSave(save, items).mode, "normal");
  assert.equal(parseSave({ ...save, mode: "other" }, items), null);
});

test("QS-3 the marks on new elements are kept, and never make a save fail", () => {
  const save = fixture();
  assert.deepEqual(parseSave({ ...save, fresh: ["earth", "retired", 7] }, items).fresh, ["earth"]);
  for (const fresh of [undefined, "earth", null]) {
    assert.deepEqual(parseSave({ ...save, fresh }, items).fresh, []);
  }
});

test("QS-3 an unknown schema or malformed save is rejected", () => {
  assert.equal(parseSave({ ...fixture(), schema: 2 }, items), null);
  assert.equal(parseSave({ ...fixture(), inventory: { earth: -1 } }, items), null);
  assert.equal(parseSave({ ...fixture(), workspace: {} }, items), null);
  assert.equal(parseSave("nonsense", items), null);
});

test("QS-3 unknown items are dropped and the rest of the save is kept", () => {
  const save = fixture();
  save.inventory.retired = 4;
  save.workspace.items.push({ uid: "u3", item: "retired", x: 0, y: 0 });
  const state = parseSave(save, items);
  assert.deepEqual(state.dropped, ["retired"]);
  assert.equal(state.dock.earth, 9);
  assert.equal(state.board.length, 2);
});
