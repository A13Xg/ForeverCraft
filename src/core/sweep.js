// Finds pairs that probably deserve a recipe (ADR 0010). Pure: no I/O.
// The idea: if wolf + forest works, and a fox is like a wolf, then fox + forest is worth a look.
import { pairKey } from "./resolver.js";

const MIN_LIKENESS = 0.4;
const PER_ITEM = 3; // how often one item may appear in a list, so that no item takes it over
export const PLAIN_TAGS = ["source", "element"]; // these say nothing about what an item is like

// Returns like(id): [[other id, 0 to 1], ...]. Shared tags count for more when few items have them.
export function likeness(items) {
  const tagsOf = new Map(
    items.map((i) => [i.id, i.tags.filter((tag) => !PLAIN_TAGS.includes(tag))]),
  );
  const uses = new Map();
  for (const tags of tagsOf.values()) for (const t of tags) uses.set(t, (uses.get(t) ?? 0) + 1);
  const weigh = (tags) =>
    tags.reduce((sum, t) => sum + Math.log(1 + items.length / uses.get(t)), 0);
  const cache = new Map();
  return (id) => {
    if (cache.has(id)) return cache.get(id);
    const mine = tagsOf.get(id);
    const close = [];
    for (const [other, tags] of tagsOf) {
      if (other === id) continue;
      const shared = weigh(mine.filter((t) => tags.includes(t)));
      if (shared === 0) continue;
      const score = shared / weigh([...new Set([...mine, ...tags])]);
      if (score >= MIN_LIKENESS) close.push([other, score]);
    }
    cache.set(id, close);
    return close;
  };
}

// Keeps the best entries, without letting one item or one known recipe fill the list.
function top(entries, limit, focus) {
  const seen = new Map();
  const kept = [];
  for (const entry of entries.sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1))) {
    if (kept.length >= limit) break;
    const items = [...new Set(entry.inputs)].filter((id) => !focus?.has(id));
    const counted = [...items, entry.because.id];
    if (counted.some((id) => (seen.get(id) ?? 0) >= PER_ITEM)) continue;
    for (const id of counted) seen.set(id, (seen.get(id) ?? 0) + 1);
    kept.push(entry);
  }
  return kept;
}

// Returns { pairs, results, unchecked }.
// - pairs: free pairs to look at, best first: { key, inputs, score, because }. `because` is the known
//   recipe that suggests it. Pairs already marked as making nothing are left out.
// - results: for each focus item, free pairs that might make it: { key, inputs, makes, score, because,
//   recheck }. `recheck` marks a pair that made nothing before this item existed.
// - unchecked: how many pairs nobody has looked at (that involve a focus item, when there is a focus).
export function findGaps(content, { focus = [], limit = 40 } = {}) {
  const { items, recipes } = content;
  const like = likeness(items);
  const taken = new Set(recipes.map((r) => pairKey(r.inputs)));
  const none = new Set(content.none);
  const focused = focus.length ? new Set(focus) : null;
  const isFocus = (ids) => !focused || ids.some((id) => focused.has(id));

  const uses = new Map(items.map((i) => [i.id, 0]));
  for (const r of recipes) for (const id of new Set(r.inputs)) uses.set(id, uses.get(id) + 1);
  const need = (id) => (uses.get(id) === 0 ? 0.3 : uses.get(id) <= 2 ? 0.12 : 0);

  // Swaps one input of a known recipe for a similar item.
  const variants = (recipe) =>
    [0, 1].flatMap((side) =>
      like(recipe.inputs[side]).map(([id, score]) => ({
        inputs: [id, recipe.inputs[1 - side]].sort(),
        score,
        because: recipe,
      })),
    );

  const pairs = new Map();
  for (const recipe of recipes) {
    for (const { inputs, score, because } of variants(recipe)) {
      const key = pairKey(inputs);
      if (taken.has(key) || none.has(key) || !isFocus(inputs)) continue;
      const entry = pairs.get(key) ?? { key, inputs, miss: 1, best: 0 };
      if (score > entry.best) Object.assign(entry, { best: score, because });
      entry.miss *= 1 - score / 2;
      pairs.set(key, entry);
    }
  }
  const scored = [...pairs.values()].map(({ key, inputs, miss, because }) => ({
    key,
    inputs,
    because,
    score: 1 - miss + need(inputs[0]) + need(inputs[1]),
  }));

  const results = focus.flatMap((makes) => {
    const likeMakes = new Map(like(makes));
    const found = new Map();
    for (const recipe of recipes) {
      const close = recipe.output === makes ? 1 : (likeMakes.get(recipe.output) ?? 0);
      if (!close) continue;
      for (const { inputs, score, because } of variants(recipe)) {
        const key = pairKey(inputs);
        if (taken.has(key) || inputs.includes(makes)) continue;
        const total = close * score;
        if (total <= (found.get(key)?.score ?? 0)) continue;
        found.set(key, { key, inputs, makes, score: total, because, recheck: none.has(key) });
      }
    }
    return top([...found.values()], Math.min(limit, 8));
  });

  let unchecked = 0;
  items.forEach((a, i) => {
    for (const b of items.slice(i)) {
      const key = pairKey([a.id, b.id]);
      if (isFocus([a.id, b.id]) && !taken.has(key) && !none.has(key)) unchecked++;
    }
  });
  return { pairs: top(scored, limit, focused), results, unchecked };
}
