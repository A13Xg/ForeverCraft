// The game screen: workspace tiles, drag and drop, panning, keyboard play, and feedback.
import { craft } from "../core/combine.js";
import { computeDepths, countFree, rulesFor } from "../core/modes.js";
import { pairKey } from "../core/resolver.js";
import { CAP, SAVE_KEY, toSave } from "../state.js";
import { platform } from "../platform.js";
import { mountDock } from "./dock.js";
import { mountDiscoveries } from "./discoveries.js";
import { createEffects } from "./effects.js";
import { createFresh } from "./fresh.js";
import { mountItemInfo } from "./item-info.js";
import { createMotion, createSway } from "./motion.js";
import { mountProgress } from "./progress.js";
import { animate, make, setTileContent, trackPointer } from "./tile.js";

const TILE = 112;
const HALF = TILE / 2;
const NUDGE = 24;
const PARTNER = { x: 84, y: -20 }; // px from a tile to the copy beside it
// How busy the tiles get at each stage of the AI, from 0 to 1.
const HEAT = { sent: 0.3, thinking: 0.55, answering: 0.85, checking: 1 };
const CLEAR_STEP = 24; // ms between two tiles that go when the workspace is cleared
const CLEAR_MOST = 420;
const STORE_AFTER = 700; // ms after a reveal until its light flies to the dock
const WORKING = [
  "Combining…",
  "Mixing…",
  "Testing…",
  "Stirring…",
  "Shaking…",
  "Heating…",
  "Tasting…",
];
const WORKING_MS = 650;
const CLICK_SLOP = 4; // px of movement that still counts as a click

export function mountGame({
  state,
  book,
  items,
  depths,
  judge,
  sounds,
  announce,
  newState,
  onLearned,
}) {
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
  const partners = new WeakMap(); // a tile being judged, to the copy shown beside it
  const thinking = new Set(); // pair keys the judge is thinking about
  const madeNothing = new Set(); // pair keys it found no answer for, so it is not asked again

  const name = (id) => items.get(id).name;
  const getRules = () => rulesFor(state.mode, depths);
  const freeCount = (id) => countFree(state.dock, state.board, id, getRules());
  const save = () => {
    $("save-notice").hidden = platform.save(SAVE_KEY, toSave(state));
  };

  const fresh = createFresh({ state, save });

  let nextUid = 1;
  for (const t of state.board) {
    const n = Number(t.uid.slice(1));
    if (Number.isInteger(n) && n >= nextUid) nextUid = n + 1;
  }
  const uid = () => `u${nextUid++}`;

  const effects = createEffects({
    getOrigin() {
      const r = workspace.getBoundingClientRect();
      return { x: r.left + state.pan.x, y: r.top + state.pan.y };
    },
  });
  const motion = createMotion({ canvas, effects, sounds, items });
  const trackProgress = mountProgress();
  const openInfo = mountItemInfo({ state, book, items });
  const showInfo = (id, from) => {
    sounds.play("open", { id });
    openInfo(id, from);
  };
  const discoveries = mountDiscoveries({ state, book, items, showInfo });
  const dock = mountDock({
    state,
    items,
    getCount: freeCount,
    getSelectedId: () => (selection?.kind === "dock" ? selection.id : null),
    onPointerDown: onDockPointerDown,
    onKeyDown: onDockKey,
    onQuickPlace: placeInView,
    onLook: fresh.see,
    decorate: fresh.decorate,
  });

  // ---------- rendering ----------

  const boardItem = (u) => state.board.find((t) => t.uid === u);
  const boardEl = (u) => canvas.querySelector(`.ws-tile[data-uid="${CSS.escape(u)}"]`);

  function placeTile(el, t) {
    el.style.left = `${t.x}px`;
    el.style.top = `${t.y}px`;
    const partner = partners.get(el);
    if (partner) placeTile(partner, beside(t));
  }

  // The small (i) on a tile. It must not start a drag or a copy. The keyboard has the same in Discoveries.
  function createInfoButton(el, id) {
    const button = make("button", "tile-info", "i");
    button.type = "button";
    button.tabIndex = -1;
    button.title = `About ${name(id)}`;
    button.addEventListener("click", () => showInfo(id, el));
    for (const type of ["pointerdown", "dblclick"]) {
      button.addEventListener(type, (e) => e.stopPropagation());
    }
    return button;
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
    fresh.decorate(el, t.item);
    el.append(createInfoButton(el, t.item));
    placeTile(el, t);
    el.addEventListener("pointerdown", (e) => onBoardPointerDown(e, el));
    el.addEventListener("dblclick", () => duplicate(el));
    el.addEventListener("keydown", (e) => onBoardKey(e, el));
    return el;
  }

  // Adds and removes only the tiles that changed, so focus and animations survive.
  function renderBoard() {
    const live = new Set(state.board.map((t) => t.uid));
    for (const el of canvas.querySelectorAll(".ws-tile")) {
      if (live.has(el.dataset.uid)) continue;
      partners.get(el)?.remove();
      el.remove();
    }
    for (const t of state.board) {
      if (!boardEl(t.uid)) canvas.append(createBoardTile(t));
    }
    counter.textContent = `${state.board.length} / ${CAP}`;
    capNotice.hidden = state.board.length < CAP;
    emptyHint.hidden = state.board.length > 0;
    clearButton.disabled = state.board.length === 0;
  }

  // Placed copies count against the dock in Hardcore, so both change together.
  function renderPlaced() {
    renderBoard();
    dock.render();
  }

  function showTotal() {
    $("banner-text").textContent = `You found all ${items.size} elements!`;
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
      if (!hovered || hovered.classList.contains("is-drop-target")) return;
      hovered.classList.add("is-drop-target");
      sounds.play("hover", { id: hovered.dataset.item });
    };
  }

  // The free spot in view nearest to a tile, or to the centre, on a grid of tile-sized cells.
  function freeSpot(near) {
    const r = workspace.getBoundingClientRect();
    const middle = worldFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const centre = near ?? middle;
    const step = TILE + 16;
    const cols = Math.ceil(r.width / step);
    const rows = Math.ceil(r.height / step);
    const isInView = ({ dx, dy }) =>
      Math.abs(centre.x + dx - middle.x) <= r.width / 2 - HALF &&
      Math.abs(centre.y + dy - middle.y) <= r.height / 2 - HALF;
    const spots = [];
    for (let i = -cols; i <= cols; i++) {
      for (let j = -rows; j <= rows; j++) spots.push({ dx: i * step, dy: j * step });
    }
    spots.sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
    const isFree = ({ dx, dy }) =>
      state.board.every(
        (t) => Math.abs(t.x - centre.x - dx) >= TILE || Math.abs(t.y - centre.y - dy) >= TILE,
      );
    const { dx, dy } = spots.find((s) => isInView(s) && isFree(s)) ?? { dx: NUDGE, dy: NUDGE };
    return { x: centre.x + dx, y: centre.y + dy };
  }

  // ---------- feedback ----------

  function addLabel(el, className, text) {
    const label = make("span", `label ${className}`, text);
    el.append(label);
    return label;
  }

  // Ends the flash on a tile, if there is one.
  function endFlash(el) {
    clearTimeout(flashTimers.get(el));
    el.querySelector(".label:not(.label-judge)")?.remove();
    el.classList.remove("is-failing", "is-new", "is-unsure");
  }

  // Marks a tile for a moment, with a label when there is `text`.
  function flash(el, className, ms, labelClass, text) {
    endFlash(el);
    void el.offsetWidth; // restart the animation
    if (text) addLabel(el, labelClass, text);
    el.classList.add(className);
    flashTimers.set(
      el,
      setTimeout(() => endFlash(el), ms),
    );
  }

  function showFailure(el, text) {
    flash(el, "is-failing", 1000, "label-fail", `✕ ${text}`);
  }

  // The judge cannot say now whether two items combine. That is not the player's mistake, so the tiles only
  // get an amber border for a moment. The lights say what is wrong.
  function showUnsure(tiles, pair) {
    for (const el of tiles) if (el.isConnected) flash(el, "is-unsure", 900);
    sounds.play("unsure");
    announce(`${pair} do not combine right now.`);
  }

  // Shows an item from the dock beside the tile it was dropped on. It is only decoration.
  function showPartner(target, id) {
    const copy = document.createElement("div");
    copy.className = "tile partner";
    copy.setAttribute("aria-hidden", "true");
    setTileContent(copy, items.get(id));
    target.before(copy);
    partners.set(target, copy);
    placeTile(target, boardItem(target.dataset.uid));
    return copy;
  }

  function showCapacity() {
    capNotice.classList.remove("is-nudged");
    void capNotice.offsetWidth; // restart the animation
    capNotice.classList.add("is-nudged");
    announce("Workspace full. Remove or combine items first.");
  }

  // ---------- actions ----------

  // The tiles of a craft: the target, and the board tile dropped on it, if it was one.
  const tilesOf = (target, sourceUid) => (sourceUid ? [target, boardEl(sourceUid)] : [target]);

  // Crafts aId with the item on target. sourceUid, when given, is a board tile that is used up too.
  // Returns true on success. On failure the target flashes and nothing changes.
  // `found` is the kind of answer, when the AI judge has only just given one. `from` is the place where an
  // item from the dock was dropped.
  function tryCraft(aId, target, { sourceUid, keyboard = false, found, from } = {}) {
    const bId = target.dataset.item;
    const result =
      sourceUid || freeCount(aId) > 0
        ? craft(book, state.dock, [aId, bId], getRules())
        : { ok: false, reason: "insufficient", short: aId };
    if (result.reason === "no-recipe" && !madeNothing.has(pairKey([aId, bId]))) {
      if (judge.isOn) {
        askJudge(aId, target, { sourceUid, keyboard });
        return false;
      }
      if (judge.isOut) {
        showUnsure(tilesOf(target, sourceUid), `${name(aId)} and ${name(bId)}`);
        return false;
      }
    }
    if (!result.ok) {
      const isShort = result.reason === "insufficient";
      showFailure(target, isShort ? `Not enough ${name(result.short)}` : "Can't combine");
      motion.refuse(aId, boardItem(target.dataset.uid), sourceUid ? null : from);
      announce(
        isShort
          ? `Not enough ${name(result.short)} to combine.`
          : `Can't combine ${name(aId)} and ${name(bId)}.`,
      );
      return false;
    }
    const { uid: targetUid, x, y } = boardItem(target.dataset.uid);
    const start = (sourceUid && boardItem(sourceUid)) || from || beside({ x, y });
    const placed = { uid: uid(), item: result.output, x, y };
    state.dock = result.dock;
    state.board = state.board.filter((t) => t.uid !== targetUid && t.uid !== sourceUid);
    state.board.push(placed);
    // One of them may have been selected while the AI was thinking.
    if (selection?.kind === "board" && !boardItem(selection.uid)) selection = null;
    if (result.isNew) fresh.add(result.output);
    announce(
      result.isNew ? `New discovery: ${name(result.output)}.` : `Made ${name(result.output)}.`,
    );
    renderAll();
    for (const id of [aId, bId]) if (id !== result.output) fresh.see(id);
    const el = boardEl(placed.uid);
    // Known means that it was in the game already, or that another player was first.
    const kind = result.isNew
      ? found === "new"
        ? "first"
        : "new"
      : found && found !== "known"
        ? "existing"
        : "known";
    if (kind !== "known") {
      const [label, ms] = {
        first: ["✨ First ever discovery", 3200],
        new: ["✨ New discovery", 2200],
        existing: ["✨ New recipe", 1800],
      }[kind];
      flash(el, "is-new", ms + motion.delayOf(kind), "label-new", label);
    }
    if (result.isNew) dock.reveal(result.output);
    motion.craft({
      from: [
        { id: aId, x: start.x, y: start.y },
        { id: bId, x, y },
      ],
      el,
      made: placed,
      kind,
      onShow() {
        if (!result.isNew) return;
        discoveries.celebrate();
        setTimeout(() => motion.store(placed, () => dock.tileFor(result.output)), STORE_AFTER);
      },
    });
    if (keyboard) el.focus();
    save();
    return true;
  }

  // The place next to a tile, for an item that comes from the dock.
  const beside = ({ x, y }) => ({ x: x + PARTNER.x, y: y + PARTNER.y });
  // Where an element stands now. One that was put away keeps the place it had.
  const spotOf = (el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) });

  // Marks the tiles while the judge works, with a label that runs through WORKING. The words are only for
  // show: the bar at the top says how far it is. Returns a function that takes the marks away.
  function showWorking(tiles) {
    const labels = tiles.map((el) => {
      endFlash(el);
      el.classList.add("is-judging");
      return addLabel(el, "label-judge", WORKING[0]);
    });
    let step = 0;
    const timer = setInterval(() => {
      step++;
      for (const label of labels) {
        label.textContent = WORKING[step % WORKING.length];
        animate(label, { opacity: [0.2, 1] }, { duration: 220 });
      }
    }, WORKING_MS);
    return () => {
      clearInterval(timer);
      for (const label of labels) label.remove();
      for (const el of tiles) el.classList.remove("is-judging");
    };
  }

  // Adds what the judge found to the content of this page.
  function learn({ item, recipe }) {
    if (!items.has(item.id)) items.set(item.id, item);
    book.set(pairKey(recipe.inputs), recipe);
    for (const [id, depth] of computeDepths(items, book)) depths.set(id, depth);
    showTotal();
  }

  // Asks the AI judge about a pair with no recipe, and crafts it when there is an answer. The player can
  // go on playing, so the tiles may be gone by then. The recipe stays, ready for the next try.
  async function askJudge(aId, target, { sourceUid, keyboard }) {
    const bId = target.dataset.item;
    const key = pairKey([aId, bId]);
    const pair = `${name(aId)} and ${name(bId)}`;
    const tiles = tilesOf(target, sourceUid);
    // A tile waits for one answer at a time.
    if (thinking.has(key) || tiles.some((el) => el.classList.contains("is-judging"))) {
      return announce("Still thinking about these.");
    }
    thinking.add(key);
    announce(`Nobody has combined ${pair} before. Thinking about it.`);
    const partner = sourceUid ? null : showPartner(target, aId);
    const working = partner ? [partner, target] : [tiles[1], target];
    const stopWorking = showWorking(working);
    const brewing = motion.brew(working, () => working.filter((el) => el.isConnected).map(spotOf), [
      aId,
      bId,
    ]);
    const progress = trackProgress(`${name(aId)} + ${name(bId)}`);
    const onStage = (step) => {
      progress.onStage(step);
      if (Object.hasOwn(HEAT, step.stage)) brewing.setHeat(HEAT[step.stage]);
    };
    const done = () => {
      brewing.stop();
      stopWorking();
      partner?.remove();
      partners.delete(target);
    };
    const isThere = () => tiles.every((el) => el.isConnected);
    try {
      const answer = await judge.ask([aId, bId], onStage);
      if (answer.output !== null) {
        learn(answer);
        onLearned();
      }
      done();
      if (answer.output === null) progress.finish("none", "Can't combine");
      else progress.finish("good", `${answer.item.emoji} ${answer.item.name}`);
      if (answer.output === null) {
        madeNothing.add(key);
        if (target.isConnected) {
          showFailure(target, "Can't combine");
          const at = spotOf(target);
          motion.refuse(aId, at, partner && beside(at));
        }
        announce(`Can't combine ${pair}.`);
      } else if (isThere()) {
        // The player may be somewhere else by now, such as in the search box. Then the focus stays there.
        const focused = document.activeElement;
        const isWaiting = focused === document.body || tiles.includes(focused);
        tryCraft(aId, target, { sourceUid, keyboard: keyboard && isWaiting, found: answer.kind });
      } else {
        renderAll();
        announce(`${pair} can now be combined.`);
      }
    } catch (err) {
      console.warn("no answer from the judge", err);
      done();
      progress.finish("bad", "No answer");
      showUnsure(tiles, pair); // not remembered, so the pair can be tried again
    } finally {
      thinking.delete(key);
    }
  }

  // `from` is the tile it is a copy of, so that it slides out of it.
  function placeFromDock(id, { x, y }, from) {
    if (state.board.length >= CAP) {
      showCapacity();
      return false;
    }
    if (freeCount(id) < 1) {
      announce(`No more ${name(id)}.`);
      return false;
    }
    const placed = { uid: uid(), item: id, x, y };
    state.board.push(placed);
    renderPlaced();
    motion.place(boardEl(placed.uid), placed, from);
    save();
    return true;
  }

  function placeInView(id) {
    if (placeFromDock(id, freeSpot())) announce(`${name(id)} placed on the workspace.`);
  }

  // Putting a copy away frees it to be placed again.
  function removeFromBoard(u) {
    const { item, x, y } = boardItem(u);
    motion.remove({ item, x, y });
    state.board = state.board.filter((t) => t.uid !== u);
    if (selection?.uid === u) selection = null;
    renderPlaced();
    announce(`${name(item)} put away.`);
    save();
  }

  function clearBoard() {
    for (const [i, t] of state.board.entries()) {
      motion.remove(t, { wait: Math.min(i * CLEAR_STEP, CLEAR_MOST), isQuiet: true });
    }
    sounds.play("sweep");
    state.board = [];
    selection = null;
    renderPlaced();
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
    dock.close();
    renderAll();
    save();
    announce("New game started.");
  }

  // ---------- pointer ----------

  function onBoardPointerDown(e, el) {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    if (isCopyKey(e)) return copyFromBoard(e, el, el.dataset.item);
    el.focus({ preventScroll: true });
    select(null);
    const t = boardItem(el.dataset.uid);
    const origin = { x: t.x, y: t.y };
    const hover = createHover();
    const sway = createSway(el);
    el.classList.add("is-dragging");
    sounds.play("lift", { id: t.item, x: e.clientX });

    const snapBack = () => {
      Object.assign(t, origin);
      el.classList.add("is-returning");
      placeTile(el, t);
      setTimeout(() => el.classList.remove("is-returning"), 340);
    };

    trackPointer(e, {
      onMove(ev) {
        t.x = origin.x + ev.clientX - e.clientX;
        t.y = origin.y + ev.clientY - e.clientY;
        placeTile(el, t);
        sway(ev);
        const overDock = isInside(dockEl, ev);
        dockEl.classList.toggle("is-over", overDock);
        hover(overDock ? null : targetAt(ev, el));
      },
      onEnd(ev, cancelled) {
        el.classList.remove("is-dragging");
        dockEl.classList.remove("is-over");
        hover(null);
        if (!boardItem(t.uid)) return; // put away with the keyboard during the drag
        const moved = t.x !== origin.x || t.y !== origin.y;
        if (cancelled) return snapBack();
        if (!moved) return;
        if (isInside(dockEl, ev)) return removeFromBoard(t.uid);
        if (!isInside(workspace, ev)) return snapBack();
        const target = targetAt(ev, el);
        if (!target) {
          motion.drop(el, t);
          return save();
        }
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
    sounds.play("lift", { id, x: e.clientX });
    dragNew(e, id, { onClick: () => placeInView(id) });
  }

  const isCopyKey = (e) => e.ctrlKey || e.metaKey; // Ctrl, or Cmd on a Mac

  // Says so on the tile when there is nothing left to copy.
  function canCopy(el, id) {
    if (freeCount(id) > 0) return true;
    showFailure(el, `No more ${name(id)}`);
    sounds.play("fail");
    announce(`No more ${name(id)} to copy.`);
    return false;
  }

  function duplicate(el) {
    const { item, x, y } = boardItem(el.dataset.uid);
    if (canCopy(el, item) && placeFromDock(item, freeSpot({ x, y }), { x, y })) {
      announce(`${name(item)} copied.`);
    }
  }

  // Ctrl+drag leaves the tile where it is and drags another copy from the dock's count.
  function copyFromBoard(e, el, id) {
    if (!canCopy(el, id)) return;
    dragNew(e, id, { isCopy: true });
  }

  // Drags a new tile out of the dock's count. Nothing is placed until it is dropped.
  function dragNew(e, id, { onClick, isCopy = false }) {
    const hover = createHover();
    let ghost = null;
    let sway;

    trackPointer(e, {
      onMove(ev) {
        if (!ghost) {
          if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) <= CLICK_SLOP) return;
          ghost = document.createElement("div");
          ghost.className = isCopy ? "tile ghost is-copy" : "tile ghost";
          setTileContent(ghost, items.get(id));
          document.body.append(ghost);
          sway = createSway(ghost);
        }
        sway(ev);
        ghost.style.left = `${ev.clientX - HALF}px`;
        ghost.style.top = `${ev.clientY - HALF}px`;
        hover(isInside(dockEl, ev) ? null : targetAt(ev));
      },
      onEnd(ev, cancelled) {
        hover(null);
        ghost?.remove();
        if (cancelled) return;
        if (!ghost) return onClick?.();
        if (isInside(dockEl, ev)) return;
        const target = targetAt(ev);
        const at = worldFromPoint(ev.clientX, ev.clientY);
        if (target) tryCraft(id, target, { from: at });
        else if (isInside(workspace, ev)) placeFromDock(id, at);
        // Dropped on the dock or outside: nothing happens and no counts change.
      },
    });
  }

  // Shows the copy cursor over tiles while Ctrl is held.
  const showCopyCursor = (e) => workspace.classList.toggle("can-copy", isCopyKey(e));
  window.addEventListener("keydown", showCopyCursor);
  window.addEventListener("keyup", showCopyCursor);
  window.addEventListener("blur", () => workspace.classList.remove("can-copy"));
  // Right-click removes a tile. Ctrl+click on a Mac and a long press also open the menu, but those are
  // the start of a copy or a drag.
  workspace.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const el = e.target.closest(".ws-tile");
    if (!el || e.ctrlKey || (e.pointerType && e.pointerType !== "mouse")) return;
    if (!el.classList.contains("is-dragging")) removeFromBoard(el.dataset.uid);
  });

  // The middle button opens the pop-up from anywhere on a tile, also in the dock and in Discoveries.
  // Without the first listener it would start to scroll the page.
  const tileUnder = (e) => e.button === 1 && e.target.closest("[data-item]");
  document.addEventListener("mousedown", (e) => tileUnder(e) && e.preventDefault());
  document.addEventListener("auxclick", (e) => {
    const el = tileUnder(e);
    if (!el) return;
    e.preventDefault();
    showInfo(el.dataset.item, el);
  });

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

  showTotal();
  renderAll();
}
