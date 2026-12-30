// Game modes and depth (ADR 0004, ADR 0007). Pure: no I/O.

export const MODES = ["normal", "hardcore"];

// Returns a Map from item id to depth. Items tagged `source` are 0. Any other item is one more than
// the deeper input of its first recipe that does not lead back to itself. Throws when an item cannot be
// reached from the sources.
export function computeDepths(items, book) {
  const recipesFor = new Map();
  for (const recipe of book.values()) {
    recipesFor.set(recipe.output, [...(recipesFor.get(recipe.output) ?? []), recipe]);
  }
  const depths = new Map();
  // Returns null when every recipe leads back to an item already on the path.
  const visit = (id, path) => {
    if (depths.has(id)) return depths.get(id);
    if (items.get(id).tags.includes("source")) {
      depths.set(id, 0);
      return 0;
    }
    if (path.includes(id)) return null;
    for (const { inputs } of recipesFor.get(id) ?? []) {
      const below = inputs.map((input) => visit(input, [...path, id]));
      if (below.includes(null)) continue;
      depths.set(id, 1 + Math.max(...below));
      return depths.get(id);
    }
    return null;
  };
  for (const id of items.keys()) {
    if (visit(id, []) === null) throw new Error(`item ${id} cannot be made from sources`);
  }
  return depths;
}

// How many more copies of an item can be placed or used. Every copy on the workspace holds one of the
// player's count, so a limited item runs out as copies are placed (ADR 0008).
export function countFree(dock, board, id, rules) {
  if (rules.isUnlimited(id)) return Infinity;
  const placed = board.filter((t) => t.item === id).length;
  return Math.max(0, (dock[id] ?? 0) - placed);
}

// The count rules for a mode.
// Normal: everything is unlimited. Hardcore: only depth 0 is; a craft yields 10 at depth 1, 9 at
// depth 2, and so on, down to 1.
export function rulesFor(mode, depths) {
  return {
    isUnlimited: (id) => mode === "normal" || depths.get(id) === 0,
    yieldOf: (id) => Math.max(1, 11 - depths.get(id)),
  };
}
