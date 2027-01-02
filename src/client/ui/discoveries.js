// The Discoveries dialog: every item, with recipes for the ones already found.
import { animate, make, setTileContent } from "./tile.js";

export function mountDiscoveries({ state, book, items, showInfo }) {
  const button = document.getElementById("discoveries-button");
  const count = document.getElementById("discoveries-count");
  const dialog = document.getElementById("discoveries-dialog");
  const summary = document.getElementById("discoveries-summary");
  const list = document.getElementById("discoveries-list");

  const isFound = (id) => Object.hasOwn(state.dock, id);
  const found = () => [...items.keys()].filter(isFound).length;

  function recipesFor(id) {
    const all = [...book.values()].filter((r) => r.output === id);
    if (all.length === 0) return ["Starting element"];
    return all
      .filter((r) => r.inputs.every(isFound))
      .map((r) => r.inputs.map((input) => items.get(input).name).join(" + "));
  }

  function createCard(item) {
    const card = document.createElement("li");
    card.className = "card";
    if (!isFound(item.id)) {
      card.classList.add("is-unknown");
      setTileContent(card, { emoji: "?", name: "Not found yet" });
      return card;
    }
    setTileContent(card, item);
    const about = item.origin === "generated" ? ["Thought up by the AI"] : [];
    for (const text of [...about, ...recipesFor(item.id)]) {
      const line = document.createElement("span");
      line.className = "card-recipe";
      line.textContent = text;
      card.append(line);
    }
    card.classList.add("is-found");
    card.dataset.item = item.id;
    const open = make("button", "card-open"); // covers the card
    open.type = "button";
    open.setAttribute("aria-label", `About ${item.name}`);
    open.addEventListener("click", () => showInfo(item.id, card));
    card.append(open);
    return card;
  }

  button.addEventListener("click", () => {
    summary.textContent = `${found()} of ${items.size} found`;
    list.replaceChildren(...[...items.values()].map(createCard));
    dialog.showModal();
  });

  return {
    render() {
      count.textContent = `${found()} / ${items.size}`;
    },
    // Lets the count jump when it goes up.
    celebrate() {
      animate(
        button,
        { transform: ["none", "scale(1.1)", "none"], borderColor: ["", "var(--primary)", ""] },
        { duration: 420, easing: "ease-out" },
      );
    },
    isComplete: () => found() === items.size,
  };
}
