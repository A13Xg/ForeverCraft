// The sound effects, made with Web Audio while playing, so there are no files to load. They are modelled on
// real things: struck wooden and metal bars, air, smoke, and bubbles, in one shared room. Each element has
// its own note from one scale, so it always sounds like itself and anything that overlaps stays in tune.
import { platform } from "../platform.js";

const KEY = "fc.sound";
const SCALE = [0, 2, 4, 7, 9]; // major pentatonic: no two of these clash
const ROOT = 196; // Hz
const LEVEL = 3; // brings a middle volume to a comfortable level. The limiter takes care of the peaks
const AIR = 2.6; // a filter leaves little of the noise
const GAP = 0.035; // s before the same sound can start again

const between = (low, high) => low + Math.random() * (high - low);
const up = (hz, steps) => hz * 2 ** (steps / 12);

function noteOf(id = "") {
  let hash = 0;
  for (const letter of id) hash = (hash * 31 + letter.codePointAt(0)) >>> 0;
  return up(ROOT, SCALE[hash % SCALE.length] + 12 * (Math.floor(hash / 7) % 2));
}

// The instruments, for any audio context, so they can also be rendered without speakers.
export function createKit(ctx, volume = 0.5) {
  const master = ctx.createGain();
  master.gain.value = volume * LEVEL;
  const limiter = ctx.createDynamicsCompressor(); // keeps a busy moment from getting loud
  limiter.threshold.value = -14;
  limiter.ratio.value = 8;
  master.connect(limiter).connect(ctx.destination);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  // The room: an echo that gets softer and duller.
  const room = ctx.createConvolver();
  const echo = ctx.createBuffer(2, ctx.sampleRate * 1.8, ctx.sampleRate);
  for (const channel of [0, 1]) {
    const data = echo.getChannelData(channel);
    let dull = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / data.length;
      dull += (Math.random() * 2 - 1 - dull) * (0.55 - 0.45 * t);
      data[i] = dull * (1 - t) ** 3.2;
    }
  }
  room.buffer = echo;
  const wet = ctx.createGain();
  wet.gain.value = 0.5;
  room.connect(wet).connect(master);

  // Connects a source through its volume curve to the speakers and the room.
  function send(source, curve, { pan = 0, space = 0.2 }) {
    const side = ctx.createStereoPanner();
    side.pan.value = pan;
    const far = ctx.createGain();
    far.gain.value = space;
    source.connect(curve).connect(side).connect(master);
    side.connect(far).connect(room);
  }

  // Silent, up to `peak` in `attack` seconds, and then fading over `decay`.
  function shape(at, peak, attack, decay) {
    const curve = ctx.createGain();
    curve.gain.setValueAtTime(0.0001, at);
    curve.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), at + attack);
    curve.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    return curve;
  }

  function tone(at, hz, peak, attack, decay, { to = hz, glide = decay, ...place } = {}) {
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(hz, at);
    if (to !== hz) osc.frequency.exponentialRampToValueAtTime(to, at + glide);
    send(osc, shape(at, peak, attack, decay), place);
    osc.start(at);
    osc.stop(at + attack + decay + 0.05);
  }

  // Air through a filter that moves from one pitch to another.
  function air(at, from, to, peak, attack, decay, { q = 0.8, type = "bandpass", ...place } = {}) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
    source.connect(filter);
    send(filter, shape(at, peak * AIR, attack, decay), place);
    source.start(at, between(0, 1.5));
    source.stop(at + attack + decay + 0.05);
  }

  // A struck bar: a main note, and overtones that are not in tune with it and die away sooner.
  function bar(at, hz, peak, decay, place = {}) {
    const note = hz * between(0.998, 1.002);
    for (const [ratio, level, length] of [
      [1, 1, 1],
      [2.01, 0.14, 0.6],
      [3.93, 0.22, 0.3],
      [9.2, 0.06, 0.1],
    ]) {
      if (note * ratio < 9000) tone(at, note * ratio, peak * level, 0.003, decay * length, place);
    }
    air(at, 2600, 1800, peak * 0.25, 0.001, 0.014, { ...place, q: 1.2 }); // the mallet
  }

  const thump = (at, peak, hz = 130, place) => {
    tone(at, hz, peak, 0.004, 0.17, { ...place, to: hz * 0.42, glide: 0.1 });
    air(at, 500, 180, peak * 0.5, 0.002, 0.07, { ...place, type: "lowpass" });
  };
  const bubble = (at, hz, peak, place) =>
    tone(at, hz, peak, 0.008, 0.075, { ...place, to: hz * 2.3, glide: 0.07 });
  const chord = (at, hz, steps, peak, decay, pan = 0) => {
    let when = at;
    steps.forEach((step, i) => {
      const side = pan + (i - steps.length / 2) * 0.12;
      bar(when, up(hz, step), peak * between(0.8, 1), decay, { pan: side, space: 0.5 });
      when += between(0.028, 0.046); // strummed, like one hand over the bars
    });
  };

  return {
    setVolume: (next) => master.gain.setTargetAtTime(next * LEVEL, ctx.currentTime, 0.02),
    play: {
      lift: (at, hz, pan) => {
        air(at, 700, 1500, 0.05, 0.02, 0.07, { pan });
        bar(at, hz * 2, 0.14, 0.12, { pan, space: 0.1 });
      },
      hover: (at, hz, pan) => bar(at, hz * 2, 0.12, 0.12, { pan, space: 0.1 }),
      place: (at, hz, pan) => {
        thump(at, 0.6, 120, { pan });
        bar(at + 0.008, hz, 0.28, 0.35, { pan });
      },
      drop: (at, hz, pan) => thump(at, 0.45, 105, { pan, space: 0.1 }),
      copy: (at, hz, pan) => {
        bubble(at, 300, 0.34, { pan });
        bubble(at + 0.07, 430, 0.28, { pan });
      },
      merge: (at, hz, pan) => {
        air(at, 350, 1700, 0.16, 0.11, 0.1, { pan });
        thump(at + 0.15, 0.3, 150, { pan });
        bar(at + 0.155, hz, 0.24, 0.55, { pan, space: 0.35 });
        bar(at + 0.19, hz * 1.5, 0.15, 0.5, { pan, space: 0.35 });
      },
      recipe: (at, hz, pan) => {
        air(at, 300, 2000, 0.18, 0.16, 0.12, { pan });
        thump(at + 0.24, 0.32, 140, { pan });
        chord(at + 0.245, hz, [0, 7, 12], 0.2, 0.8, pan);
      },
      // A held breath, then the smoke clears over a warm chord.
      discover: (at, hz, pan) => {
        air(at, 240, 2400, 0.2, 0.38, 0.08, { pan, q: 1.4 });
        const open = at + 0.42;
        thump(open, 0.45, 110, { pan, space: 0.4 });
        air(open, 3200, 260, 0.2, 0.01, 0.75, { pan, space: 0.5 });
        chord(open + 0.01, hz, [0, 7, 12, 16, 19], 0.18, 1.4, pan);
        air(open + 0.05, 5200, 8200, 0.022, 0.12, 0.9, { type: "highpass", space: 0.7 });
      },
      first: (at, hz, pan) => {
        air(at, 160, 3200, 0.26, 0.6, 0.08, { pan, q: 1.6, space: 0.4 });
        tone(at, hz / 2, 0.09, 0.58, 0.1, { to: hz, glide: 0.62, space: 0.4 });
        const open = at + 0.65;
        thump(open, 0.6, 95, { pan, space: 0.5 });
        air(open, 4200, 200, 0.26, 0.01, 1.2, { pan, space: 0.6 });
        chord(open + 0.01, hz / 2, [0, 12, 19, 24, 28, 31, 36], 0.17, 2.2, pan);
        for (let i = 0; i < 11; i++) {
          const note = up(hz * 4, SCALE[i % SCALE.length] + (i % 3 === 2 ? 12 : 0));
          const when = open + 0.25 + i * 0.1 + between(0, 0.07);
          bar(when, note, 0.028 * between(0.5, 1), 0.8, { pan: between(-0.7, 0.7), space: 0.9 });
        }
      },
      // Two dull knocks on damp wood.
      fail: (at, hz, pan) => {
        for (const [wait, pitch, peak] of [
          [0, 165, 0.34],
          [0.1, 138, 0.28],
        ]) {
          tone(at + wait, pitch, peak, 0.002, 0.11, { pan, to: pitch * 0.8 });
          tone(at + wait, pitch * 2.7, peak * 0.25, 0.002, 0.035, { pan });
          air(at + wait, 900, 300, peak * 0.4, 0.001, 0.03, { pan });
        }
      },
      unsure: (at, hz, pan) => {
        tone(at, hz * 0.75, 0.28, 0.05, 0.4, { pan, space: 0.5 });
        air(at, 500, 260, 0.06, 0.05, 0.3, { pan, space: 0.4 });
      },
      poof: (at, hz, pan) => {
        air(at, 1500, 220, 0.24, 0.012, 0.26, { pan, q: 0.5, space: 0.3 });
        tone(at, 210, 0.28, 0.005, 0.12, { pan, to: 90 });
      },
      sweep: (at) => {
        air(at, 2200, 240, 0.24, 0.06, 0.55, { q: 0.6, space: 0.4 });
        air(at + 0.08, 900, 180, 0.14, 0.05, 0.5, { space: 0.4 });
      },
      arrive: (at, hz, pan) => bar(at, hz * 2, 0.24, 0.8, { pan, space: 0.7 }),
      open: (at, hz) => {
        air(at, 500, 1900, 0.07, 0.07, 0.12, { space: 0.3 });
        bar(at + 0.04, hz, 0.2, 0.5, { space: 0.4 });
      },
      tap: (at) => {
        air(at, 2100, 1400, 0.2, 0.001, 0.02, { q: 2 });
        tone(at, 340, 0.2, 0.002, 0.035, { to: 260 });
      },
      bubble: (at, hz, pan) =>
        bubble(at, between(190, 420), between(0.07, 0.16), { pan, space: 0.4 }),
    },
  };
}

// Returns { play, brew, getVolume, setVolume, isOn, toggle }. Browsers only allow sound after the first press
// or key, so it starts there.
export function createSounds() {
  const saved = platform.load(KEY) ?? {};
  const isVolume = Number.isFinite(saved.volume) && saved.volume >= 0 && saved.volume <= 1;
  let volume = isVolume ? saved.volume : 0.5;
  let isOn = saved.isOn !== false;
  let ctx = null;
  let kit = null;
  const lastPlayed = new Map();

  const loudness = () => volume ** 1.5; // closer to how ears judge it
  const save = () => platform.save(KEY, { volume, isOn });

  function wake() {
    if (!isOn || !window.AudioContext) return;
    if (!ctx) {
      ctx = new AudioContext();
      kit = createKit(ctx, loudness());
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
  }
  for (const type of ["pointerdown", "keydown"]) {
    window.addEventListener(type, wake, { capture: true });
  }

  // Plays a sound. `id` is the element it is about, and `x` its place in the window.
  function play(name, { id, x } = {}) {
    if (!isOn || !kit || document.hidden) return;
    const now = ctx.currentTime;
    if (now - (lastPlayed.get(name) ?? -1) < GAP) return;
    lastPlayed.set(name, now);
    const pan =
      x === undefined ? 0 : Math.max(-1, Math.min(1, (x / window.innerWidth) * 2 - 1)) * 0.5;
    kit.play[name](now + 0.005, noteOf(id), pan);
  }

  // Quiet bubbling while the AI thinks, at its own uneven pace. Returns a function that ends it.
  function brew(getX) {
    let timer;
    const next = () => {
      play("bubble", { x: getX() });
      timer = setTimeout(next, between(260, 900));
    };
    timer = setTimeout(next, 300);
    return () => clearTimeout(timer);
  }

  return {
    play,
    brew,
    isOn: () => isOn,
    getVolume: () => volume,
    setVolume(next) {
      volume = next;
      isOn = next > 0;
      wake();
      kit?.setVolume(loudness());
      save();
    },
    toggle() {
      isOn = !isOn;
      if (isOn && volume === 0) volume = 0.5;
      wake();
      kit?.setVolume(isOn ? loudness() : 0);
      save();
    },
  };
}
