// The dock: the items the player holds, with search and sorting. It reports intent; game.js acts on it.
import { setTileContent } from "./tile.js";

const SORTS = {
  found: () => 0, // dock key order is discovery order
  newest: (a, b) => b.order - a.order,
  name: (a, b) => a.item.name.localeCompare(b.item.name),
  count: (a, b) => (a.count === b.count ? 0 : b.count - a.count), // Infinity - Infinity is NaN
};

function matches(item, query) {
  return [item.name, ...(item.aliases ?? []), ...item.tags].some((text) =>
    text.toLowerCase().includes(query),
  );
}

export function mountDock({
  state,
  items,
  getRules,
  getSelectedId,
  onPointerDown,
  onKeyDown,
  onQuickPlace,
}) {
  const tray = document.getElementById("dock-tray");
  const search = document.getElementById("dock-search");
  const sort = document.getElementById("dock-sort");
  const empty = document.getElementById("dock-empty");
  const hint = document.getElementById("dock-hint");
  const countSort = sort.querySelector("[value=count]");

  const isNormal = () => state.mode === "normal";

  function visible() {
    const query = search.value.trim().toLowerCase();
    const { isUnlimited } = getRules();
    return Object.entries(state.dock)
      .map(([id, held], order) => ({
        item: items.get(id),
        count: isUnlimited(id) ? Infinity : held,
        order,
      }))
      .filter(({ item }) => matches(item, query))
      .sort(SORTS[sort.value]);
  }

  function createTile({ item, count }) {
    const tile = document.createElement("div");
    tile.className = "tile dock-tile";
    tile.setAttribute("role", "button");
    tile.tabIndex = 0;
    tile.dataset.item = item.id;
    tile.setAttribute("aria-disabled", String(count === 0));
    tile.setAttribute(
      "aria-label",
      count === Infinity ? `${item.name}, unlimited` : `${item.name}, ${count} remaining`,
    );
    tile.classList.toggle("is-selected", getSelectedId() === item.id);
    setTileContent(tile, item);
    if (count !== Infinity) {
      const badge = document.createElement("span");
      badge.className = "dock-count";
      badge.setAttribute("aria-hidden", "true");
      badge.textContent = `×${count}`;
      tile.append(badge);
    }
    tile.addEventListener("pointerdown", (e) => onPointerDown(e, tile));
    tile.addEventListener("keydown", (e) => onKeyDown(e, tile));
    return tile;
  }

  // Rebuilds the tray, keeping keyboard focus and scroll position.
  function render() {
    // Normal mode has no counts, so sorting by count means nothing there.
    countSort.hidden = countSort.disabled = isNormal();
    if (isNormal() && sort.value === "count") sort.value = "found";
    hint.textContent = isNormal()
      ? "Everything you find is unlimited."
      : "Starting elements are unlimited. A craft uses one of anything else.";
    const focused = tray.contains(document.activeElement) && document.activeElement.dataset.item;
    const scroll = tray.scrollLeft;
    const shown = visible();
    tray.replaceChildren(...shown.map(createTile));
    tray.scrollLeft = scroll;
    empty.hidden = shown.length > 0;
    if (focused) tileFor(focused)?.focus({ preventScroll: true });
  }

  const tileFor = (id) => tray.querySelector(`[data-item="${id}"]`);

  function clearSearch() {
    search.value = "";
    render();
  }

  search.addEventListener("input", () => {
    tray.scrollLeft = 0;
    render();
  });
  search.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      clearSearch();
      search.blur();
    }
    if (e.key === "Enter") {
      const first = visible().find(({ count }) => count > 0);
      if (first) onQuickPlace(first.item.id);
    }
  });
  sort.addEventListener("change", () => {
    tray.scrollLeft = 0;
    render();
  });
  // A plain mouse wheel scrolls the row sideways.
  tray.addEventListener(
    "wheel",
    (e) => {
      if (e.deltaX !== 0 || tray.scrollWidth <= tray.clientWidth) return;
      e.preventDefault();
      tray.scrollLeft += e.deltaY;
    },
    { passive: false },
  );
  // Typing anywhere on the game screen starts a search.
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !/^[\p{L}\p{N}]$/u.test(e.key)) return;
    if (e.target.closest("input, select, dialog")) return;
    search.focus();
  });

  return {
    render,
    clearSearch,
    reveal: (id) => tileFor(id)?.scrollIntoView({ block: "nearest", inline: "nearest" }),
  };
}
