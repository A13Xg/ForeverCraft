// npm run gaps: lists the reviewers' suggestions, then pairs that probably deserve a recipe (ADR 0010).
//   npm run gaps                          the best gaps in the whole game
//   npm run gaps -- --newest 20           only pairs with the 20 newest items, and pairs to make them
//   npm run gaps -- --for penguin,kite    the same for named items
//   npm run gaps -- --limit 100           a longer list
import { parseArgs } from "node:util";
import { listSuggestions } from "../src/core/content.js";
import { pairText, recipeText } from "../src/core/listing.js";
import { findGaps } from "../src/core/sweep.js";
import { DATA_DIR, parseTexts, readTexts } from "./content-files.js";

const { values } = parseArgs({
  options: {
    newest: { type: "string" },
    for: { type: "string" },
    limit: { type: "string", default: "40" },
  },
});
for (const name of ["newest", "limit"]) {
  if (values[name] === undefined || Number(values[name]) >= 1) continue;
  console.error(`--${name} needs a number, 1 or more`);
  process.exit(1);
}
const content = parseTexts(readTexts(DATA_DIR));
const ids = content.items.map((item) => item.id);
const focus = values.for?.split(",") ?? (values.newest ? ids.slice(-Number(values.newest)) : []);
const unknown = focus.filter((id) => !ids.includes(id));
if (unknown.length) {
  console.error(`Unknown item: ${unknown.join(", ")}`);
  process.exit(1);
}

const suggestions = listSuggestions(content);
if (suggestions.length) {
  console.log("Suggestions to answer, by adding a recipe for the pair:\n");
  for (const { inputs, now, word, match } of suggestions) {
    const known = match ? `  (there is an item for that: ${match})` : "";
    console.log(`${recipeText({ inputs, output: now }).padEnd(44)} suggested: ${word}${known}`);
  }
  console.log("");
}
const { pairs, results, unchecked } = findGaps(content, { focus, limit: Number(values.limit) });
console.log(
  `${unchecked} unchecked pairs${focus.length ? " with these items" : ""}. Best first:\n`,
);
for (const { inputs, because } of pairs) {
  console.log(`${pairText({ inputs }).padEnd(32)} like ${recipeText(because)}`);
}
if (results.length) console.log("\nPairs that might make these items:\n");
for (const { inputs, makes, because, recheck } of results) {
  const pair = `${recipeText({ inputs, output: makes })}?`;
  console.log(
    `${pair.padEnd(44)} like ${recipeText(because)}${recheck ? "  (made nothing before)" : ""}`,
  );
}
