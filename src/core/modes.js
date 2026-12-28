// Game modes and depth (ADR 0004, ADR 0007). Pure: no I/O.

export const MODES = ["normal", "hardcore"];

// Returns a Map from item id to depth. Items tagged `source` are 0. Any other item is one more than
// the deeper input of its first recipe. Throws when an item cannot be reached from the sources.
export function computeDepths(items, book) {
  const firstRecipe = new Map();
  for (const recipe of book.values()) {
    if (!firstRecipe.has(recipe.output)) firstRecipe.set(recipe.output, recipe);
  }
  const depths = new Map();
  const visit = (id, path) => {
    if (depths.has(id)) return depths.get(id);
    let depth = 0;
    if (!items.get(id).tags.includes("source")) {
      const recipe = firstRecipe.get(id);
      if (!recipe || path.includes(id)) throw new Error(`item ${id} cannot be made from sources`);
      depth = 1 + Math.max(...recipe.inputs.map((input) => visit(input, [...path, id])));
    }
    depths.set(id, depth);
    return depth;
  };
  for (const id of items.keys()) visit(id, []);
  return depths;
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
