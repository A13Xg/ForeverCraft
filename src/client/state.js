// Game state for the slice: mode, dock, workspace items, and pan. Save schema 1 (docs/SAVE_FORMAT.md).

const MODES = ["normal", "hardcore"];

export const SAVE_KEY = "fc.save";
export const CAP = 100;

// The starting items are unlimited in both modes, so their stored count is only a marker.
export function freshState(start, mode = "normal") {
  const dock = Object.fromEntries(start.items.map((id) => [id, 1]));
  return { mode, dock, board: [], fresh: [], pan: { x: 0, y: 0 } };
}

const isCount = (n) => Number.isInteger(n) && n >= 0;
const isNumber = (n) => typeof n === "number" && Number.isFinite(n);

// Returns a valid state built from a saved payload, or null when the payload must be rejected.
// Items that no longer exist are dropped and listed in `dropped` (docs/SAVE_FORMAT.md §4).
export function parseSave(raw, items) {
  if (!raw || typeof raw !== "object" || raw.schema !== 1) return null;
  // Saves from before modes existed have no mode; they continue as Normal.
  const { inventory, workspace, mode = "normal" } = raw;
  if (!MODES.includes(mode)) return null;
  if (!inventory || typeof inventory !== "object" || Array.isArray(inventory)) return null;
  const dropped = new Set();
  const dock = {};
  for (const [id, count] of Object.entries(inventory)) {
    if (!isCount(count)) return null;
    if (items.has(id)) dock[id] = count;
    else dropped.add(id);
  }
  const saved = workspace?.items;
  if (!Array.isArray(saved) || saved.length > CAP) return null;
  const board = [];
  const uids = new Set();
  for (const t of saved) {
    if (!t || typeof t.uid !== "string" || uids.has(t.uid)) return null;
    if (typeof t.item !== "string" || !isNumber(t.x) || !isNumber(t.y)) return null;
    uids.add(t.uid);
    if (items.has(t.item)) board.push({ uid: t.uid, item: t.item, x: t.x, y: t.y });
    else dropped.add(t.item);
  }
  const view = workspace.view ?? { x: 0, y: 0 };
  if (!isNumber(view.x) || !isNumber(view.y)) return null;
  // Only a mark on new elements, so a save without it, or with a broken one, is fine.
  const fresh = (Array.isArray(raw.fresh) ? raw.fresh : []).filter((id) => Object.hasOwn(dock, id));
  return { mode, dock, board, fresh, pan: { x: view.x, y: view.y }, dropped: [...dropped] };
}

// The payload written to storage. Matches docs/SAVE_FORMAT.md §3.
export function toSave(state) {
  return {
    schema: 1,
    mode: state.mode,
    saved: new Date().toISOString(),
    inventory: state.dock,
    fresh: state.fresh,
    workspace: {
      items: state.board.map((t) => ({ uid: t.uid, item: t.item, x: t.x, y: t.y })),
      view: { x: state.pan.x, y: state.pan.y },
    },
  };
}
