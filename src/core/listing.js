// Short text views of the content, so nobody has to read the data files whole. Pure: no I/O.

const pairText = ({ inputs }) => inputs.join(" + ");
const recipeText = (recipe) => `${pairText(recipe)} = ${recipe.output}`;

// One line for each item, with its tags. With `recipes`, also every pair that makes it.
export function listItems({ items, recipes }, { recipes: withRecipes = false } = {}) {
  const pairs = new Map(items.map((item) => [item.id, []]));
  for (const recipe of recipes) pairs.get(recipe.output).push(pairText(recipe));
  return items.map(({ id, tags }) => {
    const makers = withRecipes && pairs.get(id).length ? ` = ${pairs.get(id).join(", ")}` : "";
    return `${id} (${tags.join(", ")})${makers}`;
  });
}

// Everything known about each of these items: what makes it, what it makes, the clashes it is in, and
// the pairs marked as making nothing. Throws on an unknown id.
export function describeItems({ items, recipes, clashes, none }, ids) {
  const known = new Map(items.map((item) => [item.id, item]));
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length) throw new Error(`Unknown item: ${unknown.join(", ")}`);
  return ids.flatMap((id) => {
    const sections = [
      ["made by", recipes.filter((r) => r.output === id).map(pairText)],
      ["makes", recipes.filter((r) => r.inputs.includes(id)).map(recipeText)],
      [
        "clashing ideas",
        clashes.filter((c) => [...c.inputs, c.output].includes(id)).map(recipeText),
      ],
      ["makes nothing", none.filter((key) => key.split("+").includes(id))],
    ];
    return [
      `${id} (${known.get(id).tags.join(", ")})`,
      ...sections
        .filter(([, list]) => list.length)
        .map(([name, list]) => `  ${name}: ${list.join(", ")}`),
    ];
  });
}
