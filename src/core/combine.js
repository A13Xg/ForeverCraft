// Crafting rules. Pure: no I/O.
import { resolveAuthored } from "./resolver.js";
import { addItem, removeItem } from "./inventory.js";

// Returns the output id for a pair, or null when no recipe matches.
export function combine(book, inputIds) {
  const result = resolveAuthored(book, inputIds);
  return result.status === "found" ? { output: result.output } : null;
}

// Plans a craft against the dock. Nothing is changed unless the craft succeeds.
// rules comes from rulesFor (modes.js). Unlimited items are never used up. A limited item is used
// once per input, so the same id twice needs a count of 2.
// Returns { ok: true, output, isNew, dock }, { ok: false, reason: "no-recipe" }, or
// { ok: false, reason: "insufficient", short: id }.
// isNew is true when the output has never been in the dock (its key is absent).
export function craft(book, dock, inputIds, rules) {
  const found = combine(book, inputIds);
  if (!found) return { ok: false, reason: "no-recipe" };
  const { output } = found;
  let next = dock;
  for (const id of inputIds) {
    if (rules.isUnlimited(id)) continue;
    if ((next[id] ?? 0) < 1) return { ok: false, reason: "insufficient", short: id };
    next = removeItem(next, id, 1);
  }
  const isNew = !Object.hasOwn(dock, output);
  // An unlimited item only needs its key, which marks it as discovered.
  if (!rules.isUnlimited(output)) next = addItem(next, output, rules.yieldOf(output));
  else if (isNew) next = addItem(next, output, 1);
  return { ok: true, output, isNew, dock: next };
}
