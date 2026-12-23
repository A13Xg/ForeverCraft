// Crafting rules. Pure: no I/O.
import { resolveAuthored } from "./resolver.js";
import { addItem, removeItem } from "./inventory.js";

// Returns the output id for a pair, or null when no recipe matches.
export function combine(book, inputIds) {
  const result = resolveAuthored(book, inputIds);
  return result.status === "found" ? { output: result.output } : null;
}

// Plans a craft against the dock. Nothing is changed unless the craft succeeds.
// A craft uses one of each input from the dock, so the same id twice needs a count of 2.
// Returns { ok: true, output, isNew, dock } or { ok: false, reason }.
// isNew is true when the output has never been in the dock (its key is absent).
export function craft(book, dock, inputIds) {
  const found = combine(book, inputIds);
  if (!found) return { ok: false, reason: "no-recipe" };
  const [a, b] = inputIds;
  const needA = inputIds.filter((id) => id === a).length;
  const needB = a === b ? 0 : 1;
  if ((dock[a] ?? 0) < needA || (a !== b && (dock[b] ?? 0) < needB)) {
    return { ok: false, reason: "insufficient" };
  }
  const isNew = !(found.output in dock);
  let next = removeItem(dock, a, needA);
  if (a !== b) next = removeItem(next, b, 1);
  next = addItem(next, found.output, 1);
  return { ok: true, output: found.output, isNew, dock: next };
}
