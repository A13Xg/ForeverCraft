// Recipe loading and validation. Pure: no I/O.
import { pairKey } from "./resolver.js";

// Validates recipe records against an item index (from loadItems).
// Returns a Map from pairKey to recipe. Throws on unknown items, duplicate pairs,
// and inputs that are not exactly two sorted ids.
export function loadRecipes(json, items) {
  if (!Array.isArray(json)) throw new Error("recipes must be an array");
  const book = new Map();
  for (const recipe of json) {
    if (!recipe || !Array.isArray(recipe.inputs) || recipe.inputs.length !== 2) {
      throw new Error(`recipe ${recipe?.id} must have exactly two inputs`);
    }
    for (const id of [...recipe.inputs, recipe.output]) {
      if (!items.has(id)) throw new Error(`recipe ${recipe.id} references unknown item: ${id}`);
    }
    const [a, b] = recipe.inputs;
    if (a > b) throw new Error(`recipe ${recipe.id} inputs must be sorted`);
    const key = pairKey(recipe.inputs);
    if (book.has(key)) throw new Error(`duplicate recipe for pair ${key}`);
    book.set(key, recipe);
  }
  return book;
}
