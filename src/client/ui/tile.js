// Shared helpers: making an element, tile content (emoji and name), and the pointer-drag helper.

export function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export function setTileContent(el, item) {
  const emoji = document.createElement("span");
  emoji.className = "emoji";
  emoji.setAttribute("aria-hidden", "true");
  emoji.textContent = item.emoji;
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = item.name;
  el.classList.toggle("is-generated", item.origin === "generated"); // thought up by the AI judge
  el.replaceChildren(emoji, name);
}

export const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

// Runs a decorative animation, then calls onDone. Skips straight to onDone under reduced motion.
export function animate(el, keyframes, options, onDone) {
  if (calm.matches) return onDone?.();
  const animation = el.animate(keyframes, options);
  if (onDone) animation.finished.then(onDone, onDone);
}

// Follows one pointer from a pointerdown until release.
// onEnd gets the last event and whether the browser cancelled the drag (for example a touch scroll).
export function trackPointer(down, { onMove, onEnd }) {
  const mine = (e) => e.pointerId === down.pointerId;
  const move = (e) => {
    if (mine(e)) onMove(e);
  };
  const finish = (cancelled) => (e) => {
    if (!mine(e)) return;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    onEnd(e, cancelled);
  };
  const up = finish(false);
  const cancel = finish(true);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
}
