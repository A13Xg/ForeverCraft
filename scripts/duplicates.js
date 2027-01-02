// npm run duplicates: reports elements that may be the same thing, and everything that would have to change if
// they became one (ADR 0020). It never changes a file.
//   npm run duplicates             the report
//   npm run duplicates -- --loose  also House and Horse, or Egg and Fried Egg. Most of these are fine
//   npm run duplicates -- --ai     also asks the AI for things that mean the same, such as Sofa and Couch
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  findDuplicates,
  findIssues,
  findRemaps,
  readSynonyms,
  synonymQuestion,
} from "../src/core/duplicates.js";
import { pairKey } from "../src/core/resolver.js";
import { DATA_DIR, ENV_FILE, parseTexts, readTexts } from "./content-files.js";
import { createHealth } from "./judge/health.js";
import { chooseProviders, createAsk } from "./judge/providers.js";

const AI_SECONDS = "60"; // the whole list is a long question

async function askSynonyms(content, known) {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const providers = chooseProviders({ ...process.env, JUDGE_TIMEOUT: AI_SECONDS });
  const health = createHealth(providers);
  await health.check();
  const onFallback = (err, next) => console.log(`${err.message}\nAsking ${next} instead.`);
  const ask = createAsk(providers, { health, onFallback });
  return readSynonyms(content, await ask.text(synonymQuestion(content)), known);
}

const textOf = ({ inputs, output }) => `${inputs.join(" + ")} = ${output ?? "nothing"}`;

// One pair: both elements, and what moves when the one with fewer recipes becomes the other.
function printPair(content, { ids, why, shared }, number) {
  const byId = new Map(content.items.map((item) => [item.id, item]));
  const usesOf = (id) =>
    content.recipes.filter((r) => r.inputs.includes(id) || r.output === id).length;
  const isSource = (id) => byId.get(id).tags.includes("source");
  const [into, from] = [...ids].sort(
    (a, b) => isSource(b) - isSource(a) || usesOf(b) - usesOf(a) || a.length - b.length,
  );
  console.log(`\n${number}. ${why}${shared ? `: ${shared}` : ""}`);
  for (const id of [into, from]) {
    const { emoji, name, tags, aliases = [] } = byId.get(id);
    const made = content.recipes.filter((r) => r.output === id).length;
    const also = aliases.length ? `, also ${aliases.join(", ")}` : "";
    console.log(
      `   ${emoji} ${name}  id: ${id}  tags: ${tags.join(", ")}${also}  made by ${made}, used in ${usesOf(id) - made}`,
    );
  }
  const { recipes, review, lost } = findRemaps(content, from, into);
  const trouble = recipes.filter(({ problem }) => problem).length;
  console.log(
    `   If ${from} became ${into}: ${recipes.length} recipes to remap, ${trouble} of them with a problem`,
  );
  for (const { id, now, then, problem } of recipes) {
    console.log(`     ${id}  ${textOf(now)}  →  ${textOf(then)}${problem ? `  ⚠ ${problem}` : ""}`);
  }
  for (const { where, now, then } of review) {
    console.log(`     review/${where}  ${textOf(now)}  →  ${textOf(then)}`);
  }
  if (lost.length) console.log(`   ⚠ Nothing would make these any more: ${lost.join(", ")}`);
}

async function run() {
  const { values } = parseArgs({
    options: { loose: { type: "boolean" }, ai: { type: "boolean" } },
  });
  const content = parseTexts(readTexts(DATA_DIR));
  const pairs = findDuplicates(content, { loose: values.loose });
  if (values.ai) {
    try {
      const known = pairs.map(({ ids }) => pairKey(ids));
      pairs.push(...(await askSynonyms(content, known)));
    } catch (err) {
      console.log(`The AI gave no answer, so this is without it: ${err.message}\n`);
      process.exitCode = 1;
    }
  }
  console.log(`${content.items.length} elements, ${pairs.length} pairs that may be the same`);
  pairs.forEach((pair, i) => printPair(content, pair, i + 1));
  const issues = findIssues(content);
  console.log(`\n${issues.length} other issues${issues.length ? ":" : ""}`);
  for (const issue of issues) console.log(`  ${issue}`);
  if (pairs.length) {
    console.log(
      "\nSaves of players hold element ids too, so one that goes has to be remapped there as well.",
    );
  }
  console.log("This is only a report. Nothing was changed.");
}

run().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
