// How tiles move: coming together, appearing, landing, and leaving. Each goes with its particles (effects.js)
// and its sound (sounds.js). Decoration only: the game has already changed, and never waits for it.
import { colorsOf } from "./effects.js";
import { animate, calm, make, setTileContent } from "./tile.js";

const HALF = 56; // px from the corner of a tile to its middle
// How long two tiles take to come together, in ms. The sounds keep the same times.
const MEET = { known: 150, existing: 240, new: 420, first: 650 };
const SPRING = "cubic-bezier(0.3, 1.5, 0.5, 1)";

const middle = ({ x, y }) => ({ x: x + HALF, y: y + HALF });

export function createMotion({ canvas, effects, sounds, items }) {
  const colors = (id) => colorsOf(items.get(id).emoji);
  const screenX = ({ x }) => canvas.getBoundingClientRect().left + x + HALF;
  const play = (name, id, at) => sounds.play(name, { id, x: at && screenX(at) });

  // A copy of an element that is only there to move. It goes when its animation ends.
  function addCopy(id, { x, y }) {
    const copy = make("div", "tile leaving");
    copy.setAttribute("aria-hidden", "true");
    setTileContent(copy, items.get(id));
    copy.style.left = `${x}px`;
    copy.style.top = `${y}px`;
    canvas.append(copy);
    return copy;
  }

  function leave(copy, keyframes, options) {
    animate(copy, keyframes, { fill: "forwards", ...options }, () => copy.remove());
  }

  // Shakes the whole board a little, for the biggest moment.
  const quake = () =>
    animate(
      canvas,
      { translate: ["0 0", "-5px 3px", "4px -4px", "-3px -2px", "2px 2px", "0 0"] },
      { duration: 340, easing: "ease-out" },
    );

  return {
    // The time until a craft of this kind shows its result.
    delayOf: (kind) => (calm.matches ? 0 : MEET[kind]),

    // `from` are the two elements as { id, x, y }, `el` is the new tile, `made` its { item, x, y }, and
    // `kind` a key of MEET. Calls `onShow` when the result appears.
    craft({ from, el, made, kind, onShow }) {
      const wait = calm.matches ? 0 : MEET[kind];
      const isBig = kind === "new" || kind === "first";
      const at = middle(made);
      const mixed = [...new Set([...colors(made.item), ...from.flatMap(({ id }) => colors(id))])];
      play(
        { known: "merge", existing: "recipe", new: "discover", first: "first" }[kind],
        made.item,
        made,
      );
      if (isBig) effects.gather(at, mixed, wait / 1000);
      for (const [i, { id, x, y }] of from.entries()) {
        const turn = i ? 1 : -1;
        const [dx, dy] = [made.x - x, made.y - y];
        const shake = isBig
          ? [-5, 6, -7, 8].map((by, n) => ({
              transform: `translate(${dx * 0.12 * n + by}px, ${dy * 0.12 * n}px) rotate(${by * 0.7 * turn}deg) scale(${1 - n * 0.04})`,
              offset: 0.1 + n * 0.14,
            }))
          : [];
        leave(
          addCopy(id, { x, y }),
          [
            { transform: "none", opacity: 1 },
            ...shake,
            { opacity: 0.9, offset: 0.75 },
            {
              transform: `translate(${dx}px, ${dy}px) rotate(${turn * 14}deg) scale(0.35)`,
              opacity: 0,
            },
          ],
          { duration: wait, easing: "cubic-bezier(0.5, 0, 0.9, 0.6)" },
        );
      }
      animate(
        el,
        [
          {
            transform: "scale(0.2)",
            opacity: 0,
            filter: "brightness(2.6) blur(6px)",
            easing: SPRING,
          },
          { opacity: 1, filter: "brightness(1.5) blur(0)", offset: isBig ? 0.35 : 0.5 },
          { transform: "scale(1)", opacity: 1, filter: "brightness(1) blur(0)" },
        ],
        { duration: isBig ? 720 : 340, delay: wait, fill: "backwards" },
      );
      setTimeout(() => {
        if (isBig) effects.reveal(at, mixed, kind === "first");
        else effects.merge(at, mixed);
        if (kind === "first") quake();
        onShow?.();
      }, wait);
    },

    // A tile comes to rest: it gives a little, with dust to the sides.
    place(el, t, from) {
      play(from ? "copy" : "place", t.item, t);
      const start = from
        ? `translate(${from.x - t.x}px, ${from.y - t.y}px) scale(0.7)`
        : "scale(1.16)";
      animate(
        el,
        {
          transform: [start, "scale(1.05, 0.93)", "scale(0.98, 1.03)", "none"],
          opacity: [0.5, 1, 1, 1],
        },
        { duration: from ? 380 : 300, easing: "ease-out" },
      );
      if (!from) effects.land(middle(t));
    },

    drop(el, t) {
      play("drop", t.item, t);
      animate(el, { transform: ["scale(1.05)", "scale(1.03, 0.96)", "none"] }, { duration: 200 });
      effects.land(middle(t));
    },

    // Two elements do not go together. One that came from the dock is knocked away and falls.
    refuse(id, target, from) {
      play("fail", id, target);
      const at = from ?? target;
      effects.bump({ x: (at.x + target.x) / 2 + HALF, y: (at.y + target.y) / 2 + HALF });
      if (!from) return;
      const side = from.x < target.x ? -1 : 1;
      leave(
        addCopy(id, from),
        [
          { transform: "none", opacity: 1, easing: "ease-out" },
          {
            transform: `translate(${side * 54}px, -34px) rotate(${side * 14}deg)`,
            opacity: 1,
            offset: 0.35,
            easing: "ease-in",
          },
          {
            transform: `translate(${side * 96}px, 130px) rotate(${side * 46}deg) scale(0.8)`,
            opacity: 0,
          },
        ],
        { duration: 520 },
      );
    },

    // A tile goes up in smoke. `wait` in ms lets many go one after the other.
    remove(t, { wait = 0, isQuiet = false } = {}) {
      if (!isQuiet) play("poof", t.item, t);
      leave(
        addCopy(t.item, t),
        [
          { transform: "none", opacity: 1, filter: "blur(0)" },
          { transform: "scale(1.08)", opacity: 1, offset: 0.25 },
          {
            transform: "translateY(-16px) scale(0.55) rotate(6deg)",
            opacity: 0,
            filter: "blur(5px)",
          },
        ],
        { duration: 260, delay: wait, easing: "ease-in", fill: "both" },
      );
      setTimeout(() => effects.poof(middle(t), colors(t.item)), wait + 90);
    },

    // A light flies from a new element to its place in the dock, which then lights up.
    store(made, getTile) {
      const tile = getTile();
      if (!tile) return;
      const { left, top, width, height } = tile.getBoundingClientRect();
      const to = { x: left + width / 2, y: top + height / 2 };
      if (calm.matches) return sounds.play("arrive", { id: made.item, x: to.x }); // only the light stays away
      effects.fly(middle(made), to, colors(made.item)[0], () => {
        sounds.play("arrive", { id: made.item, x: to.x });
        const arrived = getTile(); // the dock may have been drawn again
        if (!arrived) return;
        const glow = "0 0 22px 4px rgb(180 197 255 / 0.75)";
        animate(
          arrived,
          {
            transform: ["none", "scale(1.14)", "none"],
            boxShadow: ["0 0 0 0 rgb(180 197 255 / 0)", glow, "0 0 0 0 rgb(180 197 255 / 0)"],
          },
          { duration: 900, easing: "ease-out" },
        );
      });
    },

    // While the AI thinks about tiles. `getSpots` gives their { x, y } now. Returns { setHeat, stop }.
    brew(tiles, getSpots, ids) {
      const points = () => getSpots().map(middle);
      const particles = effects.brew(points, ids.map(colors));
      const quiet = sounds.brew(() => {
        const [spot] = getSpots();
        return spot && screenX(spot);
      });
      return {
        setHeat(heat) {
          particles.setHeat(heat);
          for (const el of tiles) el.style.setProperty("--heat", heat);
        },
        stop() {
          particles.stop();
          quiet();
          for (const el of tiles) el.style.removeProperty("--heat");
        },
      };
    },
  };
}

// Lets a dragged tile lean into the direction it moves, and swing back. Returns what to call on each move.
export function createSway(el) {
  let lastX = null;
  let tilt = 0;
  let timer;
  return ({ clientX }) => {
    if (calm.matches) return;
    if (lastX !== null)
      tilt = tilt * 0.7 + Math.max(-16, Math.min(16, (clientX - lastX) * 1.1)) * 0.3;
    lastX = clientX;
    el.style.setProperty("--tilt", `${tilt.toFixed(1)}deg`);
    clearTimeout(timer);
    timer = setTimeout(() => {
      tilt = 0;
      el.style.setProperty("--tilt", "0deg");
    }, 70);
  };
}
