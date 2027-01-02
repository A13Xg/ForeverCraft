// Loading, extending, and reviewing authored content (ADR 0009, ADR 0010). Pure: no I/O.
//
// Content for the last two is { items, recipes, clashes, none, suggestions, denied }:
// - clashes: ideas { id, inputs, output } for a pair that already has a recipe with another output.
// - none: pair keys that were looked at and have no good result.
// - suggestions: { [pair key]: word }, what a reviewer wants the pair to make instead. The recipe stays
//   as it is until a batch answers the suggestion.
// - denied: recipes that the review helper took out, with `why`, until a person has looked (ADR 0015).
// A recipe's `reviewed` is false while it waits, true when a person approved it, and "auto" when the helper did.
// Nothing records what a person denied, and no record stops an idea from being suggested again.
import { loadItems, readEmoji } from "./items.js";
import { loadRecipes } from "./recipes.js";
import { pairKey } from "./resolver.js";

export const emptyReview = () => ({ clashes: [], none: [], suggestions: {}, denied: [] });

export function loadContent(itemJson, recipeJson) {
  const items = loadItems(itemJson);
  return { items, book: loadRecipes(recipeJson, items) };
}

const MAX_WORD = 40;

export const isPending = (recipe) => !recipe.reviewed;
export const isAuto = (recipe) => recipe.reviewed === "auto";

export const keyOf = (recipe) => pairKey(recipe.inputs);

// Ids that can be made from the sources with these recipes.
export function reachable(items, recipes) {
  const found = new Set(items.filter((i) => i.tags.includes("source")).map((i) => i.id));
  for (let size = -1; size !== found.size;) {
    size = found.size;
    for (const r of recipes) if (r.inputs.every((id) => found.has(id))) found.add(r.output);
  }
  return found;
}

// Drops everything that can no longer be made, and whatever refers to it.
export function prune({ items, recipes, clashes, none, suggestions, denied }) {
  const found = reachable(items, recipes);
  const isKept = (ids) => ids.every((id) => found.has(id));
  const isUsable = ({ inputs, output }) => isKept([...inputs, output]);
  const words = Object.entries(suggestions).filter(([key]) => isKept(key.split("+")));
  const taken = new Set(recipes.map(keyOf));
  return {
    items: items.filter(({ id }) => found.has(id)),
    recipes: recipes.filter(isUsable),
    clashes: clashes.filter(isUsable),
    none: none.filter((key) => isKept(key.split("+"))),
    suggestions: Object.fromEntries(words.sort(([a], [b]) => (a < b ? -1 : 1))),
    denied: denied.filter((r) => isUsable(r) && !taken.has(keyOf(r))),
  };
}

// The clashes as choices: [{ key, inputs, current, ideas }], one for each pair.
export function groupClashes({ recipes, clashes }) {
  const groups = new Map();
  for (const idea of clashes) {
    const key = keyOf(idea);
    if (!groups.has(key)) {
      const current = recipes.find((r) => keyOf(r) === key);
      groups.set(key, { key, inputs: idea.inputs, current, ideas: [] });
    }
    groups.get(key).ideas.push(idea);
  }
  return [...groups.values()];
}

// The suggestions waiting for an answer: [{ key, inputs, now, word, match }]. `match` is the id of an
// item that already has that name or alias, if there is one.
export function listSuggestions({ items, recipes, suggestions }) {
  return Object.entries(suggestions).map(([key, word]) => {
    const { inputs, output } = recipes.find((r) => keyOf(r) === key);
    const isSame = (name) => name.toLowerCase() === word.toLowerCase();
    const match =
      items.find((i) => isSame(i.name)) ?? items.find((i) => (i.aliases ?? []).some(isSame));
    return { key, inputs, now: output, word, match: match?.id ?? null };
  });
}

export const asRecipe = ({ id, inputs, output, origin = "authored" }, reviewed) => ({
  id,
  inputs,
  output,
  origin,
  reviewed,
});

// Returns a function that gives the next free recipe id each time.
export function recipeNumbers({ recipes, clashes, denied }) {
  const used = [...recipes, ...clashes, ...denied].map((r) => Number(r.id.slice(2)) || 0);
  let number = Math.max(0, ...used);
  return () => `r-${String(++number).padStart(4, "0")}`;
}

// Applies review decisions.
// - approve, deny: lists of recipe ids.
// - picks: { [pair key]: item id, or null for none of them }, to settle clashes.
// - suggest: { [pair key]: word, or null to take it back }. This neither approves nor denies.
// - auto: { approve, deny, leave }, each { [recipe id]: why }, from the review helper. `leave` keeps a recipe
//   waiting for a person, with what the helper said. From the second time on, `looks` counts how often.
// - icons: { [item id]: emoji }, to change how an item looks.
// - acknowledge: ids of what the helper approved or denied, and a person has looked at. They get `seen`.
// - restore: a list of ids in `denied`, to put back as approved.
// Denied recipes are removed, and so is every item that can no longer be made, with the recipes that
// used it. When a denied recipe had a clashing idea, that idea takes the free pair and waits for review.
// Returns the new content, plus removed: { items, recipes }, without changing the input.
export function applyReview(content, decisions) {
  const {
    approve = [],
    deny = [],
    picks = {},
    suggest = {},
    restore = [],
    icons = {},
    acknowledge = [],
  } = decisions;
  const auto = { approve: {}, deny: {}, leave: {}, ...decisions.auto };
  const {
    items,
    recipes,
    clashes,
    none,
    suggestions,
    denied: old,
  } = {
    ...emptyReview(),
    ...content,
  };
  const known = new Set(recipes.map((r) => r.id));
  const byHelper = Object.values(auto).flatMap(Object.keys);
  const unknown = [
    ...[...approve, ...deny, ...byHelper].filter((id) => !known.has(id)),
    ...restore.filter((id) => !old.some((r) => r.id === id)),
    ...acknowledge.filter((id) => ![...recipes.filter(isAuto), ...old].some((r) => r.id === id)),
  ];
  if (unknown.length) throw new Error(`unknown recipe: ${unknown.join(", ")}`);
  for (const [id, emoji] of Object.entries(icons)) {
    if (!items.some((item) => item.id === id)) throw new Error(`unknown item: ${id}`);
    if (!emoji || readEmoji(emoji) !== emoji)
      throw new Error(`not one emoji: ${JSON.stringify(emoji)}`);
  }
  const approved = new Set(approve);
  const denied = new Set([...deny, ...Object.keys(auto.deny)]);
  const losers = [];
  const added = [];
  let open = clashes;

  const groups = new Map(groupClashes({ recipes, clashes }).map((group) => [group.key, group]));
  for (const [key, output] of Object.entries(picks)) {
    const group = groups.get(key);
    if (!group) throw new Error(`no clash for ${key}`);
    const { current, ideas } = group;
    const winner = [current, ...ideas].find((r) => r.output === output);
    if (output !== null && !winner) throw new Error(`${output} is not a choice for ${key}`);
    if (winner === current) approved.add(current.id);
    else denied.add(current.id);
    if (winner && winner !== current) added.push(asRecipe(winner, true));
    losers.push(...ideas.filter((idea) => idea !== winner));
    open = open.filter((idea) => keyOf(idea) !== key);
  }

  for (const recipe of recipes.filter((r) => denied.has(r.id))) {
    const heir = open.find((idea) => keyOf(idea) === keyOf(recipe));
    if (!heir) continue;
    added.push(asRecipe(heir, false));
    open = open.filter((idea) => idea !== heir);
  }

  const words = { ...suggestions };
  for (const recipe of recipes) if (denied.has(recipe.id)) delete words[keyOf(recipe)];
  const pairs = new Set(recipes.map(keyOf));
  for (const [key, value] of Object.entries(suggest)) {
    if (!pairs.has(key)) throw new Error(`no recipe for ${key}`);
    if (value === null) {
      delete words[key];
      continue;
    }
    const word = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
    if (!word || word.length > MAX_WORD) {
      throw new Error(`a suggestion needs 1 to ${MAX_WORD} characters`);
    }
    words[key] = word;
  }

  for (const r of recipes.filter(({ id }) => byHelper.includes(id))) {
    if (!isPending(r)) throw new Error(`${r.id} is reviewed already`);
  }
  added.push(...old.filter((r) => restore.includes(r.id)).map((r) => asRecipe(r, true)));
  const isSeen = new Set(acknowledge);
  const look = (r) => (isSeen.has(r.id) ? { ...r, seen: true } : r);
  const records = [
    ...old.filter((r) => !restore.includes(r.id)).map(look),
    ...recipes
      .filter((r) => r.id in auto.deny)
      .map(({ id, inputs, output, origin }) => ({
        id,
        inputs,
        output,
        origin,
        why: auto.deny[id],
      })),
  ];

  const kept = [...recipes.filter((r) => !denied.has(r.id)), ...added];
  const next = prune({
    items,
    recipes: kept,
    clashes: open,
    none,
    suggestions: words,
    denied: records,
  });
  const decide = (r) => {
    if (approved.has(r.id)) return asRecipe(r, true);
    if (r.id in auto.approve) return { ...asRecipe(r, "auto"), why: auto.approve[r.id] };
    if (!(r.id in auto.leave)) return look(r);
    const looks = r.why ? { looks: (r.looks ?? 1) + 1 } : {};
    return { ...r, why: auto.leave[r.id], ...looks };
  };
  const stays = new Set([...next.items, ...next.recipes]);
  return {
    ...next,
    items: next.items.map((item) =>
      Object.hasOwn(icons, item.id) ? { ...item, emoji: icons[item.id] } : item,
    ),
    recipes: next.recipes.map(decide),
    removed: {
      items: items.filter((item) => !stays.has(item)),
      recipes: [...recipes.filter((r) => !stays.has(r)), ...losers],
    },
  };
}

// Adds a batch of ideas: { items: [item], recipes: [{ inputs, output }], none: [[id, id]], remove: [id],
// origin }. `origin` is "authored" unless the AI judge made the batch, which says "generated".
// A recipe for a free pair waits for review. One for a taken pair becomes a clash. One that is already
// there is skipped. One for a pair with a suggestion answers it: it replaces the recipe and any clash,
// and waits for review. That can leave an old item with no way to make it, which removes the item. Any
// further items that would go too must be listed in `remove`. Throws, adding nothing, when the batch is not valid.
// Returns { content, report: { added, clashes, answered, removed, skipped, none } }.
export function addBatch(content, batch) {
  const { items, recipes, clashes, none, suggestions, denied } = { ...emptyReview(), ...content };
  const { items: newItems = [], recipes: ideas = [], none: empty = [], remove = [] } = batch;
  const { origin = "authored" } = batch;
  const allItems = [
    ...items,
    ...newItems.map(({ id, name, emoji, tags = [], aliases = [], description }) => {
      return { id, name, emoji, tags, aliases, ...(description && { description }), origin };
    }),
  ];
  const index = loadItems(allItems);
  const check = (ids) => {
    const missing = ids.filter((id) => !index.has(id));
    if (missing.length) throw new Error(`unknown item: ${missing.join(", ")}`);
  };

  const byPair = new Map(recipes.map((r) => [keyOf(r), r]));
  let nextClashes = [...clashes];
  let nextRecipes = [...recipes];
  const words = { ...suggestions };
  const replaced = new Set(); // outputs that lost a recipe to a suggestion
  const report = { added: [], clashes: [], answered: [], removed: [], skipped: [], none: [] };
  const newId = recipeNumbers({ recipes, clashes, denied });

  for (const { inputs, output } of ideas) {
    if (inputs?.length !== 2) throw new Error(`a recipe for ${output} must have two inputs`);
    check([...inputs, output]);
    const idea = { inputs: [...inputs].sort(), output };
    const key = keyOf(idea);
    const current = byPair.get(key);
    const isListed = nextClashes.some((c) => keyOf(c) === key && c.output === output);
    if (key in words) {
      const recipe = asRecipe({ id: newId(), ...idea, origin }, false);
      nextRecipes = nextRecipes.map((r) => (r === current ? recipe : r));
      nextClashes = nextClashes.filter((c) => keyOf(c) !== key);
      byPair.set(key, recipe);
      if (current.output !== output) replaced.add(current.output);
      report.answered.push({ ...idea, word: words[key], was: current.output });
      delete words[key];
    } else if (current?.output === output || isListed) {
      report.skipped.push(idea);
    } else if (current) {
      nextClashes.push({ id: newId(), ...idea });
      report.clashes.push({ ...idea, current: current.output });
    } else {
      const recipe = asRecipe({ id: newId(), ...idea, origin }, false);
      byPair.set(key, recipe);
      nextRecipes.push(recipe);
      report.added.push(idea);
    }
  }

  const nextNone = new Set(none);
  for (const pair of empty) {
    if (pair?.length !== 2) throw new Error("a pair in `none` must have two items");
    check(pair);
    const key = pairKey(pair);
    if (!byPair.has(key) && !nextNone.has(key)) report.none.push(key);
    nextNone.add(key);
  }
  for (const key of byPair.keys()) nextNone.delete(key);

  const next = prune({
    items: allItems,
    recipes: nextRecipes,
    clashes: nextClashes,
    none: [...nextNone].sort(),
    suggestions: words,
    denied,
  });
  const stays = new Set(next.items);
  const lost = allItems.filter((item) => !stays.has(item)).map((item) => item.id);
  const stranded = lost.filter((id) => newItems.some((i) => i.id === id) || !replaced.size);
  if (stranded.length) throw new Error(`no free pair makes: ${stranded.join(", ")}`);
  const surprise = lost.filter((id) => !replaced.has(id) && !remove.includes(id));
  if (surprise.length) {
    throw new Error(`this also removes ${surprise.join(", ")}; list them in "remove" to go ahead`);
  }
  report.removed = lost;
  return { content: next, report };
}
