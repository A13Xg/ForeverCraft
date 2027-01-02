// The dock: the items the player holds, in a drawer with search and sorting. It reports intent; game.js acts on it.
import { setTileContent } from "./tile.js";
import { mountTraySize } from "./tray-size.js";

const SORTS = {
  found: () => 0, // dock key order is discovery order
  newest: (a, b) => b.order - a.order,
  name: (a, b) => a.item.name.localeCompare(b.item.name),
  count: (a, b) => (a.count === b.count ? 0 : b.count - a.count), // Infinity - Infinity is NaN
};

// How well an item fits the search; lower is better, and null means it does not match.
function rank(item, query) {
  const has = (text) => text.toLowerCase().includes(query);
  if (item.name.toLowerCase().startsWith(query)) return 0;
  if (has(item.name)) return 1;
  if ((item.aliases ?? []).some(has)) return 2;
  return item.tags.some(has) ? 3 : null;
}

export function mountDock({
  state,
  items,
  getCount,
  getSelectedId,
  onPointerDown,
  onKeyDown,
  onQuickPlace,
  onLook,
  decorate,
}) {
  const dock = document.getElementById("dock");
  const toggle = document.getElementById("dock-toggle");
  const tray = document.getElementById("dock-tray");
  const search = document.getElementById("dock-search");
  const sort = document.getElementById("dock-sort");
  const empty = document.getElementById("dock-empty");
  const hint = document.getElementById("dock-hint");
  const countSort = sort.querySelector("[value=count]");

  const traySize = mountTraySize();

  const isNormal = () => state.mode === "normal";

  function visible() {
    const query = search.value.trim().toLowerCase();
    return Object.keys(state.dock)
      .map((id, order) => ({
        item: items.get(id),
        count: getCount(id),
        order,
        rank: rank(items.get(id), query),
      }))
      .filter((entry) => entry.rank !== null)
      .sort((a, b) => a.rank - b.rank || SORTS[sort.value](a, b));
  }

  function createTile({ item, count }) {
    const tile = document.createElement("div");
    tile.className = "tile dock-tile";
    tile.setAttribute("role", "button");
    tile.tabIndex = 0;
    tile.dataset.item = item.id;
    tile.title = item.name;
    tile.classList.toggle("has-long-word", /\S{8}/.test(item.name));
    tile.setAttribute("aria-disabled", String(count === 0));
    tile.setAttribute(
      "aria-label",
      count === Infinity ? `${item.name}, unlimited` : `${item.name}, ${count} remaining`,
    );
    tile.classList.toggle("is-selected", getSelectedId() === item.id);
    setTileContent(tile, item);
    decorate(tile, item.id);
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

  // Looking at an element: the mouse moves over it, or it is pressed or reached with Tab. A tile that only
  // appears under a resting mouse does not count, and neither does one that something is dragged over.
  const look = (e) => {
    const tile = e.target.closest(".dock-tile");
    if (tile) onLook(tile.dataset.item);
  };
  tray.addEventListener("pointerdown", look);
  tray.addEventListener("pointermove", (e) => {
    if (e.buttons === 0 && (e.movementX || e.movementY)) look(e);
  });
  tray.addEventListener("keyup", (e) => e.key === "Tab" && look(e));

  // Rebuilds the tray, keeping keyboard focus and scroll position.
  function render() {
    // Normal mode has no counts, so sorting by count means nothing there.
    countSort.hidden = countSort.disabled = isNormal();
    if (isNormal() && sort.value === "count") sort.value = "found";
    hint.textContent = isNormal()
      ? "Double-click copies a tile, right-click removes it, middle-click tells more."
      : "Copies on the workspace count. Double-click copies, right-click removes.";
    const focused = tray.contains(document.activeElement) && document.activeElement.dataset.item;
    const { scrollTop } = tray;
    const shown = visible();
    tray.replaceChildren(...shown.map(createTile));
    tray.scrollTop = scrollTop;
    empty.hidden = shown.length > 0;
    if (focused) tileFor(focused)?.focus({ preventScroll: true });
  }

  const tileFor = (id) => tray.querySelector(`[data-item="${id}"]`);

  const isOpen = () => dock.classList.contains("is-open");

  function setOpen(open) {
    dock.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    traySize.apply();
    tray.scrollTop = 0;
  }

  // Closing always clears the search, so the closed dock never hides items.
  function close() {
    search.value = "";
    setOpen(false);
    render();
  }

  toggle.addEventListener("click", () => (isOpen() ? close() : setOpen(true)));
  search.addEventListener("pointerdown", () => setOpen(true));
  search.addEventListener("input", () => {
    if (search.value) setOpen(true);
    tray.scrollTop = 0;
    render();
  });
  search.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const first = visible().find(({ count }) => count > 0);
      if (first) onQuickPlace(first.item.id);
    }
  });
  sort.addEventListener("change", () => {
    tray.scrollTop = 0;
    render();
  });
  // Typing anywhere on the game screen opens the drawer and starts a search. Escape closes it.
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
      if (!isOpen() && !search.value) return;
      if (dock.contains(document.activeElement)) document.activeElement.blur();
      close();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || !/^[\p{L}\p{N}]$/u.test(e.key)) return;
    if (e.target.closest("input, select, dialog")) return;
    setOpen(true);
    search.focus();
  });

  return {
    render,
    close,
    tileFor,
    reveal: (id) => tileFor(id)?.scrollIntoView({ block: "nearest", inline: "nearest" }),
  };
}
