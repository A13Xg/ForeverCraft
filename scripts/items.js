// npm run items: a short view of the content, to read instead of the data files.
//   npm run items                       every item with its tags
//   npm run items -- --recipes          the same, with every pair that makes each item
//   npm run items -- --for fox,den      everything about these items, in both directions
import { parseArgs } from "node:util";
import { describeItems, listItems } from "../src/core/listing.js";
import { DATA_DIR, parseTexts, readTexts } from "./content-files.js";

const { values } = parseArgs({
  options: { for: { type: "string" }, recipes: { type: "boolean" } },
});
const content = parseTexts(readTexts(DATA_DIR));
try {
  const lines =
    values.for === undefined
      ? listItems(content, values)
      : describeItems(content, values.for.split(","));
  console.log(lines.join("\n"));
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
