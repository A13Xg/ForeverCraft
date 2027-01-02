// The pop-up about one element: what it is, and the recipes the player knows for it (FR-17).
import { colorsOf } from "./effects.js";
import { animate, make } from "./tile.js";

export function mountItemInfo({ state, book, items }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("item-dialog");

  const isFound = (id) => Object.hasOwn(state.dock, id);
  const name = (id) => items.get(id).name;

  // Fills a folded section, closed each time.
  function fold(id, summary, lines) {
    $(id).open = false;
    $(`${id}-summary`).textContent = summary;
    $(`${id}-list`).replaceChildren(...lines.map((line) => make("li", "", line)));
  }

  // Opens the pop-up. It grows out of `from`, the tile or card that was pressed.
  return function show(id, from) {
    const item = items.get(id);
    $("item-emoji").textContent = item.emoji;
    dialog.style.setProperty("--glow", `rgb(${colorsOf(item.emoji)[0]} / 0.26)`);
    $("item-name").textContent = item.name;
    $("item-tags").textContent = item.tags.join(" · ");
    $("item-description").textContent = item.description ?? "";
    $("item-origin").hidden = item.origin !== "generated";

    const all = [...book.values()];
    const makers = all.filter((r) => r.output === id);
    const known = makers.filter((r) => r.inputs.every(isFound));
    const left = makers.length - known.length;
    const isSource = item.tags.includes("source");
    fold("item-makers", isSource ? "Starting element" : "How to make it", [
      makers.length || !isSource
        ? `${known.length} found, ${left} still undiscovered`
        : "You have it from the start",
      ...known.map((r) => r.inputs.map(name).join(" + ")),
    ]);
    const uses = all.filter((r) => r.inputs.includes(id) && [...r.inputs, r.output].every(isFound));
    fold("item-uses", "What it makes", [
      `${uses.length} found`,
      ...uses.map((r) => `${r.inputs.map(name).join(" + ")} = ${name(r.output)}`),
    ]);

    dialog.showModal();
    const start = from.getBoundingClientRect();
    const end = dialog.getBoundingClientRect();
    const x = start.left + start.width / 2 - (end.left + end.width / 2);
    const y = start.top + start.height / 2 - (end.top + end.height / 2);
    animate(
      dialog,
      {
        transform: [`translate(${x}px, ${y}px) scale(${start.width / end.width})`, "none"],
        opacity: [0, 1],
      },
      { duration: 260, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.15)" },
    );
    animate(
      $("item-emoji"),
      { transform: ["scale(0.4) rotate(-12deg)", "scale(1.15) rotate(4deg)", "none"] },
      { duration: 480, easing: "ease-out" },
    );
  };
}
