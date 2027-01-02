// The review helper (ADR 0015): asks a model about recipes or exports them, checks the answers, and lists
// what it decided, so that a person can overrule it. Part of the admin menu.
import { applyReview, isAuto } from "../core/content.js";
import { exportReview, parseReview, planReview } from "../core/review.js";
import { make } from "./tile.js";

const TITLES = { approve: "Auto-approve", deny: "Auto-deny", leave: "Left for you" };
const plural = (n) => `${n} recipe${n === 1 ? "" : "s"}`;

// `getContent` returns the content now. `commit(plan, title, describe)` saves decisions, and resolves to true.
export function mountHelper({ getContent, commit }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("helper-dialog");
  const which = $("helper-which");
  const effort = $("helper-effort");
  const amount = $("helper-amount");
  const input = $("helper-input");
  const files = $("helper-files");
  const preview = $("helper-preview");
  const message = $("helper-message");
  const askButton = $("helper-ask");
  let limits = { most: 50, mostDeep: 20 }; // recipes in one question
  let strong = []; // models for a second look, best first
  let asking = null; // an AbortController while a model is asked
  const say = (text) => (message.textContent = text);

  // ---------- export ----------

  const isAgain = () => which.value === "again";
  const getList = () =>
    exportReview(getContent(), { most: Number(amount.value) || Infinity, again: isAgain() });

  // Shows how many recipes each choice has.
  function renderWhich() {
    const names = { new: "Not looked at yet", again: "Marked unsure" };
    for (const option of which.options) {
      const { count } = exportReview(getContent(), { again: option.value === "again" });
      option.textContent = `${names[option.value]} (${count})`;
    }
  }

  // A second pass starts with a strong model that thinks deeply, and a first one with the usual model.
  function suggestModel() {
    const { options } = $("helper-model");
    const best = [...options].find(({ value }) => strong.includes(value));
    $("helper-model").value = ((isAgain() && best) || options[0])?.value ?? "";
    effort.value = isAgain() ? "high" : "low";
  }

  const getExport = () => {
    const list = getList();
    return { count: list.count, text: `${JSON.stringify(list, null, 1)}\n` };
  };

  function download() {
    const { count, text } = getExport();
    const link = make("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    link.download = "forevercraft-review.json";
    link.click();
    URL.revokeObjectURL(link.href);
    say(`Exported ${plural(count)}.`);
  }

  async function copy() {
    const { count, text } = getExport();
    try {
      await navigator.clipboard.writeText(text);
      say(`Copied ${plural(count)}.`);
    } catch {
      say("The browser does not allow copying here. Download the file instead.");
    }
  }

  // ---------- ask ----------

  // Without a usable key there are no models, and only the export is left.
  async function loadModels() {
    const res = await fetch("./admin/helper").catch(() => null);
    const { models = [], ...rest } = res?.ok ? await res.json() : {};
    limits = { ...limits, ...rest };
    strong = rest.strong ?? [];
    const picked = $("helper-model").value;
    $("helper-model").replaceChildren(
      ...models.map((model) => {
        const option = make("option", "", strong.includes(model) ? `${model} (strong)` : model);
        option.value = model;
        return option;
      }),
    );
    if (models.includes(picked)) $("helper-model").value = picked;
    else suggestModel();
    $("helper-ask-row").hidden = models.length === 0;
  }

  const lines = $("helper-log-lines");
  const clock = () => new Date().toLocaleTimeString([], { hour12: false });
  const secondsSince = (start) => Math.round((Date.now() - start) / 1000);

  // Adds a line to the log. It follows the newest line, unless the admin has scrolled up to read.
  function logLine(text, kind) {
    const isAtEnd = lines.scrollHeight - lines.scrollTop - lines.clientHeight < 20;
    lines.append(make("li", `is-${kind}`, text));
    if (isAtEnd) lines.scrollTop = lines.scrollHeight;
  }

  // Runs a question with a line that counts the seconds, because a model can be silent for minutes.
  async function withTimer(text, run) {
    const now = $("helper-log-now");
    const start = Date.now();
    const show = () => (now.textContent = `${text} ${secondsSince(start)} s`);
    show();
    const timer = setInterval(show, 1000);
    try {
      return await run();
    } finally {
      clearInterval(timer);
      now.textContent = "";
    }
  }

  function logAnswer({ list, tokens }, start) {
    const count = (decision) => list.recipes.filter((r) => r.decision === decision).length;
    for (const { pair, makes, decision, reason } of list.recipes) {
      logLine(
        `  ${decision ?? "no answer"}: ${pair} = ${makes}${reason ? ` (${reason})` : ""}`,
        decision ?? "error",
      );
    }
    logLine(
      `${clock()} Answered in ${secondsSince(start)} s: ${count("approve")} approve, ${count("deny")} deny, ` +
        `${count("unsure")} unsure. ${tokens.input.toLocaleString()} tokens in, ${tokens.output.toLocaleString()} out.`,
      "step",
    );
  }

  async function askOnce(question, signal) {
    const res = await fetch("./admin/helper", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(question),
      signal,
    });
    const answer = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(answer.error ?? "the server did not answer");
    return answer;
  }

  // Asks about the list in parts, and puts what came back in the field, as if it was pasted. When a part
  // fails or is stopped, the parts before it are kept.
  async function ask() {
    if (asking) return asking.abort();
    const list = getList();
    if (!list.count) return say("There is nothing left to ask about.");
    const settings = { model: $("helper-model").value, effort: effort.value };
    const most = settings.effort === "high" ? limits.mostDeep : limits.most;
    asking = new AbortController();
    const { signal } = asking;
    askButton.textContent = "Stop";
    $("helper-check").disabled = true;
    preview.replaceChildren();
    const parts = Math.ceil(list.count / most);
    const began = Date.now();
    lines.replaceChildren();
    $("helper-log").hidden = false;
    logLine(
      `${clock()} ${settings.model}, ${effort.selectedOptions[0].text.toLowerCase()}: ${isAgain() ? "a second pass over " : ""}${plural(list.count)} in ${parts} question${parts === 1 ? "" : "s"}.`,
      "step",
    );
    const recipes = [];
    const tokens = { input: 0, output: 0 };
    let trouble = "";
    try {
      for (let i = 0; i < list.count; i += most) {
        const part = list.recipes.slice(i, i + most).map(({ id }) => id);
        const range = `${i + 1} to ${i + part.length} of ${list.count}`;
        const start = Date.now();
        say(`Asking about ${range}. This can take a few minutes.`);
        logLine(`${clock()} Question ${i / most + 1} of ${parts}: sent recipes ${range}.`, "step");
        const answer = await withTimer("Waiting for the model…", () =>
          askOnce({ ...settings, ids: part }, signal),
        );
        logAnswer(answer, start);
        recipes.push(...answer.list.recipes);
        tokens.input += answer.tokens.input;
        tokens.output += answer.tokens.output;
      }
    } catch (err) {
      trouble = signal.aborted ? "Stopped." : `No answer: ${err.message}.`;
      logLine(`${clock()} ${trouble}`, "error");
    }
    logLine(
      `${clock()} Finished after ${secondsSince(began)} s with ${recipes.length} of ${list.count}. Nothing is saved yet.`,
      "step",
    );
    asking = null;
    askButton.textContent = "Ask";
    $("helper-check").disabled = false;
    if (!recipes.length) return say(trouble);
    input.value = JSON.stringify({ ...list, count: recipes.length, recipes }, null, 1);
    check();
    const used = `${tokens.input.toLocaleString()} tokens in, ${tokens.output.toLocaleString()} out`;
    say(
      `${trouble} Got ${recipes.length} of ${list.count} (${used}). Nothing is saved yet.`.trim(),
    );
  }

  // ---------- import ----------

  // A line for each decision of the model, with a field to change it before it is saved.
  function createDecisions(kind, decided, changes, onChange) {
    const box = make("details", "fold");
    const summary = make("summary");
    const list = make("ul", "fold-body");
    const ids = Object.keys(decided);
    const byId = new Map(getContent().recipes.map((r) => [r.id, r]));
    const showCount = () => {
      const changed = ids.filter((id) => changes.has(id)).length;
      summary.textContent = `${TITLES[kind]}: ${ids.length}${changed ? ` (${changed} changed by you)` : ""}`;
    };
    for (const id of ids) {
      const title = pairText(byId.get(id));
      const row = make("li", "decision");
      const field = make("select", "field");
      field.setAttribute("aria-label", `Decision for ${title}`);
      for (const [value, text] of [
        ["approve", "Approve"],
        ["deny", "Deny"],
        ["leave", "Leave for review"],
      ]) {
        const option = make("option", "", text);
        option.value = value;
        option.selected = value === kind;
        field.append(option);
      }
      field.addEventListener("change", () => {
        if (field.value === kind) changes.delete(id);
        else changes.set(id, field.value);
        row.classList.toggle("is-changed", changes.has(id));
        showCount();
        onChange();
      });
      row.append(make("span", "", `${title} (${decided[id]})`), field);
      list.append(row);
    }
    showCount();
    box.append(summary, list);
    return box;
  }

  // What is saved: what the model decided counts as automatic, and what was changed here as decided by a person.
  function withChanges(auto, changes) {
    const plan = { approve: [], deny: [], auto: { approve: {}, deny: {}, leave: {} } };
    for (const [kind, decided] of Object.entries(auto)) {
      for (const [id, why] of Object.entries(decided)) {
        const change = changes.get(id);
        if (!change || change === "leave") plan.auto[change ?? kind][id] = why;
        else plan[change].push(id);
      }
    }
    return plan;
  }

  function createLines(title, lines) {
    const box = make("details", "fold");
    const list = make("ul", "fold-body");
    list.append(...lines.map((line) => make("li", "", line)));
    box.append(make("summary", "", `${title}: ${lines.length}`), list);
    return box;
  }

  const pairText = ({ inputs, output }) => {
    const name = (id) => getContent().items.find((item) => item.id === id).name;
    return `${inputs.map(name).join(" + ")} = ${name(output)}`;
  };

  // Shows what the list would do. Nothing is saved before "Apply".
  function check() {
    preview.replaceChildren();
    let plan;
    try {
      plan = planReview(getContent(), parseReview(input.value));
    } catch (err) {
      return say(`Cannot use it: ${err.message}.`);
    }
    const { auto, problems } = plan;
    const changes = new Map(); // recipe ids to what the admin wants instead
    const effect = make("p", "flow-warning");
    const showEffect = () => {
      const { items } = applyReview(getContent(), withChanges(auto, changes)).removed;
      effect.textContent = items.length
        ? `This also removes ${items.map((item) => item.name).join(", ")}, because nothing else makes it.`
        : "";
    };
    const total = Object.values(auto).flatMap(Object.keys).length;
    const apply = make("button", "button button-primary", `Apply to ${plural(total)}`);
    apply.type = "button";
    apply.disabled = total === 0;
    apply.addEventListener("click", async () => {
      apply.disabled = true;
      const decided = withChanges(auto, changes);
      const counts = Object.values(decided.auto).map((d) => Object.keys(d).length);
      const own = decided.approve.length + decided.deny.length;
      const done =
        `Auto-approved ${counts[0]}, auto-denied ${counts[1]}, and left ${counts[2]} for you.` +
        (own ? ` You approved ${decided.approve.length} and denied ${decided.deny.length}.` : "");
      if (!(await commit(decided, "The imported list", () => done))) {
        apply.disabled = false;
        return say("Not saved. Close this window to see why.");
      }
      input.value = "";
      preview.replaceChildren();
      renderDecided();
      say(`${done} Undo is in the Review window.`);
    });
    preview.append(
      apply,
      effect,
      ...Object.keys(TITLES).map((kind) => createDecisions(kind, auto[kind], changes, showEffect)),
      createLines("Problems, not changed", problems),
    );
    say("Nothing is saved yet. Open a line to look inside, and to change a decision.");
  }

  async function readFile() {
    const [file] = files.files;
    if (!file) return;
    input.value = await file.text();
    files.value = ""; // so the same file can be picked again
    check();
  }

  // ---------- what the helper decided ----------

  // The two lists. Each has what nobody has looked at, and under it a folded list of what was acknowledged.
  const SECTIONS = {
    approved: {
      all: () => getContent().recipes.filter(isAuto),
      state: "Auto-approved",
      label: "Deny instead",
      plan: (id) => ({ deny: [id] }),
      done: "Denied",
    },
    denied: {
      all: () => getContent().denied,
      state: "Auto-denied",
      label: "Approve instead",
      plan: (id) => ({ restore: [id] }),
      done: "Approved",
    },
  };

  // Saves one after another, so that quick clicks all count.
  let turn = Promise.resolve();
  const inTurn = (run) => (turn = turn.then(run, run));

  // A decision is done, so a row only offers to overrule it, or to say that it was looked at.
  function createRow(kind, recipe) {
    const { state, label, plan, done } = SECTIONS[kind];
    const row = make("li", "decided");
    const title = pairText(recipe);
    const button = make("button", "button button-quiet", label);
    button.type = "button";
    button.setAttribute("aria-label", `${label}: ${title}`);
    button.addEventListener("click", async () => {
      const describe = (items) =>
        `${done} ${title}.` +
        (items.length ? ` Also removed: ${items.map((item) => item.name).join(", ")}.` : "");
      if (!(await inTurn(() => commit(plan(recipe.id), title, describe)))) return say("Not saved.");
      row.remove();
      renderCounts();
      say(`${done} ${title}. Undo is in the Review window.`);
    });
    // Only worked out when somebody is about to press it, because there can be a thousand rows.
    const warn = () => {
      const lost = applyReview(getContent(), plan(recipe.id)).removed.items;
      if (lost.length) button.title = `Also removes ${lost.map((item) => item.name).join(", ")}`;
    };
    button.addEventListener("pointerenter", warn, { once: true });
    button.addEventListener("focus", warn, { once: true });
    row.append(
      make("span", "decided-pair", title),
      make("span", "review-kind", `${state}: ${recipe.why}`),
      button,
    );
    if (recipe.seen) return row;
    const check = make("button", "button button-check", "✓");
    check.type = "button";
    check.title = "Acknowledge";
    check.setAttribute("aria-label", `Acknowledge: ${title}`);
    check.addEventListener("click", async () => {
      check.disabled = true;
      if (!(await acknowledge([recipe.id], title))) return (check.disabled = false);
      const next = row.nextElementSibling ?? row.previousElementSibling;
      check.remove();
      row.remove();
      if ($(`helper-${kind}-seen`).open) $(`helper-${kind}-seen-list`).prepend(row);
      renderCounts();
      next?.querySelector(".button-check")?.focus();
    });
    row.append(check);
    return row;
  }

  async function acknowledge(ids, title) {
    const done = `Acknowledged ${title}.`;
    const isSaved = await inTurn(() => commit({ acknowledge: ids }, title, () => done));
    say(isSaved ? `${done} Undo is in the Review window.` : "Not saved.");
    return isSaved;
  }

  const split = (kind) => {
    const all = SECTIONS[kind].all();
    return { open: all.filter((r) => !r.seen), seen: all.filter((r) => r.seen) };
  };

  function renderCounts() {
    for (const kind of Object.keys(SECTIONS)) {
      const { open, seen } = split(kind);
      $(`helper-${kind}-count`).textContent = open.length;
      $(`helper-${kind}-seen-count`).textContent = seen.length;
      $(`helper-${kind}-all`).hidden = open.length === 0;
    }
  }

  // The rows are only built for an open list, because there can be a thousand.
  function renderDecided() {
    renderCounts();
    renderWhich();
    for (const kind of Object.keys(SECTIONS)) {
      const { open, seen } = split(kind);
      const isOpen = $(`helper-${kind}`).open;
      const fill = (id, recipes) =>
        $(id).replaceChildren(...recipes.map((r) => createRow(kind, r)));
      fill(`helper-${kind}-list`, isOpen ? open : []);
      fill(`helper-${kind}-seen-list`, isOpen && $(`helper-${kind}-seen`).open ? seen : []);
    }
  }

  // "Acknowledge all" asks first, in a small bubble right at the button.
  const sure = $("helper-sure");
  let allOf = null;
  for (const kind of Object.keys(SECTIONS)) {
    $(`helper-${kind}-all`).addEventListener("click", (e) => {
      allOf = kind;
      const { right, bottom } = e.currentTarget.getBoundingClientRect();
      $("helper-sure-text").textContent = `All ${split(kind).open.length}, are you sure?`;
      sure.showPopover();
      sure.style.left = `${Math.max(8, right - sure.offsetWidth)}px`;
      sure.style.top = `${Math.min(bottom + 6, window.innerHeight - sure.offsetHeight - 8)}px`;
      $("helper-sure-yes").focus();
    });
  }
  $("helper-sure-no").addEventListener("click", () => sure.hidePopover());
  $("helper-sure-yes").addEventListener("click", async () => {
    sure.hidePopover();
    const ids = split(allOf).open.map((r) => r.id);
    if (await acknowledge(ids, plural(ids.length))) renderDecided();
  });

  $("helper-download").addEventListener("click", download);
  $("helper-copy").addEventListener("click", copy);
  which.addEventListener("change", suggestModel);
  askButton.addEventListener("click", ask);
  $("helper-check").addEventListener("click", check);
  files.addEventListener("change", readFile);
  for (const kind of ["approved", "denied"]) {
    $(`helper-${kind}`).addEventListener("toggle", renderDecided);
    $(`helper-${kind}-seen`).addEventListener("toggle", renderDecided);
  }
  $("helper-button").addEventListener("click", () => {
    if (!asking) {
      const unsure = exportReview(getContent(), { again: true }).count;
      const { count } = exportReview(getContent());
      say(`${plural(count)} the helper has not looked at yet, and ${unsure} marked unsure.`);
      preview.replaceChildren();
      loadModels();
    }
    renderDecided();
    dialog.showModal();
  });
  return { isAsking: () => !!asking };
}
