// The dock tray's size: element zoom, and a height set by dragging the handle. Remembered per browser.
import { platform } from "../platform.js";
import { trackPointer } from "./tile.js";

const KEY = "fc.ui";
const ZOOMS = [50, 75, 100, 125, 150, 200];
const TILE = 96; // px at 100%
const GAP = 6;
const PAD = 8;
const MIN = 56;
const ROWS = 3;
const CLOSED = ROWS * TILE + (ROWS - 1) * GAP + PAD;
const KEEP_WORKSPACE = 200; // px of workspace that always stays visible

export function mountTraySize() {
  const root = document.getElementById("game-root");
  const dock = document.getElementById("dock");
  const tray = document.getElementById("dock-tray");
  const handle = document.getElementById("dock-handle");
  const percent = document.getElementById("zoom-reset");
  const zoomIn = document.getElementById("zoom-in");
  const zoomOut = document.getElementById("zoom-out");

  const isHeight = (n) => typeof n === "number" && n >= MIN;
  const saved = platform.load(KEY) ?? {};
  // The open drawer and the closed dock each keep their own height; null means the default.
  const size = {
    zoom: ZOOMS.includes(saved.zoom) ? saved.zoom : 100,
    closed: isHeight(saved.closed) ? saved.closed : null,
    open: isHeight(saved.open) ? saved.open : null,
  };
  const which = () => (dock.classList.contains("is-open") ? "open" : "closed");
  const save = () => platform.save(KEY, size);

  const most = () => {
    const bar = dock.offsetHeight - tray.offsetHeight;
    return Math.max(MIN, root.clientHeight - bar - KEEP_WORKSPACE);
  };
  const height = () => {
    const fallback = which() === "open" ? CLOSED * 1.4 : CLOSED;
    return Math.round(Math.min(most(), Math.max(MIN, size[which()] ?? fallback)));
  };

  function apply() {
    dock.style.setProperty("--tile", `${(TILE * size.zoom) / 100}px`);
    dock.style.setProperty("--tray-height", `${height()}px`);
    percent.textContent = `${size.zoom}%`;
    zoomOut.disabled = size.zoom === ZOOMS[0];
    zoomIn.disabled = size.zoom === ZOOMS.at(-1);
    handle.setAttribute("aria-valuemin", MIN);
    handle.setAttribute("aria-valuemax", most());
    handle.setAttribute("aria-valuenow", height());
  }

  function setHeight(px) {
    size[which()] = px === null ? null : Math.min(most(), Math.max(MIN, px));
    apply();
  }

  function setZoom(zoom) {
    size.zoom = zoom;
    apply();
    save();
  }

  const step = (by) => setZoom(ZOOMS[ZOOMS.indexOf(size.zoom) + by] ?? size.zoom);

  zoomIn.addEventListener("click", () => step(1));
  zoomOut.addEventListener("click", () => step(-1));
  percent.addEventListener("click", () => setZoom(100));

  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const from = height();
    dock.classList.add("is-resizing");
    trackPointer(e, {
      onMove: (ev) => setHeight(from + e.clientY - ev.clientY),
      onEnd() {
        dock.classList.remove("is-resizing");
        save();
      },
    });
  });
  handle.addEventListener("dblclick", () => {
    setHeight(null);
    save();
  });
  handle.addEventListener("keydown", (e) => {
    const by = { ArrowUp: 24, ArrowDown: -24 }[e.key];
    if (!by) return;
    e.preventDefault();
    setHeight(height() + by);
    save();
  });
  // + and - resize the elements from anywhere on the game screen.
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input, select, dialog")) return;
    if (e.key === "+" || e.key === "=") step(1);
    if (e.key === "-") step(-1);
  });
  window.addEventListener("resize", apply);

  apply();
  return { apply };
}
