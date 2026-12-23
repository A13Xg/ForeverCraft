// Pair keys and authored lookup. Pure: no I/O.

export function pairKey(ids) {
  return [...ids].sort().join("+");
}

// book: a Map from pairKey to recipe (as returned by loadRecipes).
export function resolveAuthored(book, ids) {
  const recipe = book.get(pairKey(ids));
  return recipe ? { status: "found", output: recipe.output } : { status: "unknown" };
}
