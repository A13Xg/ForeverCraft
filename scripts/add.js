// npm run add -- batch.json: adds ideas for review (ADR 0010). The file holds
//   { "items": [{ id, name, emoji, tags }],
//     "recipes": [{ "inputs": ["fox", "forest"], "output": "den" }],
//     "none": [["fox", "brick"]] }
// Free pairs go to the review queue, and taken pairs become a choice. `none` pairs were looked at and
// make nothing, so `npm run gaps` stops suggesting them. A recipe for a pair with a suggestion answers it
// and replaces the old recipe. `"remove": ["id"]` accepts losing items that needed the old one.
import { readFileSync } from "node:fs";
import { addBatch } from "../src/core/content.js";
import { DATA_DIR, formatContent, parseTexts, readTexts, writeTexts } from "./content-files.js";

const [file] = process.argv.slice(2);
if (!file) {
  console.error("Usage: npm run add -- batch.json");
  process.exit(1);
}
try {
  const batch = JSON.parse(readFileSync(file, "utf8"));
  const { content, report } = addBatch(parseTexts(readTexts(DATA_DIR)), batch);
  writeTexts(DATA_DIR, formatContent(content));
  const show = ({ inputs, output }) => `${inputs.join(" + ")} = ${output}`;
  console.log(`${batch.items?.length ?? 0} items and ${report.added.length} recipes to review`);
  console.log(`${report.clashes.length} clashes to settle`);
  for (const clash of report.clashes) console.log(`  ${show(clash)}, now ${clash.current}`);
  console.log(`${report.answered.length} suggestions answered`);
  for (const idea of report.answered) {
    console.log(`  ${show(idea)}, was ${idea.was}, suggested: ${idea.word}`);
  }
  if (report.removed.length)
    console.log(`Removed, with no recipe left: ${report.removed.join(", ")}`);
  console.log(`${report.skipped.length} already there`);
  for (const idea of report.skipped) console.log(`  ${show(idea)}`);
  console.log(`${report.none.length} pairs marked as making nothing`);
} catch (err) {
  console.error(`Nothing was added: ${err.message}`);
  process.exit(1);
}
