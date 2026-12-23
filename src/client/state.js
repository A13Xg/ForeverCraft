// Game state for the slice: dock counts, workspace items, and pan. Save schema 1 (docs/SAVE_FORMAT.md).

export const SAVE_KEY = "fc.save";
export const CAP = 100;

export function freshState(startDock) {
  return { dock: { ...startDock.inventory }, board: [], pan: { x: 0, y: 0 } };
}

const isCount = (n) => Number.isInteger(n) && n >= 0;
const isNumber = (n) => typeof n === "number" && Number.isFinite(n);

// Returns a valid state built from a saved payload, or null when the payload must be rejected.
export function parseSave(raw, items) {
  if (!raw || typeof raw !== "object" || raw.schema !== 1) return null;
  const { inventory, workspace, saved } = raw;
  if (!inventory || typeof inventory !== "object") return null;
  for (const [id, count] of Object.entries(inventory)) {
    if (!items.has(id) || !isCount(count)) return null;
  }
  const board = workspace?.items;
  if (!Array.isArray(board) || board.length > CAP) return null;
  const uids = new Set();
  for (const t of board) {
    if (!t || typeof t.uid !== "string" || uids.has(t.uid)) return null;
    if (!items.has(t.item) || !isNumber(t.x) || !isNumber(t.y)) return null;
    uids.add(t.uid);
  }
  const view = workspace.view ?? { x: 0, y: 0 };
  if (!isNumber(view.x) || !isNumber(view.y)) return null;
  return {
    dock: { ...inventory },
    board: board.map((t) => ({ uid: t.uid, item: t.item, x: t.x, y: t.y })),
    pan: { x: view.x, y: view.y },
    saved,
  };
}

// The payload written to storage. Matches docs/SAVE_FORMAT.md §3.
export function toSave(state) {
  return {
    schema: 1,
    saved: new Date().toISOString(),
    inventory: state.dock,
    workspace: {
      items: state.board.map((t) => ({ uid: t.uid, item: t.item, x: t.x, y: t.y })),
      view: { x: state.pan.x, y: state.pan.y },
    },
  };
}
