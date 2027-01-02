// Particles: smoke, sparks, and confetti on a canvas over the whole game, and light on one behind the tiles,
// so that it never makes them hard to read. Decoration only, so nothing is drawn under reduced motion. Points are in workspace coordinates, and follow when the view pans.
import { calm } from "./tile.js";

const MOST = 900; // particles at once. New ones are dropped above this, so a slow computer stays playable
const SPRITE = 64;
const PARTY = ["180 197 255", "255 209 102", "217 166 255", "255 180 171", "123 216 143"];
const SMOKE = "150 168 196";

const between = (low, high) => low + Math.random() * (high - low);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const easeOut = (t) => 1 - (1 - t) ** 3;

function createCanvas(size) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  return canvas;
}

// The strongest colours of an emoji, as "r g b", so that its particles look like they come from it.
const palettes = new Map();
export function colorsOf(emoji) {
  if (palettes.has(emoji)) return palettes.get(emoji);
  const size = 24;
  const ctx = createCanvas(size).getContext("2d", { willReadFrequently: true });
  ctx.font = `20px ${getComputedStyle(document.documentElement).getPropertyValue("--font-emoji")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(emoji, size / 2, size / 2 + 1);
  const { data } = ctx.getImageData(0, 0, size, size);
  const groups = new Map(); // similar colours together
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = data.subarray(i, i + 4);
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    if (a < 128 || Math.max(r, g, b) < 60) continue; // too dark to see here
    const key = [r, g, b].map((n) => n >> 6).join();
    const group = groups.get(key) ?? { weight: 0, count: 0, sum: [0, 0, 0] };
    group.weight += 20 + spread;
    group.count++;
    [r, g, b].forEach((n, c) => (group.sum[c] += n));
    groups.set(key, group);
  }
  const colors = [...groups.values()]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map(({ sum, count }) => sum.map((n) => Math.round(n / count)).join(" "));
  const palette = colors.length ? colors : [SMOKE];
  palettes.set(emoji, palette);
  return palette;
}

// A soft round blob, drawn once for each colour.
const sprites = new Map();
function spriteOf(color) {
  if (sprites.has(color)) return sprites.get(color);
  const canvas = createCanvas(SPRITE);
  const ctx = canvas.getContext("2d");
  const half = SPRITE / 2;
  const fill = ctx.createRadialGradient(half, half, 0, half, half, half);
  fill.addColorStop(0, `rgb(${color} / 1)`);
  fill.addColorStop(0.4, `rgb(${color} / 0.45)`);
  fill.addColorStop(1, `rgb(${color} / 0)`);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, SPRITE, SPRITE);
  sprites.set(color, canvas);
  return canvas;
}

// How each kind is drawn, at `t` from 0 to 1 of its life. The canvas is already moved to its place.
const DRAW = {
  smoke(ctx, p, t) {
    const size = p.size * (0.5 + easeOut(t) * 1.1);
    ctx.globalAlpha = p.alpha * Math.min(1, t * 6) * (1 - t) ** 1.4;
    ctx.drawImage(spriteOf(p.color), -size / 2, -size / 2, size, size);
  },
  glow(ctx, p, t) {
    const size = p.size * (0.4 + easeOut(t) * 0.6);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = p.alpha * (1 - t) ** 2;
    ctx.drawImage(spriteOf(p.color), -size / 2, -size / 2, size, size);
  },
  // A short line along the way it flies.
  spark(ctx, p, t) {
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = p.alpha * (1 - t ** 3);
    ctx.strokeStyle = `rgb(${p.color})`;
    ctx.lineWidth = p.size * (1 - t * 0.7);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-p.vx * 0.03, -p.vy * 0.03);
    ctx.stroke();
  },
  ring(ctx, p, t) {
    ctx.globalAlpha = p.alpha * (1 - t) ** 1.5;
    ctx.strokeStyle = `rgb(${p.color})`;
    ctx.lineWidth = 1 + 5 * (1 - t);
    ctx.beginPath();
    ctx.arc(0, 0, p.size * easeOut(t), 0, 2 * Math.PI);
    ctx.stroke();
  },
  // Beams that turn slowly behind a discovery.
  rays(ctx, p, t) {
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = p.alpha * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.8 || 0;
    ctx.rotate(p.spin * t);
    const fill = ctx.createRadialGradient(0, 0, 20, 0, 0, p.size);
    fill.addColorStop(0, `rgb(${p.color} / 0.55)`);
    fill.addColorStop(0.5, `rgb(${p.color} / 0.2)`);
    fill.addColorStop(1, `rgb(${p.color} / 0)`);
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < 9; i++) {
      const at = (i / 9) * 2 * Math.PI;
      const wide = i % 2 ? 0.07 : 0.13;
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, p.size, at - wide, at + wide);
    }
    ctx.fill();
  },
  // Paper that flutters: it gets narrow and wide again while it turns.
  confetti(ctx, p, t) {
    ctx.globalAlpha = t > 0.75 ? (1 - t) * 4 : 1;
    ctx.rotate(p.angle + p.spin * p.age);
    ctx.scale(Math.cos(p.age * p.flip + p.angle), 1);
    ctx.fillStyle = `rgb(${p.color})`;
    ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
  },
  // Drawn along a path instead of flying freely.
  mote(ctx, p, t) {
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = p.alpha * Math.sin(Math.PI * t);
    const size = p.size * (1.2 - t * 0.6);
    ctx.drawImage(spriteOf(p.color), -size / 2, -size / 2, size, size);
  },
};

// `getOrigin` gives the place of the workspace's (0, 0) in the window.
export function createEffects({ getOrigin }) {
  const canvas = document.getElementById("effects");
  const layers = [canvas, document.getElementById("effects-behind")].map((el) =>
    el.getContext("2d"),
  );
  const [front, behind] = layers;
  let particles = [];
  let frame = null;
  let last = 0;

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    for (const { canvas: el } of layers) {
      el.width = window.innerWidth * ratio;
      el.height = window.innerHeight * ratio;
    }
  }

  // The canvas behind is often empty, and then it is left alone.
  let isLit = false;
  function clear() {
    for (const ctx of isLit ? layers : [front]) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  function draw(now) {
    // A slow computer shows fewer steps, not a slower effect. The limit is for a tab that was in the background.
    const dt = Math.min(0.15, (now - last) / 1000);
    last = now;
    const ratio = canvas.width / window.innerWidth;
    const origin = getOrigin();
    clear();
    isLit = false;
    particles = particles.filter((p) => {
      p.wait -= dt;
      if (p.wait > 0) return true;
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        p.onEnd?.();
        return false;
      }
      if (p.path) Object.assign(p, p.path(t));
      else {
        const drag = Math.exp(-p.drag * dt);
        p.vx *= drag;
        p.vy = p.vy * drag + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      const ctx = p.isBehind ? behind : front;
      if (p.isBehind) isLit = true;
      ctx.setTransform(ratio, 0, 0, ratio, (p.x + origin.x) * ratio, (p.y + origin.y) * ratio);
      ctx.globalCompositeOperation = "source-over";
      DRAW[p.kind](ctx, p, t);
      return true;
    });
    if (particles.length) frame = requestAnimationFrame(draw);
    else {
      frame = null;
      clear();
      delete canvas.dataset.show;
    }
  }

  function add(kind, { x, y }, options) {
    if (particles.length >= MOST) return;
    const plain = { vx: 0, vy: 0, drag: 0, gravity: 0, alpha: 1, size: 10, life: 0.6, wait: 0 };
    particles.push({ ...plain, age: 0, color: SMOKE, kind, x, y, ...options });
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(draw);
  }

  // Calls `set(angle, i)` for `count` directions all around, a little uneven.
  function around(count, set) {
    for (let i = 0; i < count; i++) set(((i + between(-0.4, 0.4)) / count) * 2 * Math.PI, i);
  }
  const towards = (angle, speed) => ({ vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });

  function smoke(at, { count, reach, size, colors = [SMOKE], alpha = 0.3, life = 0.9 }) {
    around(count, (angle) => {
      const start = between(0, 18);
      add(
        "smoke",
        { x: at.x + Math.cos(angle) * start, y: at.y + Math.sin(angle) * start },
        {
          ...towards(angle, between(0.4, 1) * reach),
          drag: 3.2,
          gravity: -38, // it rises
          size: size * between(0.7, 1.3),
          alpha: alpha * between(0.7, 1),
          life: life * between(0.7, 1.3),
          color: pick(colors),
        },
      );
    });
  }

  function sparks(at, { count, speed, colors, life = 0.55, gravity = 260 }) {
    around(count, (angle) =>
      add("spark", at, {
        ...towards(angle, speed * between(0.45, 1.1)),
        drag: 3.5,
        gravity,
        size: between(1.5, 3.2),
        life: life * between(0.7, 1.3),
        color: pick(colors),
      }),
    );
  }

  // Two fans, up and to the sides, so that the element in the middle stays in view.
  function confetti(at, count, wait = 0) {
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      const angle = -Math.PI / 2 + side * between(0.1, 1.05);
      add(
        "confetti",
        { x: at.x + side * 20, y: at.y },
        {
          ...towards(angle, between(320, 820)),
          drag: 2.1,
          gravity: between(420, 620),
          size: between(7, 12),
          life: between(1.4, 2.4),
          angle: between(0, 6),
          spin: between(-5, 5),
          flip: between(5, 11),
          wait,
          color: PARTY[i % PARTY.length],
        },
      );
    }
  }

  const play =
    (run) =>
    (...args) => {
      if (!calm.matches) run(...args);
    };

  resize();
  window.addEventListener("resize", resize);

  return {
    // Two elements became one. `colors` are those of everything involved.
    merge: play((at, colors) => {
      add("glow", at, {
        isBehind: true,
        size: 230,
        alpha: 0.5,
        life: 0.4,
        color: colors[0],
      });
      add("ring", at, {
        isBehind: true,
        size: 92,
        alpha: 0.6,
        life: 0.45,
        color: colors[0],
      });
      smoke(at, { count: 9, reach: 190, size: 74, alpha: 0.22, life: 0.7 });
      sparks(at, { count: 16, speed: 400, colors });
    }),
    // Smoke that closes around the place, before the reveal blows it away.
    gather: play((at, colors, seconds) => {
      const count = 26;
      around(count, (angle, i) => {
        const far = between(90, 130);
        const wait = (i / count) * seconds * 0.55;
        add("mote", at, {
          size: between(40, 80),
          alpha: 0.32,
          life: seconds - wait,
          wait,
          color: i % 3 ? SMOKE : pick(colors),
          path: (t) => {
            const left = (1 - t ** 1.6) * far;
            const turn = angle + t * 2.6;
            return { x: at.x + Math.cos(turn) * left, y: at.y + Math.sin(turn) * left };
          },
        });
      });
    }),
    // A new element steps out of the smoke. `isFirst`: nobody had it before.
    reveal: play((at, colors, isFirst) => {
      canvas.dataset.show = isFirst ? "first" : "new";
      const light = isFirst ? "217 166 255" : "180 197 255";
      add("rays", at, {
        isBehind: true,
        size: isFirst ? 300 : 210,
        alpha: 0.5,
        life: isFirst ? 2.6 : 1.6,
        spin: 0.9,
        color: light,
      });
      add("glow", at, {
        isBehind: true,
        size: isFirst ? 520 : 360,
        alpha: 0.75,
        life: 0.6,
        color: light,
      });
      add("ring", at, {
        isBehind: true,
        size: isFirst ? 210 : 140,
        alpha: 0.7,
        life: 0.6,
        color: light,
      });
      if (isFirst)
        add("ring", at, {
          isBehind: true,
          size: 300,
          alpha: 0.4,
          life: 0.9,
          wait: 0.12,
          color: "255 209 102",
        });
      smoke(at, {
        count: isFirst ? 30 : 20,
        reach: isFirst ? 420 : 320,
        size: 120,
        alpha: 0.34,
        life: 1.1,
        colors: [SMOKE, SMOKE, ...colors],
      });
      sparks(at, {
        count: isFirst ? 44 : 26,
        speed: isFirst ? 720 : 560,
        colors: [...colors, light],
        life: 0.8,
      });
      confetti(at, isFirst ? 84 : 34, 0.05);
      if (isFirst) confetti(at, 46, 0.38);
    }),
    // Dust to the sides where a tile lands.
    land: play((at) => {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          add(
            "smoke",
            { x: at.x + side * between(20, 48), y: at.y + 52 },
            {
              vx: side * between(40, 130),
              vy: between(-26, 4),
              drag: 4,
              size: between(22, 40),
              alpha: 0.22,
              life: between(0.35, 0.6),
            },
          );
        }
      }
    }),
    // A dull bump between two elements that do not combine.
    bump: play((at) => smoke(at, { count: 8, reach: 170, size: 52, alpha: 0.26, life: 0.5 })),
    // A tile that goes up in smoke.
    poof: play((at, colors) => {
      smoke(at, {
        count: 10,
        reach: 130,
        size: 72,
        alpha: 0.28,
        life: 0.7,
        colors: [SMOKE, SMOKE, ...colors],
      });
      sparks(at, { count: 6, speed: 190, colors, gravity: -40 });
    }),
    // Lets a light fly to a point in the window, such as a tile in the dock.
    fly: play((from, target, color, onEnd) => {
      const origin = getOrigin();
      const to = { x: target.x - origin.x, y: target.y - origin.y };
      const bend = {
        x: (from.x + to.x) / 2 + (from.x - to.x) * 0.15,
        y: Math.min(from.y, to.y) - 90,
      };
      const path = (late) => (t) => {
        const s = Math.max(0, t * (1 + late) - late);
        const k = s * s * (3 - 2 * s);
        const mix = (axis) =>
          (1 - k) ** 2 * from[axis] + 2 * k * (1 - k) * bend[axis] + k ** 2 * to[axis];
        return { x: mix("x"), y: mix("y") };
      };
      for (let i = 0; i < 12; i++) {
        add("glow", from, {
          size: 46 - i * 3,
          alpha: 0.9 - i * 0.06,
          life: 0.75,
          color,
          path: path(i * 0.035),
          onEnd: i ? undefined : onEnd,
        });
      }
    }),
    // While the AI thinks: motes stream from each tile to the middle, faster with more heat (0 to 1).
    // `getPoints` gives the middles of the tiles now. Returns { setHeat, stop }.
    brew(getPoints, colors) {
      let heat = 0.2;
      const tick = () => {
        if (calm.matches || document.hidden) return;
        const points = getPoints();
        if (!points.length) return; // all put away
        const middle = {
          x: points.reduce((sum, { x }) => sum + x, 0) / points.length,
          y: points.reduce((sum, { y }) => sum + y, 0) / points.length,
        };
        for (const [i, from] of points.entries()) {
          for (let n = 0; n < 1 + Math.round(heat * 2); n++) {
            const angle = between(0, 2 * Math.PI);
            const start = { x: from.x + Math.cos(angle) * 62, y: from.y + Math.sin(angle) * 62 };
            const swirl = between(20, 60) * (i % 2 ? 1 : -1);
            const [dx, dy] = [middle.x - start.x, middle.y - start.y];
            const far = Math.hypot(dx, dy) || 1;
            add("mote", start, {
              size: between(12, 24),
              alpha: 0.5 + heat * 0.35,
              life: between(0.9, 1.5) - heat * 0.35,
              color: pick(colors[i] ?? colors[0]),
              path: (t) => {
                const k = t ** 1.5;
                const bow = Math.sin(Math.PI * t) * swirl;
                return {
                  x: start.x + dx * k - (dy / far) * bow,
                  y: start.y + dy * k + (dx / far) * bow,
                };
              },
            });
          }
        }
        if (Math.random() < 0.25 + heat * 0.5) {
          smoke(middle, { count: 1, reach: 24, size: 60, alpha: 0.2, life: 1.3 });
        }
      };
      const timer = setInterval(tick, 110);
      return {
        setHeat: (next) => (heat = next),
        stop: () => clearInterval(timer),
      };
    },
  };
}
