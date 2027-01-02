// The progress bars at the top, one for each pair that the AI is working on. Collapsed, they stand side by
// side under one line of text. Expanded, each has its own row with the stage, the model, and the time.
import { platform } from "../platform.js";
import { animate, make } from "./tile.js";

const KEY = "fc.progress";
// How full the bar gets during each stage, and about how many seconds that stage lasts. The bar slows down
// on the way, so it keeps moving without claiming that the stage is over.
const STAGES = {
  submitted: { to: 0.1, seconds: 2, words: () => "Submitted" },
  sent: { to: 0.3, seconds: 8, words: (model) => `Waiting for ${model}` },
  thinking: { to: 0.65, seconds: 20, words: (model) => `${model} is thinking` },
  answering: { to: 0.9, seconds: 8, words: (model) => `${model} is answering` },
  checking: { to: 0.96, seconds: 2, words: () => "Checking the answer" },
};
const STAY = 4000; // ms that a finished row stays

// Such as "glm-5.4" for "openrouter/z-ai/glm-5.4".
const shortName = (model) => model?.split("/").at(-1) ?? "the AI";

export function mountProgress() {
  const $ = (id) => document.getElementById(id);
  const panel = $("progress");
  const list = $("progress-list");
  const toggle = $("progress-toggle");
  const rows = new Set();
  let timer = null;

  function expand(isOpen) {
    panel.classList.toggle("is-open", isOpen);
    toggle.setAttribute("aria-expanded", String(isOpen));
  }

  function render() {
    panel.hidden = rows.size === 0;
    const working = [...rows].filter((row) => !row.isDone);
    const [only] = working.length ? working : [...rows].slice(-1);
    $("progress-summary").textContent =
      working.length > 1
        ? `${working.length} combinations`
        : only
          ? `${only.pair}: ${only.words}`
          : "";
    for (const row of working) {
      row.time.textContent = `${Math.round((performance.now() - row.start) / 1000)} s`;
    }
    if (working.length) return (timer ??= setInterval(render, 1000));
    clearInterval(timer);
    timer = null;
  }

  // Adds a bar for a pair, such as "Fire + Robot". `onStage` takes { stage, model } (src/client/judge.js),
  // and `finish` ends it with a `look` (good, none, or bad) and the outcome in words.
  function track(pair) {
    const el = make("li", "progress-row");
    const text = make("span", "progress-stage");
    const time = make("span", "mono");
    const bar = make("div", "progress-bar");
    const fill = make("div", "progress-fill");
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-label", pair);
    bar.append(fill);
    el.append(make("span", "progress-pair", pair), text, time, bar);
    list.append(el);
    const row = { pair, time, words: "", start: performance.now(), isDone: false };
    rows.add(row);

    let base = 0; // where the newest request started
    let now = 0;
    let model;
    function show(to, seconds, words) {
      now = to;
      row.words = text.textContent = words;
      // The browser moves the bar on from wherever it is, also halfway through the last stage.
      fill.style.transitionDuration = `${seconds}s`;
      fill.style.transform = `scaleX(${to})`;
      bar.setAttribute("aria-valuenow", Math.round(to * 100));
      bar.setAttribute("aria-valuetext", words);
      render();
    }

    function onStage({ stage, model: asked }) {
      if (!Object.hasOwn(STAGES, stage)) return;
      const { to, seconds, words } = STAGES[stage];
      let line = words(shortName(asked ?? model));
      if (stage === "sent") {
        // Another model, or the same one again. The bar never goes back: it divides what is left.
        if (model) {
          base = now;
          line =
            asked === model ? `Asking ${shortName(asked)} again` : `Trying ${shortName(asked)}`;
        }
        model = asked;
      }
      show(base + (1 - base) * to, seconds, line);
    }

    function finish(look, words) {
      row.isDone = true;
      el.classList.add(`is-${look}`);
      show(1, 0.4, words);
      setTimeout(() => {
        animate(el, { opacity: [1, 0] }, { duration: 240, fill: "forwards" }, () => {
          el.remove();
          rows.delete(row);
          render();
        });
      }, STAY);
    }

    show(0, 0, "Submitted");
    void fill.offsetWidth; // start from empty
    onStage({ stage: "submitted" });
    return { onStage, finish };
  }

  toggle.addEventListener("click", () => {
    const isOpen = !panel.classList.contains("is-open");
    expand(isOpen);
    platform.save(KEY, isOpen);
  });
  expand(platform.load(KEY) === true);
  return track;
}
