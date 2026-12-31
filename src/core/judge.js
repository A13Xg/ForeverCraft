// The AI judge's rules in code (ADR 0011): what it is shown, the shape of its answer, and what an answer
// does to the content. Pure: no I/O. The caller passes in the function that asks the model.
import { pairKey } from "./resolver.js";
import { PLAIN_TAGS, likeness } from "./sweep.js";

const MAX_NAME = 30;
const MAX_TAGS = 3;
const MAX_PER_INPUT = 15; // known recipes shown that use one of the inputs, for each input
const MAX_SIMILAR = 10; // known recipes shown that only use similar items
const MAX_MADE_BY = 5;

// The tags a new item may have: those in use. `source` is left out because it makes an item unlimited.
export const allowedTags = (items) =>
  [...new Set(items.flatMap((item) => item.tags))].filter((t) => !PLAIN_TAGS.includes(t)).sort();

// The JSON schema of an answer. Each result has its own fields, so an answer cannot mix them.
// It only uses what the schemas of Claude, OpenAI, and Gemini have in common: Gemini has no `const`, and
// limits on length and count are not possible everywhere, so readAnswer checks those.
export function answerSchema(items) {
  const object = (properties) => ({
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  });
  const text = { type: "string" };
  const kind = (name) => ({ type: "string", enum: [name] });
  return object({
    reason: text,
    result: {
      anyOf: [
        object({ kind: kind("existing"), id: text }),
        object({
          kind: kind("new"),
          name: text,
          emoji: text,
          tags: { type: "array", items: { type: "string", enum: allowedTags(items) } },
        }),
        object({ kind: kind("nothing") }),
      ],
    },
  });
}

// The known recipes that say most about a pair, closest first. A recipe is close when its inputs are the
// pair's items, or like them. The caps keep a popular item from filling the list.
export function findPrecedents({ items, recipes }, [a, b]) {
  const like = likeness(items);
  const closeness = (id) => new Map([...like(id), [id, 1]]);
  const [toA, toB] = [closeness(a), closeness(b)];
  const scored = recipes.map((recipe) => {
    const [x, y] = recipe.inputs;
    const fit = (p, q) => (toA.get(p) ?? 0) + (toB.get(q) ?? 0);
    return { recipe, score: Math.max(fit(x, y), fit(y, x)) };
  });
  scored.sort((p, q) => q.score - p.score || (p.recipe.id < q.recipe.id ? -1 : 1));
  const room = { [a]: MAX_PER_INPUT, [b]: MAX_PER_INPUT, similar: MAX_SIMILAR };
  return scored
    .filter(({ recipe: { inputs }, score }) => {
      const group = inputs.includes(a) ? a : inputs.includes(b) ? b : "similar";
      // Without either input, both sides must be like the pair, or it says nothing about it.
      if (score === 0 || (group === "similar" && score < 0.8)) return false;
      return room[group]-- > 0;
    })
    .map(({ recipe }) => recipe);
}

// The question about one pair, as text.
export function describePair(content, inputs) {
  const byId = new Map(content.items.map((item) => [item.id, item]));
  const [a, b] = [...inputs].sort();
  const lines = [...new Set([a, b])].map((id) => {
    const made = content.recipes.filter((r) => r.output === id).slice(0, MAX_MADE_BY);
    const from = made.length ? `, made by ${made.map((r) => r.inputs.join(" + ")).join(", ")}` : "";
    return `- ${id} (${byId.get(id).tags.join(", ")})${from}`;
  });
  const known = findPrecedents(content, [a, b]).map(
    (r) => `- ${r.inputs.join(" + ")} = ${r.output}`,
  );
  return [
    `What does ${a} + ${b} make?`,
    `The elements:\n${lines.join("\n")}`,
    `The closest known recipes:\n${known.join("\n") || "- none"}`,
  ].join("\n\n");
}

const isEmoji = (text) =>
  [...new Intl.Segmenter().segment(text)].length === 1 &&
  /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(text);

// Turns an answer into { kind, output, reason, batch }. `output` is an item id, or null for nothing, and
// `batch` is what addBatch takes, so an answer goes through the same checks and review as any other idea.
// A new item with the name of an existing one counts as that item. Throws when the answer breaks a rule.
export function readAnswer({ items }, inputs, answer) {
  const { reason, result } = answer ?? {};
  if (typeof reason !== "string") throw new Error("the answer has no reason");
  const pair = [...inputs].sort();
  const makes = (kind, output, newItems = []) => ({
    kind,
    output,
    reason: reason.trim(),
    batch: { items: newItems, recipes: [{ inputs: pair, output }], origin: "generated" },
  });
  if (result?.kind === "nothing") {
    return { kind: "nothing", output: null, reason: reason.trim(), batch: { none: [pair] } };
  }
  if (result?.kind === "existing") {
    if (!items.some((item) => item.id === result.id)) throw new Error(`no such item: ${result.id}`);
    return makes("existing", result.id);
  }
  if (result?.kind !== "new") throw new Error(`unknown kind of result: ${result?.kind}`);

  const name = String(result.name ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (name.length > MAX_NAME || !/^[A-Za-z0-9][A-Za-z0-9 '-]*$/.test(name)) {
    throw new Error(`not a usable name: ${JSON.stringify(name)}`);
  }
  const id = name.toLowerCase().replace(/'/g, "").replace(/[ -]+/g, "-").replace(/-$/, "");
  const twin = items.find(
    (item) => item.id === id || item.name.toLowerCase() === name.toLowerCase(),
  );
  if (twin) return makes("existing", twin.id);
  if (!isEmoji(result.emoji ?? ""))
    throw new Error(`not one emoji: ${JSON.stringify(result.emoji)}`);
  const tags = [...new Set(result.tags)];
  const allowed = allowedTags(items);
  if (!tags.length || tags.length > MAX_TAGS || !tags.every((t) => allowed.includes(t))) {
    throw new Error(`not usable tags: ${JSON.stringify(result.tags)}`);
  }
  return makes("new", id, [{ id, name, emoji: result.emoji, tags }]);
}

// What the game already knows about a pair: { kind: "known", output }, with null for a pair marked as
// making nothing, or null when nobody has looked at it. Throws when it is not a pair of known items.
export function lookUp({ items, recipes, none }, inputs) {
  if (inputs.length !== 2) throw new Error("a pair must have two items");
  const unknown = inputs.filter((id) => !items.some((item) => item.id === id));
  if (unknown.length) throw new Error(`Unknown item: ${unknown.join(", ")}`);
  const key = pairKey(inputs);
  const recipe = recipes.find((r) => pairKey(r.inputs) === key);
  if (recipe) return { kind: "known", output: recipe.output };
  return none.includes(key) ? { kind: "known", output: null } : null;
}

// Decides what a pair makes. A pair that already has an answer never reaches the model.
// `ask(content, inputs)` resolves to the model's answer. Its errors, and answers that break a rule, reject.
export async function judgePair(content, inputs, ask) {
  return lookUp(content, inputs) ?? readAnswer(content, inputs, await ask(content, inputs));
}
