// QS-2 Finding elements that may be the same thing, and what would change if they were one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyReview } from "../../src/core/content.js";
import { findDuplicates, findIssues, findRemaps, readSynonyms } from "../../src/core/duplicates.js";
import { findMatches, findTypo, isSameStem } from "../../src/core/names.js";

const item = (name, more = {}) => ({
  id: name.toLowerCase().replace(/ /g, "-"),
  name,
  emoji: "✨",
  tags: ["thing"],
  ...more,
});
const recipe = (id, a, b, output, reviewed = true) => ({
  id,
  inputs: [a, b].sort(),
  output,
  reviewed,
});

test("QS-2 another form of a word is the same word, and other words are not", () => {
  const same = [
    ["Foot", "Feet"],
    ["Car", "Cars"],
    ["Fly", "Flying"],
    ["Fly", "Flies"],
    ["Run", "Running"],
    ["Race", "Racing"],
    ["Box", "Boxes"],
    ["Fire Truck", "Firetrucks"],
    ["School of Fish", "Fish School"],
    ["Wolf", "Wolves"],
  ];
  for (const [a, b] of same) assert.ok(isSameStem(a, b) && isSameStem(b, a), `${a} and ${b}`);
  const other = [
    ["Farm", "Farmer"],
    ["King", "Kin"],
    ["Ring", "Rig"],
    ["Spring", "Spray"],
    ["Bus", "Bush"],
    ["Bee", "Bed"],
    ["Star", "Starfish"],
  ];
  for (const [a, b] of other) assert.ok(!isSameStem(a, b), `${a} and ${b}`);
  assert.equal(findTypo("Color", "Colour"), "spelling");
  assert.equal(findTypo("House", "Horse"), "letter");
  assert.equal(findTypo("House", "House Boat"), null);
});

test("QS-2 the report names each pair once, and not what was kept apart", () => {
  const items = [
    item("Foot"),
    item("Feet"),
    item("Glass"),
    item("Glasses"),
    item("Sofa", { aliases: ["Couch"] }),
    item("Couch"),
    item("Egg"),
    item("Fried Egg"),
  ];
  const pairs = (options) => findDuplicates({ items }, options).map(({ ids }) => ids.join("+"));
  assert.deepEqual(pairs(), ["glass+glasses", "sofa+couch", "foot+feet"]);
  assert.deepEqual(pairs({ loose: true }).slice(3), ["egg+fried-egg"]);
  const duplicates = [
    { first: "sofa", second: "egg", why: "x" },
    { first: "egg", second: "sofa", why: "again" },
    { first: "sofa", second: "nope", why: "x" },
    null,
  ];
  assert.equal(readSynonyms({ items }, { duplicates }).length, 1);
  assert.equal(readSynonyms({ items }, { duplicates }, ["egg+sofa"]).length, 0);
  assert.deepEqual(readSynonyms({ items }, null), []);
});

const game = {
  ...emptyReview(),
  items: [
    item("Water", { tags: ["source"] }),
    item("Fire", { tags: ["source"] }),
    item("Foot"),
    item("Feet", { aliases: ["Paws"] }),
    item("Shoe"),
    item("Sock"),
  ],
  recipes: [
    recipe("r-1", "fire", "water", "foot"),
    recipe("r-2", "water", "water", "feet"),
    recipe("r-3", "fire", "foot", "shoe", "auto"),
    recipe("r-4", "feet", "fire", "sock"),
    recipe("r-5", "foot", "water", "sock"),
    recipe("r-6", "feet", "water", "sock", false),
    recipe("r-7", "feet", "foot", "foot"),
    recipe("r-8", "fire", "shoe", "feet"),
  ],
  none: ["feet+feet"],
  suggestions: { "feet+water": "Puddle" },
};

test("QS-2 the report says what would move if two elements were one, and changes nothing", () => {
  const before = structuredClone(game);
  const { recipes, review, lost } = findRemaps(game, "feet", "foot");
  assert.deepEqual(game, before);
  assert.deepEqual(
    recipes.map(({ id, problem }) => [id, problem]),
    [
      ["r-2", null],
      ["r-4", "clashes with r-3, which makes shoe"],
      ["r-6", "the same as r-5"],
      ["r-7", "makes one of its own items"],
      ["r-8", null],
    ],
  );
  assert.deepEqual(recipes[1].then, { inputs: ["fire", "foot"], output: "sock" });
  assert.deepEqual(
    review.map(({ where, then }) => [where, then.inputs.join("+"), then.output]),
    [
      ["no-result", "foot+foot", null],
      ["suggestions", "foot+water", "Puddle"],
    ],
  );
  assert.deepEqual(lost, []);
  const clash = {
    ...game,
    recipes: [...game.recipes.slice(0, 3), recipe("r-4", "feet", "fire", "sock")],
  };
  assert.deepEqual(findRemaps(clash, "feet", "foot").lost, ["sock"]);
});

test("QS-2 other trouble with elements is reported", () => {
  const broken = { ...game, items: [...game.items, item("Ghost", { emoji: "x", tags: [] })] };
  assert.deepEqual(findIssues(broken), [
    "ghost: nothing makes it",
    "ghost: its icon is not one emoji: x",
    "ghost: it has no tags",
  ]);
  assert.deepEqual(findIssues(game), []);
});

test("QS-2 the list shows the ten best matches, and how many more there are", () => {
  const items = [
    item("Snapple"),
    item("Fruit", { aliases: ["Apples"] }),
    item("Pine Apple"),
    item("Apple Pie"),
    item("Apple"),
    item("Water"),
  ];
  const names = (text) => findMatches(items, text).matches.map(({ name }) => name);
  assert.deepEqual(names(" APPLE "), ["Apple", "Apple Pie", "Pine Apple", "Fruit", "Snapple"]);
  assert.deepEqual([names(""), names("zzz")], [[], []]);
  const many = Array.from({ length: 400 }, (_, i) => item(`A${i}`));
  const { matches, more } = findMatches(many, "a");
  assert.deepEqual([matches.length, more], [10, 390]);
});
