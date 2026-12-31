// The text every provider gets: the rules and the item list, then the question about one pair (ADR 0011).
import { readFileSync } from "node:fs";
import { describePair } from "../../src/core/judge.js";
import { listItems } from "../../src/core/listing.js";

const RULES = readFileSync(new URL("rules.md", import.meta.url), "utf8");

export const MAX_TOKENS = 4000; // includes thinking, and caps what one answer can cost

// The system text comes first and is the same for every pair until an item is added, so providers can
// cache it. Only the question changes.
export const buildPrompt = (content, inputs) => ({
  system: `${RULES}\n## All elements, as: id (tags)\n\n${listItems(content).join("\n")}`,
  question: describePair(content, inputs),
});

export function parseAnswer(text) {
  if (!text) throw new Error("the model gave an empty answer");
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`the model's answer is not JSON: ${text.slice(0, 200)}`);
  }
}
