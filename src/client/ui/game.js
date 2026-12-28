// The game screen: workspace tiles, drag and drop, panning, keyboard play, and feedback.
import { craft } from "/core/combine.js";
import { rulesFor } from "/core/modes.js";
import { CAP, SAVE_KEY, toSave } from "../state.js";
import { platform } from "../platform.js";
import { mountDock } from "./dock.js";
import { mountDiscoveries } from "./discoveries.js";
import { setTileContent, trackPointer } from "./tile.js";

const TILE = 112;
const HALF = TILE / 2;
const NUDGE = 24;
const CLICK_SLOP = 4; // px of movement that still counts as a click

export function mountGame({ state, book, items, depths, announce, newState }) {
  const $ = (id) => document.getElementById(id);
  const workspace = $("workspace");
  const canvas = $("canvas-layer");
  const dockEl = $("dock");
  const counter = $("workspace-counter");
  const capNotice = $("capacity-notice");
  const emptyHint = $("empty-hint");
  const clearButton = $("clear-button");
  const banner = $("banner");
  const newGameDialog = $("new-game-dialog");
  const newGameForm = $("new-game-form");

  let selection = null; // { kind: "dock", id } or { kind: "board", uid }
  let bannerDismissed = false;
  const flashTimers = new WeakMap();

  const name = (id) => items.get(id).name;
  const getRules = () => rulesFor(state.mode, depths);
  const save = () => {
    $("save-notice").hidden = platform.save(SAVE_KEY, toSave(state));
  };

  let nextUid = 1;
  for (const t of state.board) {
    const n = Number(t.uid.slice(1));
    if (Number.isInteger(n) && n >= nextUid) nextUid = n + 1;
  }
  const uid = () => `u${nextUid++}`;

  const discoveries = mountDiscoveries({ state, book, items });
  const dock = mountDock({
    state,
    items,
    getRules,
    getSelectedId: () => (selection?.kind === "dock" ? selection.id : null),
    onPointerDown: onDockPointerDown,
    onKeyDown: onDockKey,
    onQuickPlace: placeInView,
  });

  // ---------- rendering ----------

  const boardItem = (u) => state.board.find((t) => t.uid === u);
  const boardEl = (u) => canvas.querySelector(`.ws-tile[data-uid="${CSS.escape(u)}"]`);

  function placeTile(el, t) {
    el.style.left = `${t.x}px`;
    el.style.top = `${t.y}px`;
  }

  function createBoardTile(t) {
    const el = document.createElement("article");
    el.className = "tile ws-tile";
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    el.dataset.uid = t.uid;
    el.dataset.item = t.item;
    el.setAttribute("aria-label", `${name(t.item)} on workspace`);
    setTileContent(el, items.get(t.item));
    placeTile(el, t);
    el.addEventListener("pointerdown", (e) => onBoardPointerDown(e, el));
    el.addEventListener("keydown", (e) => onBoardKey(e, el));
    return el;
  }

  // Adds and removes only the tiles that changed, so focus and animations survive.
  function renderBoard() {
    const live = new Set(state.board.map((t) => t.uid));
    for (const el of canvas.querySelectorAll(".ws-tile")) {
      if (!live.has(el.dataset.uid)) el.remove();
    }
    for (const t of state.board) {
      if (!boardEl(t.uid)) canvas.append(createBoardTile(t));
    }
    counter.textContent = `${state.board.length} / ${CAP}`;
    capNotice.hidden = state.board.length < CAP;
    emptyHint.hidden = state.board.length > 0;
    clearButton.disabled = state.board.length === 0;
  }

  function renderBanner() {
    const show = discoveries.isComplete() && !bannerDismissed;
    if (show && banner.hidden) announce($("banner-text").textContent);
    banner.hidden = !show;
  }

  function renderAll() {
    $("mode-label").hidden = state.mode !== "hardcore";
    dock.render();
    renderBoard();
    applyPan();
    discoveries.render();
    renderBanner();
  }

  function applyPan() {
    canvas.style.transform = `translate(${state.pan.x}px, ${state.pan.y}px)`;
    workspace.style.backgroundPosition = `${state.pan.x}px ${state.pan.y}px`;
  }

  function select(next) {
    selection = next;
    dock.render();
    for (const el of canvas.querySelectorAll(".ws-tile")) {
      el.classList.toggle("is-selected", next?.kind === "board" && next.uid === el.dataset.uid);
    }
  }

  // ---------- geometry ----------

  function worldFromPoint(clientX, clientY) {
    const r = workspace.getBoundingClientRect();
    return { x: clientX - r.left - state.pan.x - HALF, y: clientY - r.top - state.pan.y - HALF };
  }

  function isInside(el, { clientX, clientY }) {
    const r = el.getBoundingClientRect();
    return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  }

  // The workspace tile under a point, ignoring the tile being dragged.
  function targetAt({ clientX, clientY }, exclude) {
    return (
      document
        .elementsFromPoint(clientX, clientY)
        .map((el) => el.closest(".ws-tile"))
        .find((el) => el && el !== exclude) ?? null
    );
  }

  // Highlights the current drop target while a tile is dragged.
  function createHover() {
    let hovered = null;
    return (next) => {
      if (hovered !== next) hovered?.classList.remove("is-drop-target");
      hovered = next;
      hovered?.classList.add("is-drop-target");
    };
  }

  // The free spot nearest the centre of the view, on a grid of tile-sized cells.
  function freeSpot() {
    const r = workspace.getBoundingClientRect();
    const centre = worldFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const step = TILE + 16;
    const cols = Math.max(0, Math.floor((r.width / 2 - HALF) / step));
    const rows = Math.max(0, Math.floor((r.height / 2 - HALF) / step));
    const spots = [];
    for (let i = -cols; i <= cols; i++) {
      for (let j = -rows; j <= rows; j++) spots.push({ dx: i * step, dy: j * step });
    }
    spots.sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
    const isFree = ({ dx, dy }) =>
      state.board.every(
        (t) => Math.abs(t.x - centre.x - dx) >= TILE || Math.abs(t.y - centre.y - dy) >= TILE,
      );
    const { dx, dy } = spots.find(isFree) ?? spots[0];
    return { x: centre.x + dx, y: centre.y + dy };
  }

  // ---------- feedback ----------

  function flash(el, className, labelClass, text, ms) {
    clearTimeout(flashTimers.get(el));
    el.querySelector(".label")?.remove();
    const label = document.createElement("span");
    label.className = `label ${labelClass}`;
    label.textContent = text;
    el.append(label);
    el.classList.add(className);
    const timer = setTimeout(() => {
      el.classList.remove(className);
      label.remove();
    }, ms);
    flashTimers.set(el, timer);
  }

  function showCapacity() {
    capNotice.classList.remove("is-nudged");
    void capNotice.offsetWidth; // restart the animation
    capNotice.classList.add("is-nudged");
    announce("Workspace full. Remove or combine items first.");
  }

  // ---------- actions ----------

  // Crafts aId with the item on target. sourceUid, when given, is a board tile that is used up too.
  // Returns true on success. On failure the target flashes and nothing changes.
  function tryCraft(aId, target, { sourceUid, keyboard = false } = {}) {
    const bId = target.dataset.item;
    const result = craft(book, state.dock, [aId, bId], getRules());
    if (!result.ok) {
      const isShort = result.reason === "insufficient";
      const label = isShort ? `✕ Not enough ${name(result.short)}` : "✕ Can't combine";
      flash(target, "is-failing", "label-fail", label, 1000);
      announce(
        isShort
          ? `Not enough ${name(result.short)} to combine.`
          : `Can't combine ${name(aId)} and ${name(bId)}.`,
      );
      return false;
    }
    const { uid: targetUid, x, y } = boardItem(target.dataset.uid);
    const placed = { uid: uid(), item: result.output, x, y };
    state.dock = result.dock;
    state.board = state.board.filter((t) => t.uid !== targetUid && t.uid !== sourceUid);
    state.board.push(placed);
    announce(
      result.isNew ? `New discovery: ${name(result.output)}.` : `Made ${name(result.output)}.`,
    );
    renderAll();
    const el = boardEl(placed.uid);
    if (result.isNew) {
      flash(el, "is-new", "label-new", "✨ New discovery", 1800);
      dock.reveal(result.output);
    } else {
      el.classList.add("is-made");
    }
    if (keyboard) el.focus();
    save();
    return true;
  }

  function placeFromDock(id, { x, y }) {
    if (state.board.length >= CAP) {
      showCapacity();
      return false;
    }
    state.board.push({ uid: uid(), item: id, x, y });
    renderBoard();
    save();
    return true;
  }

  function placeInView(id) {
    if (placeFromDock(id, freeSpot())) announce(`${name(id)} placed on the workspace.`);
  }

  // Workspace tiles are copies, so putting one away never changes a count.
  function removeFromBoard(u) {
    const { item } = boardItem(u);
    state.board = state.board.filter((t) => t.uid !== u);
    if (selection?.uid === u) select(null);
    renderBoard();
    announce(`${name(item)} put away.`);
    save();
  }

  function clearBoard() {
    state.board = [];
    select(null);
    renderBoard();
    announce("Workspace cleared.");
    save();
    workspace.focus();
  }

  // Centres the view on the tiles, or on the origin when there are none.
  function recentre() {
    const xs = state.board.map((t) => t.x);
    const ys = state.board.map((t) => t.y);
    const r = workspace.getBoundingClientRect();
    state.pan =
      state.board.length === 0
        ? { x: 0, y: 0 }
        : {
            x: Math.round(r.width / 2 - HALF - (Math.min(...xs) + Math.max(...xs)) / 2),
            y: Math.round(r.height / 2 - HALF - (Math.min(...ys) + Math.max(...ys)) / 2),
          };
    applyPan();
    save();
  }

  function startNewGame() {
    Object.assign(state, newState(newGameForm.elements.mode.value));
    selection = null;
    bannerDismissed = false;
    dock.clearSearch();
    renderAll();
    save();
    announce("New game started.");
  }

  // ---------- pointer ----------

  function onBoardPointerDown(e, el) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    el.focus({ preventScroll: true });
    select(null);
    const t = boardItem(el.dataset.uid);
    const origin = { x: t.x, y: t.y };
    const hover = createHover();
    el.classList.add("is-dragging");

    const snapBack = () => {
      Object.assign(t, origin);
      el.classList.add("is-returning");
      placeTile(el, t);
      setTimeout(() => el.classList.remove("is-returning"), 200);
    };

    trackPointer(e, {
      onMove(ev) {
        t.x = origin.x + ev.clientX - e.clientX;
        t.y = origin.y + ev.clientY - e.clientY;
        placeTile(el, t);
        const overDock = isInside(dockEl, ev);
        dockEl.classList.toggle("is-over", overDock);
        hover(overDock ? null : targetAt(ev, el));
      },
      onEnd(ev, cancelled) {
        el.classList.remove("is-dragging");
        dockEl.classList.remove("is-over");
        hover(null);
        const moved = t.x !== origin.x || t.y !== origin.y;
        if (cancelled) return snapBack();
        if (!moved) return;
        if (isInside(dockEl, ev)) return removeFromBoard(t.uid);
        if (!isInside(workspace, ev)) return snapBack();
        const target = targetAt(ev, el);
        if (!target) return save();
        if (!tryCraft(t.item, target, { sourceUid: t.uid })) snapBack();
      },
    });
  }

  function onDockPointerDown(e, el) {
    if (e.button !== 0) return;
    e.preventDefault();
    if (el.getAttribute("aria-disabled") === "true") return;
    select(null);
    const id = el.dataset.item;
    const hover = createHover();
    let ghost = null;

    trackPointer(e, {
      onMove(ev) {
        if (!ghost) {
          if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) <= CLICK_SLOP) return;
          ghost = document.createElement("div");
          ghost.className = "tile ghost";
          setTileContent(ghost, items.get(id));
          document.body.append(ghost);
        }
        ghost.style.left = `${ev.clientX - HALF}px`;
        ghost.style.top = `${ev.clientY - HALF}px`;
        hover(targetAt(ev));
      },
      onEnd(ev, cancelled) {
        hover(null);
        ghost?.remove();
        if (cancelled) return;
        if (!ghost) return placeInView(id);
        const target = targetAt(ev);
        if (target) tryCraft(id, target);
        else if (isInside(workspace, ev)) placeFromDock(id, worldFromPoint(ev.clientX, ev.clientY));
        // Dropped on the dock or outside: nothing happens and no counts change.
      },
    });
  }

  workspace.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest(".ws-tile, .hud, .banner")) return;
    e.preventDefault();
    workspace.focus({ preventScroll: true });
    select(null);
    const from = { ...state.pan };
    workspace.classList.add("is-panning");
    trackPointer(e, {
      onMove(ev) {
        state.pan = { x: from.x + ev.clientX - e.clientX, y: from.y + ev.clientY - e.clientY };
        applyPan();
      },
      onEnd() {
        workspace.classList.remove("is-panning");
        save();
      },
    });
  });

  // ---------- keyboard ----------

  const isActivate = (e) => e.key === "Enter" || e.key === " ";

  function onDockKey(e, el) {
    if (e.key === "Escape") return select(null);
    if (!isActivate(e)) return;
    e.preventDefault();
    if (el.getAttribute("aria-disabled") === "true") return;
    const id = el.dataset.item;
    if (selection?.kind === "dock" && selection.id === id) {
      select(null);
      announce("Selection cleared.");
      return;
    }
    select({ kind: "dock", id });
    announce(
      `${name(id)} selected. Press Enter on an element to combine, or Enter on the workspace to place a copy.`,
    );
  }

  function onBoardKey(e, el) {
    const t = boardItem(el.dataset.uid);
    if (e.key === "Escape") return select(null);
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      removeFromBoard(t.uid);
      workspace.focus();
      return;
    }
    if (isActivate(e)) {
      e.preventDefault();
      const previous = selection;
      if (!previous) {
        select({ kind: "board", uid: t.uid });
        announce(
          `${name(t.item)} selected. Use arrow keys to move, Enter on another item to combine, or Delete to put it away.`,
        );
        return;
      }
      select(null);
      if (previous.kind === "dock") {
        tryCraft(previous.id, el, { keyboard: true });
      } else if (previous.uid !== t.uid) {
        tryCraft(boardItem(previous.uid).item, el, { sourceUid: previous.uid, keyboard: true });
      }
      return;
    }
    const step = {
      ArrowLeft: [-NUDGE, 0],
      ArrowRight: [NUDGE, 0],
      ArrowUp: [0, -NUDGE],
      ArrowDown: [0, NUDGE],
    }[e.key];
    if (step && selection?.uid === t.uid) {
      e.preventDefault();
      t.x += step[0];
      t.y += step[1];
      placeTile(el, t);
      save();
    }
  }

  // Enter on the workspace places the selected dock item in view.
  workspace.addEventListener("keydown", (e) => {
    if (e.target !== workspace || !isActivate(e) || selection?.kind !== "dock") return;
    e.preventDefault();
    placeInView(selection.id);
    select(null);
  });

  // ---------- buttons ----------

  clearButton.addEventListener("click", clearBoard);
  $("recentre-button").addEventListener("click", recentre);
  for (const id of ["new-game-button", "banner-new-game"]) {
    $(id).addEventListener("click", () => {
      newGameForm.elements.mode.value = state.mode;
      newGameDialog.showModal();
    });
  }
  newGameDialog.addEventListener("close", () => {
    if (newGameDialog.returnValue === "confirm") startNewGame();
    newGameDialog.returnValue = "";
  });
  $("banner-dismiss").addEventListener("click", () => {
    bannerDismissed = true;
    banner.hidden = true;
    workspace.focus();
  });

  $("banner-text").textContent = `You found all ${items.size} elements!`;
  renderAll();
}
