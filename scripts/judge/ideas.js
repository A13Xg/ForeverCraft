// Keeps every idea the judge had for a pair, not only the one it picked (ADR 0014). Nothing reads the log
// while playing. It is the material for finding pairs that suit the unused ideas better.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { readIdeas } from "../../src/core/judge.js";

const FILE = "review/ideas.jsonl"; // one line of JSON for each pair, so a line can be added without reading it

// Wraps an ask function for one pair. `save` writes what was collected, with the settled result.
export function collectIdeas(ask) {
  const ideas = new Map(); // by name, so a later round replaces what it said before
  let model = null;
  return {
    async ask(content, inputs, notes) {
      const answer = await ask(content, inputs, notes, (served) => (model = served));
      for (const idea of readIdeas(content, answer)) ideas.set(idea.name, idea);
      return answer;
    },
    save(dataDir, inputs, { kind, output, reason }) {
      const entry = {
        at: new Date().toISOString(),
        inputs: [...inputs].sort(),
        kind,
        output,
        reason,
        model,
        ideas: [...ideas.values()],
      };
      appendFileSync(join(dataDir, FILE), `${JSON.stringify(entry)}\n`);
    },
  };
}
