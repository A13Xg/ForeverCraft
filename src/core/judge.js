// The AI judge's rules in code (ADR 0011): what it is shown, the shape of its answer, and what an answer
// does to the content. Pure: no I/O. The caller passes in the function that asks the model.
import { readEmoji } from "./items.js";
import { pairText, recipeText } from "./listing.js";
import { pairKey } from "./resolver.js";
import { isSameStem } from "./names.js";
import { PLAIN_TAGS, likeness } from "./sweep.js";

const MAX_NAME = 30;
const MAX_TAGS = 3;
const MAX_DESCRIPTION = 120;
const MAX_PER_INPUT = 15; // known recipes shown that use one of the inputs, for each input
const MAX_SIMILAR = 10; // known recipes shown that only use similar items
const MAX_MADE_BY = 5;
const MAX_ALIASES = 4;
const MAX_ROUNDS = 3; // requests for one pair, with the lookups and corrections

// An answer that cannot be used. The judge gets to correct it, unlike a model that cannot be reached.
export class BadAnswer extends Error {}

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
  const fit = { type: "string", enum: ["strong", "fair", "weak"] };
  const idea = object({ name: text, listed: text, link: text, fit });
  return object({
    ideas: { type: "array", items: idea },
    result: {
      anyOf: [
        object({ kind: kind("existing"), id: text }),
        object({
          kind: kind("new"),
          name: text,
          also_called: { type: "array", items: text },
          emoji: text,
          description: text,
          tags: { type: "array", items: { type: "string", enum: allowedTags(items) } },
        }),
        object({ kind: kind("nothing") }),
      ],
    },
    reason: text,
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

// What makes an item, as the end of a line about it.
function madeBy(recipes, id) {
  const made = recipes.filter((r) => r.output === id).slice(0, MAX_MADE_BY);
  return made.length ? `, made by ${made.map(pairText).join(", ")}` : "";
}

// The question about one pair, as text. `notes` are the judge's earlier answers to it, and what to look at
// again: [{ answer, note }]. They are part of the question, so any model can take over halfway.
export function describePair(content, inputs, notes = []) {
  const byId = new Map(content.items.map((item) => [item.id, item]));
  const [a, b] = [...inputs].sort();
  const lines = [...new Set([a, b])].map(
    (id) => `- ${id} (${byId.get(id).tags.join(", ")})${madeBy(content.recipes, id)}`,
  );
  const known = findPrecedents(content, [a, b]).map((r) => `- ${recipeText(r)}`);
  return [
    `What does ${a} + ${b} make, if anything?`,
    `The elements:\n${lines.join("\n")}`,
    `The closest known recipes:\n${known.join("\n") || "- none"}`,
    ...notes.map(({ answer, note }) =>
      answer ? `Your earlier answer:\n${JSON.stringify(answer)}\n\n${note}` : note,
    ),
  ].join("\n\n");
}

const readText = (text) => (typeof text === "string" ? text.trim().replace(/\s+/g, " ") : "");

// Tidies a name the model wrote, or returns "" when it cannot be used.
export function readName(text) {
  if (typeof text !== "string") return "";
  let name = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // piñata is written pinata
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .replace(/^[ '/-]+|[ '/-]+$/g, "");
  if (name === name.toLowerCase()) name = name.replace(/(^|[ -])[a-z]/g, (c) => c.toUpperCase());
  const isFine =
    name.length <= MAX_NAME && /^[A-Za-z0-9 '/-]+$/.test(name) && /[A-Za-z]{2}/.test(name);
  return isFine ? name : "";
}

// The id of a new item, such as 9-11-attack for 9/11 Attack.
export const idOf = (name) =>
  name
    .toLowerCase()
    .replace(/'/g, "")
    .replace(/[ /-]+/g, "-");

// A name reduced to what matters for comparing: "The Fire-Truck" and "firetruck" are the same.
const plain = (name) =>
  name
    .toLowerCase()
    .replace(/^(a|an|the) /, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");

// What a name could be the plural of, by the usual spellings.
const PLURALS = [
  [/ies$/, "y"],
  [/ves$/, "f"],
  [/ves$/, "fe"],
  [/men$/, "man"],
  [/es$/, ""],
  [/([^s])s$/, "$1"],
];
const singulars = (name) =>
  PLURALS.filter(([end]) => end.test(plain(name))).map(([end, to]) => plain(name).replace(end, to));

export const isSame = (a, b) =>
  plain(a) === plain(b) || singulars(a).includes(plain(b)) || singulars(b).includes(plain(a));

// The listed item with this name or id. An exact name wins, so that "Glasses" is not taken for glass.
export const sameName = (items, name) =>
  items.find((item) => [item.name, item.id].some((known) => plain(known) === plain(name))) ??
  items.find((item) => isSame(item.name, name));

export const byAlias = (items, name) =>
  items.filter((item) => (item.aliases ?? []).some((alias) => isSame(alias, name)));

// Listed items that may be the same thing as a new one: a name of one is another name of the other, or the same
// word in another form, such as Fly and Flying. These
// can also be different things, such as the bark of a tree and of a dog, so the judge has to look.
export const findLookalikes = (items, { name, aliases }) =>
  items.filter((item) =>
    [name, ...aliases].some(
      (n) => isSame(item.name, n) || byAlias([item], n).length || isSameStem(item.name, n),
    ),
  );

// True for a name that only joins the two inputs, such as "Ghost Guitar". Some of those exist, so it is
// a reason to ask and not to refuse.
function isGlued(items, inputs, name) {
  const joined = inputs.map((id) => plain(items.find((item) => item.id === id).name));
  return [joined.join(""), joined.reverse().join("")].includes(plain(name));
}

// Refuses a result that the judge itself rated weak, or any result when all its ideas are weak. A result that
// is not among its ideas is fine as long as one of them holds.
function checkFit(content, answer, output, newItems) {
  const ideas = readIdeas(content, answer);
  const picked = ideas.filter(
    ({ name, listed }) => listed === output || newItems.some((item) => isSame(item.name, name)),
  );
  const rated = picked.length ? picked : ideas;
  if (rated.length && rated.every(({ fit }) => fit === "weak")) {
    throw new BadAnswer(
      `you rated ${picked.length ? "this idea" : "all your ideas"} weak, and a weak idea is never the answer. Pick one that passes all four tests, or answer with \`nothing\`. Do not rate an idea higher only to keep it`,
    );
  }
}

// Turns an answer into { kind, output, reason, batch }. `output` is an item id, or null for nothing, and
// `batch` is what addBatch takes, so an answer goes through the same checks and review as any other idea.
// A new item with the name of an existing one counts as that item. Throws a BadAnswer when it breaks a rule.
export function readAnswer({ items }, inputs, answer) {
  const { reason, result } = answer ?? {};
  if (typeof reason !== "string") throw new BadAnswer("the answer has no reason");
  const pair = [...inputs].sort();
  const makes = (kind, output, newItems = []) => {
    if (pair.includes(output)) throw new BadAnswer(`${output} is one of the two inputs`);
    checkFit({ items }, answer, output, newItems);
    const batch = { items: newItems, recipes: [{ inputs: pair, output }], origin: "generated" };
    return { kind, output, reason: reason.trim(), batch };
  };
  if (result?.kind === "nothing") {
    return { kind: "nothing", output: null, reason: reason.trim(), batch: { none: [pair] } };
  }
  if (result?.kind === "existing") {
    const id = typeof result.id === "string" ? result.id : "";
    const others = byAlias(items, id);
    const match = sameName(items, id) ?? (others.length === 1 ? others[0] : null);
    if (!match) throw new BadAnswer(`there is no listed element with the id ${JSON.stringify(id)}`);
    return makes("existing", match.id);
  }
  if (result?.kind !== "new") throw new BadAnswer("the result has no known kind");

  const name = readName(result.name);
  if (!name) throw new BadAnswer(`not a usable name: ${JSON.stringify(result.name)}`);
  const twin = sameName(items, name);
  if (twin) return makes("existing", twin.id);
  const emoji = readEmoji(result.emoji);
  if (!emoji) throw new BadAnswer(`not one emoji: ${JSON.stringify(result.emoji)}`);
  const list = (value) => (Array.isArray(value) ? value : []);
  const allowed = allowedTags(items);
  const tags = [...new Set(list(result.tags))].filter((t) => allowed.includes(t));
  if (!tags.length) throw new BadAnswer(`no usable tags: ${JSON.stringify(result.tags)}`);
  const aliases = [];
  for (const other of list(result.also_called).map(readName)) {
    if (other && ![name, ...aliases].some((known) => isSame(known, other))) aliases.push(other);
  }
  const item = {
    id: idOf(name),
    name,
    emoji,
    tags: tags.slice(0, MAX_TAGS),
    aliases: aliases.slice(0, MAX_ALIASES),
    description: readText(result.description).slice(0, MAX_DESCRIPTION),
  };
  return makes("new", item.id, [item]);
}

// The judge's ideas as they are kept in the log: { name, listed, fit, link }. `listed` is the element it is, or
// null. Models sometimes name an id that does not exist, so it is looked up here.
export function readIdeas({ items }, answer) {
  const ideas = Array.isArray(answer?.ideas) ? answer.ideas : [];
  return ideas
    .map((idea) => ({ name: readText(idea?.name), id: readText(idea?.listed), idea }))
    .filter(({ name }) => name)
    .map(({ name, id, idea }) => ({
      name,
      listed: (sameName(items, name) ?? (id ? sameName(items, id) : null))?.id ?? null,
      fit: readText(idea.fit),
      link: readText(idea.link),
    }));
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

// What to look at again before a new item is accepted, as a note, or null when there is nothing.
// `seen` holds the ids and names that the judge has already looked at again.
function findDoubt({ items, recipes }, inputs, item, seen) {
  const alike = findLookalikes(items, item).filter(({ id }) => !seen.has(id));
  if (alike.length) {
    for (const { id } of alike) seen.add(id);
    const lines = alike.map(({ id, name, tags, aliases = [] }) => {
      if (inputs.includes(id))
        return `- ${id}: ${name}, one of the two inputs, so it cannot be the answer`;
      const also = aliases.length ? `, also called ${aliases.join(", ")}` : "";
      return `- ${id}: ${name} (${tags.join(", ")})${also}${madeBy(recipes, id)}`;
    });
    return [
      `The game looked up "${item.name}" and found listed elements that share a name with it:`,
      `${lines.join("\n")}\n`,
      "If one of them is the same thing, answer with `existing` and its id, so that this pair becomes a new recipe for it. If yours is really a different thing, give your answer again.",
    ].join("\n");
  }
  if (isGlued(items, inputs, item.name) && !seen.has(item.name)) {
    seen.add(item.name);
    return `"${item.name}" only joins the names of the two inputs. If it is a real thing that most people know, give your answer again. If not, choose another idea, or nothing.`;
  }
  return null;
}

// Asks once more when the judge answers `nothing` but rated an idea fair or strong, or returns null. It may
// say `nothing` again, so no pair is pushed into a result.
function findDropped(content, inputs, answer, seen) {
  if (seen.has(findDropped)) return null;
  const good = readIdeas(content, answer).filter(
    ({ name, listed, fit }) =>
      ["strong", "fair"].includes(fit) && !inputs.includes(listed) && !isSame(name, "nothing"),
  );
  if (!good.length) return null;
  seen.add(findDropped);
  const list = good.map(({ name, fit }) => `"${name}" (${fit})`).join(", ");
  return `You answered \`nothing\`, but an idea rated fair or strong passes all four tests: ${list}. If it really passes them, answer with the best one. If not, rate it weak and answer with \`nothing\` again.`;
}

// Decides what a pair makes. A pair that already has an answer never reaches the model.
// `ask(content, inputs, notes)` resolves to the model's answer. An answer that breaks a rule, a new item that
// may be in the game already, or `nothing` in spite of a good idea, goes back to the model with a note, up to MAX_ROUNDS requests in all.
// `onNote` gets each note. Rejects when the model cannot be reached, or never gives an answer that holds.
export async function judgePair(content, inputs, ask, { onNote = () => {} } = {}) {
  const known = lookUp(content, inputs);
  if (known) return known;
  const notes = [];
  const seen = new Set();
  for (let round = 1; ; round++) {
    let answer;
    let note;
    try {
      answer = await ask(content, inputs, notes);
      const result = readAnswer(content, inputs, answer);
      if (result.kind === "existing") return result;
      if (result.kind === "nothing") {
        note = round < MAX_ROUNDS && findDropped(content, inputs, answer, seen);
      } else {
        note = findDoubt(content, inputs, result.batch.items[0], seen);
      }
      if (!note) return result;
      if (round === MAX_ROUNDS) throw new BadAnswer(`no settled answer: ${note}`);
    } catch (err) {
      if (!(err instanceof BadAnswer) || round === MAX_ROUNDS) throw err;
      note = `That answer cannot be used: ${err.message}. Answer again, and follow the rules.`;
    }
    onNote(note);
    notes.push({ answer, note });
  }
}

// Fits a result to the content as it is now, because it may have changed while the model was thinking.
// Another player may have settled the pair, or added the same new item. Throws when the output is gone.
export function settle(content, inputs, result) {
  const known = lookUp(content, inputs);
  if (known) return known;
  const { kind, output, batch } = result;
  if (kind === "existing" && !content.items.some((item) => item.id === output)) {
    throw new Error(`${output} was removed while the judge was thinking`);
  }
  const twin = kind === "new" && sameName(content.items, batch.items[0].name);
  if (!twin) return result;
  const recipes = [{ ...batch.recipes[0], output: twin.id }];
  return { ...result, kind: "existing", output: twin.id, batch: { ...batch, items: [], recipes } };
}
