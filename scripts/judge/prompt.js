// The text every provider gets: the rules and the item list, then the question about one pair (ADR 0011).
import { readFileSync } from "node:fs";
import { BadAnswer, describePair } from "../../src/core/judge.js";
import { listItems } from "../../src/core/listing.js";

const RULES = readFileSync(new URL("rules.md", import.meta.url), "utf8");

// The system text comes first and is the same for every pair until an item is added, so providers can
// cache it. Only the question changes.
export const buildPrompt = (content, inputs, notes) => ({
  system: `${RULES}\n## All elements, as: id (tags) also other names\n\n${listItems(content, { aliases: true }).join("\n")}`,
  question: describePair(content, inputs, notes),
});

export function parseAnswer(text) {
  if (!text) throw new BadAnswer("the model gave an empty answer");
  try {
    return JSON.parse(text);
  } catch {
    throw new BadAnswer(`the model's answer is not JSON: ${text.slice(0, 200)}`);
  }
}
