// Workspace and dock: rendering, drag and drop, panning, keyboard play, and feedback.
import { craft } from "/core/combine.js";
import { CAP, SAVE_KEY, toSave } from "../state.js";
import { platform } from "../platform.js";

const HALF = 56; // half of a 112 px tile
const NUDGE = 24;

export function mountBoard({ state, book, items, announce }) {
  const workspace = document.getElementById("workspace");
  const canvas = document.getElementById("canvas-layer");
  const dockTray = document.getElementById("dock-tray");
  const counter = document.getElementById("workspace-counter");
  const capNotice = document.getElementById("capacity-notice");

  let selection = null; // { kind: "dock", id } or { kind: "board", uid }
  let nextUid = 1;

  const name = (id) => items.get(id).name;
  const emoji = (id) => items.get(id).emoji;
  const save = () => platform.save(SAVE_KEY, toSave(state));
  const uid = () => `u${nextUid++}`;
  for (const t of state.board) {
    const n = Number(t.uid.slice(1));
    if (Number.isFinite(n) && n >= nextUid) nextUid = n + 1;
  }

  // ---------- rendering ----------

  function setTileContent(el, id) {
    el.innerHTML = "";
    const e = document.createElement("span");
    e.className = "emoji";
    e.setAttribute("aria-hidden", "true");
    e.textContent = emoji(id);
    const n = document.createElement("span");
    n.className = "name";
    n.textContent = name(id);
    el.append(e, n);
  }

  function renderDock() {
    dockTray.innerHTML = "";
    for (const [id, count] of Object.entries(state.dock)) {
      const tile = document.createElement("div");
      tile.className = "tile dock-tile";
      tile.setAttribute("role", "button");
      tile.tabIndex = 0;
      tile.dataset.item = id;
      tile.setAttribute("aria-disabled", String(count === 0));
      tile.setAttribute("aria-label", `${name(id)}, ${count} remaining`);
      setTileContent(tile, id);
      const badge = document.createElement("span");
      badge.className = "dock-count";
      badge.setAttribute("aria-hidden", "true");
      badge.textContent = `×${count}`;
      tile.append(badge);
      if (selection?.kind === "dock" && selection.id === id) tile.classList.add("is-selected");
      wireDockTile(tile);
      dockTray.append(tile);
    }
  }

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
    setTileContent(el, t.item);
    placeTile(el, t);
    if (selection?.kind === "board" && selection.uid === t.uid) el.classList.add("is-selected");
    wireBoardTile(el);
    return el;
  }

  function renderBoard() {
    canvas.innerHTML = "";
    for (const t of state.board) canvas.append(createBoardTile(t));
    applyPan();
    updateCounter();
  }

  function updateCounter() {
    counter.textContent = `${state.board.length} / ${CAP}`;
    capNotice.hidden = state.board.length < CAP;
  }

  function applyPan() {
    canvas.style.transform = `translate(${state.pan.x}px, ${state.pan.y}px)`;
    workspace.style.backgroundPosition = `${state.pan.x}px ${state.pan.y}px`;
  }

  // ---------- helpers ----------

  const boardItem = (u) => state.board.find((t) => t.uid === u);
  const boardEl = (u) => canvas.querySelector(`.ws-tile[data-uid="${u}"]`);

  function clearSelection() {
    if (!selection) return;
    selection = null;
    renderDock();
    canvas.querySelectorAll(".is-selected").forEach((el) => el.classList.remove("is-selected"));
  }

  function worldFromPoint(clientX, clientY) {
    const r = workspace.getBoundingClientRect();
    return { x: clientX - r.left - state.pan.x - HALF, y: clientY - r.top - state.pan.y - HALF };
  }

  function insideWorkspace(clientX, clientY) {
    const r = workspace.getBoundingClientRect();
    return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  }

  // The workspace tile under a point, ignoring the tile being dragged.
  function targetAt(clientX, clientY, exclude) {
    for (const el of document.elementsFromPoint(clientX, clientY)) {
      if (el !== exclude && el.classList?.contains("ws-tile")) return el;
    }
    return null;
  }

  // ---------- feedback ----------

  function failFeedback(target) {
    target.classList.add("is-failing");
    const label = document.createElement("span");
    label.className = "label label-fail";
    label.textContent = "✕ Can't combine";
    target.append(label);
    setTimeout(() => {
      target.classList.remove("is-failing");
      label.remove();
    }, 1000);
  }

  function newFeedback(el) {
    el.classList.add("is-new");
    const label = document.createElement("span");
    label.className = "label label-new";
    label.textContent = "✨ New discovery";
    el.append(label);
    setTimeout(() => {
      el.classList.remove("is-new");
      label.remove();
    }, 1800);
  }

  function showCapacity() {
    capNotice.hidden = false;
    setTimeout(() => {
      capNotice.hidden = state.board.length < CAP;
    }, 1500);
  }

  // ---------- crafting ----------

  // Crafts aId with the item on target. sourceUid, when given, is a board tile that is used up too.
  // Returns true on success. On failure the target flashes and nothing changes.
  function tryCraft(aId, target, sourceUid, keyboard = false) {
    const bId = target.dataset.item;
    const result = craft(book, state.dock, [aId, bId]);
    if (!result.ok) {
      failFeedback(target);
      announce(
        result.reason === "insufficient"
          ? `Not enough ${name(aId)} or ${name(bId)} to combine.`
          : `Can't combine ${name(aId)} and ${name(bId)}.`,
      );
      return false;
    }
    const x = boardItem(target.dataset.uid).x;
    const y = boardItem(target.dataset.uid).y;
    state.dock = result.dock;
    state.board = state.board.filter(
      (t) => t.uid !== target.dataset.uid && (sourceUid === undefined || t.uid !== sourceUid),
    );
    const placed = { uid: uid(), item: result.output, x, y };
    state.board.push(placed);
    renderDock();
    renderBoard();
    const el = boardEl(placed.uid);
    if (result.isNew) {
      newFeedback(el);
      announce(`New discovery: ${name(result.output)}.`);
    } else {
      announce(`Made ${name(result.output)}.`);
    }
    if (keyboard) el.focus();
    save();
    return true;
  }

  function placeFromDock(id, x, y) {
    if (state.board.length >= CAP) {
      showCapacity();
      announce("Workspace full. Remove or combine items first.");
      return false;
    }
    const t = { uid: uid(), item: id, x, y };
    state.board.push(t);
    canvas.append(createBoardTile(t));
    updateCounter();
    save();
    return true;
  }

  // ---------- pointer: board tiles ----------

  function wireBoardTile(el) {
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      clearSelection();
      const t = boardItem(el.dataset.uid);
      const sx = e.clientX;
      const sy = e.clientY;
      const ox = t.x;
      const oy = t.y;
      el.classList.add("is-dragging");
      let hover = null;

      const move = (ev) => {
        t.x = ox + (ev.clientX - sx);
        t.y = oy + (ev.clientY - sy);
        placeTile(el, t);
        const target = targetAt(ev.clientX, ev.clientY, el);
        if (hover && hover !== target) hover.classList.remove("is-drop-target");
        hover = target;
        if (target) target.classList.add("is-drop-target");
      };
      const up = (ev) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        el.classList.remove("is-dragging");
        if (hover) hover.classList.remove("is-drop-target");
        const target = targetAt(ev.clientX, ev.clientY, el);
        if (target) {
          if (!tryCraft(t.item, target, t.uid)) {
            t.x = ox;
            t.y = oy;
            placeTile(el, t);
            save();
          }
        } else {
          save();
        }
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });

    el.addEventListener("keydown", (e) => onBoardKey(e, el));
  }

  // ---------- pointer: dock tiles ----------

  function wireDockTile(el) {
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || el.getAttribute("aria-disabled") === "true") return;
      e.preventDefault();
      clearSelection();
      const id = el.dataset.item;
      const ghost = document.createElement("div");
      ghost.className = "tile ghost";
      setTileContent(ghost, id);
      ghost.style.left = `${e.clientX - HALF}px`;
      ghost.style.top = `${e.clientY - HALF}px`;
      document.body.append(ghost);
      let hover = null;

      const move = (ev) => {
        ghost.style.left = `${ev.clientX - HALF}px`;
        ghost.style.top = `${ev.clientY - HALF}px`;
        const target = targetAt(ev.clientX, ev.clientY, null);
        if (hover && hover !== target) hover.classList.remove("is-drop-target");
        hover = target;
        if (target) target.classList.add("is-drop-target");
      };
      const up = (ev) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        ghost.remove();
        if (hover) hover.classList.remove("is-drop-target");
        const target = targetAt(ev.clientX, ev.clientY, null);
        if (target) {
          tryCraft(id, target);
        } else if (insideWorkspace(ev.clientX, ev.clientY)) {
          const p = worldFromPoint(ev.clientX, ev.clientY);
          placeFromDock(id, p.x, p.y);
        }
        // Dropped on the dock or outside: nothing happens and no counts change.
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });

    el.addEventListener("keydown", (e) => onDockKey(e, el));
  }

  // ---------- pointer: panning ----------

  workspace.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest(".ws-tile, .counter, .capacity")) return;
    e.preventDefault();
    clearSelection();
    const sx = e.clientX - state.pan.x;
    const sy = e.clientY - state.pan.y;
    workspace.classList.add("is-panning");
    const move = (ev) => {
      state.pan.x = ev.clientX - sx;
      state.pan.y = ev.clientY - sy;
      applyPan();
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      workspace.classList.remove("is-panning");
      save();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });

  // ---------- keyboard ----------

  function selectDock(el) {
    selection = { kind: "dock", id: el.dataset.item };
    renderDock();
    announce(
      `${name(el.dataset.item)} selected. Press Enter on an element to combine, or Enter on the workspace to place a copy.`,
    );
  }

  function onDockKey(e, el) {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (el.getAttribute("aria-disabled") === "true") return;
    if (selection?.kind === "dock" && selection.id === el.dataset.item) {
      clearSelection();
      announce("Selection cleared.");
    } else {
      selectDock(el);
    }
  }

  function onBoardKey(e, el) {
    const t = boardItem(el.dataset.uid);
    if (e.key === "Escape") {
      clearSelection();
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!selection) {
        selection = { kind: "board", uid: t.uid };
        renderBoard();
        announce(
          `${name(t.item)} selected. Use arrow keys to move, or Enter on another item to combine.`,
        );
        return;
      }
      if (selection.kind === "board" && selection.uid === t.uid) {
        clearSelection();
        renderBoard();
        return;
      }
      const sel = selection;
      clearSelection();
      if (sel.kind === "dock") {
        tryCraft(sel.id, el, undefined, true);
      } else {
        tryCraft(boardItem(sel.uid).item, el, sel.uid, true);
      }
      return;
    }
    if (selection?.kind === "board" && selection.uid === t.uid && e.key.startsWith("Arrow")) {
      e.preventDefault();
      if (e.key === "ArrowLeft") t.x -= NUDGE;
      if (e.key === "ArrowRight") t.x += NUDGE;
      if (e.key === "ArrowUp") t.y -= NUDGE;
      if (e.key === "ArrowDown") t.y += NUDGE;
      placeTile(el, t);
      save();
    }
  }

  // Enter on the workspace places the selected dock item at the centre of the view.
  workspace.addEventListener("keydown", (e) => {
    if (e.target !== workspace || (e.key !== "Enter" && e.key !== " ")) return;
    if (selection?.kind !== "dock") return;
    e.preventDefault();
    const r = workspace.getBoundingClientRect();
    const p = worldFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    placeFromDock(selection.id, p.x, p.y);
    clearSelection();
  });

  // ---------- start ----------

  renderDock();
  renderBoard();
}
