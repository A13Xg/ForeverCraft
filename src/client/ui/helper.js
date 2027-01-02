// The review helper (ADR 0015): asks a model about recipes or exports them, checks the answers, and lists
// what it decided, so that a person can overrule it. Part of the admin menu.
import { applyReview, isAuto } from "../core/content.js";
import { exportReview, parseReview, planReview } from "../core/review.js";
import { make } from "./tile.js";

const plural = (n) => `${n} recipe${n === 1 ? "" : "s"}`;

// `getContent` returns the content now. `commit(plan, title, describe)` saves decisions, and resolves to true.
export function mountHelper({ getContent, commit }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("helper-dialog");
  const amount = $("helper-amount");
  const input = $("helper-input");
  const files = $("helper-files");
  const preview = $("helper-preview");
  const message = $("helper-message");
  const askButton = $("helper-ask");
  let most = 50; // recipes in one question
  let asking = null; // an AbortController while a model is asked
  const say = (text) => (message.textContent = text);

  // ---------- export ----------

  const getList = () => exportReview(getContent(), { most: Number(amount.value) || Infinity });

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
    most = rest.most ?? most;
    const picked = $("helper-model").value;
    $("helper-model").replaceChildren(
      ...models.map((model) => {
        const option = make("option", "", model);
        option.value = model;
        return option;
      }),
    );
    if (models.includes(picked)) $("helper-model").value = picked;
    $("helper-ask-row").hidden = models.length === 0;
  }

  async function askOnce(model, ids, signal) {
    const res = await fetch("./admin/helper", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, ids }),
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
    asking = new AbortController();
    const { signal } = asking;
    askButton.textContent = "Stop";
    $("helper-check").disabled = true;
    preview.replaceChildren();
    const recipes = [];
    const tokens = { input: 0, output: 0 };
    let trouble = "";
    try {
      for (let i = 0; i < list.count; i += most) {
        const part = list.recipes.slice(i, i + most).map(({ id }) => id);
        const range = `${i + 1} to ${i + part.length} of ${list.count}`;
        say(`Asking about ${range}. This can take a few minutes.`);
        const answer = await askOnce($("helper-model").value, part, signal);
        recipes.push(...answer.list.recipes);
        tokens.input += answer.tokens.input;
        tokens.output += answer.tokens.output;
      }
    } catch (err) {
      trouble = signal.aborted ? "Stopped." : `No answer: ${err.message}.`;
    }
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
    const byId = new Map(getContent().recipes.map((r) => [r.id, r]));
    const linesOf = (decided) =>
      Object.entries(decided).map(([id, why]) => `${pairText(byId.get(id))} (${why})`);
    const total = Object.values(auto).flatMap(Object.keys).length;
    const apply = make("button", "button button-primary", `Apply to ${plural(total)}`);
    apply.type = "button";
    apply.disabled = total === 0;
    apply.addEventListener("click", async () => {
      apply.disabled = true;
      const counts = [auto.approve, auto.deny, auto.leave].map((d) => Object.keys(d).length);
      const done = `Auto-approved ${counts[0]}, auto-denied ${counts[1]}, and left ${counts[2]} for you.`;
      if (!(await commit({ auto }, "The imported list", () => done))) {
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
      createLines("Auto-approve", linesOf(auto.approve)),
      createLines("Auto-deny", linesOf(auto.deny)),
      createLines("Left for you", linesOf(auto.leave)),
      createLines("Problems, not changed", problems),
    );
    say("Nothing is saved yet. Open a line to look inside.");
  }

  async function readFile() {
    const [file] = files.files;
    if (!file) return;
    input.value = await file.text();
    files.value = ""; // so the same file can be picked again
    check();
  }

  // ---------- what the helper decided ----------

  // A decision is done, so a row only offers to overrule it: a button with `label` that saves `plan`.
  function createRow(recipe, { state, label, plan, done }) {
    const row = make("li", "decided");
    const title = pairText(recipe);
    const button = make("button", "button button-quiet", label);
    button.type = "button";
    button.setAttribute("aria-label", `${label}: ${title}`);
    button.addEventListener("click", async () => {
      const describe = (items) =>
        `${done} ${title}.` +
        (items.length ? ` Also removed: ${items.map((item) => item.name).join(", ")}.` : "");
      if (!(await commit(plan, title, describe))) return say("Not saved.");
      row.remove();
      renderCounts();
      say(`${done} ${title}. Undo is in the Review window.`);
    });
    const lost = applyReview(getContent(), plan).removed.items;
    if (lost.length) button.title = `Also removes ${lost.map((item) => item.name).join(", ")}`;
    row.append(
      make("span", "decided-pair", title),
      make("span", "review-kind", `${state}: ${recipe.why}`),
      button,
    );
    return row;
  }

  const autoApproved = () => getContent().recipes.filter(isAuto);

  function renderCounts() {
    $("helper-approved-count").textContent = autoApproved().length;
    $("helper-denied-count").textContent = getContent().denied.length;
  }

  // The rows are only built for an open list, because there can be a thousand.
  function renderDecided() {
    renderCounts();
    const fill = (kind, recipes, overrule) => {
      const rows = $(`helper-${kind}`).open ? recipes : [];
      $(`helper-${kind}-list`).replaceChildren(
        ...rows.map((recipe) => createRow(recipe, overrule(recipe))),
      );
    };
    fill("approved", autoApproved(), ({ id }) => ({
      state: "Auto-approved",
      label: "Deny instead",
      plan: { deny: [id] },
      done: "Denied",
    }));
    fill("denied", getContent().denied, ({ id }) => ({
      state: "Auto-denied",
      label: "Approve instead",
      plan: { restore: [id] },
      done: "Approved",
    }));
  }

  $("helper-download").addEventListener("click", download);
  $("helper-copy").addEventListener("click", copy);
  askButton.addEventListener("click", ask);
  $("helper-check").addEventListener("click", check);
  files.addEventListener("change", readFile);
  for (const kind of ["approved", "denied"]) {
    $(`helper-${kind}`).addEventListener("toggle", renderDecided);
  }
  $("helper-button").addEventListener("click", () => {
    const { count } = exportReview(getContent());
    if (!asking) {
      say(`${plural(count)} the helper has not looked at yet.`);
      preview.replaceChildren();
      loadModels();
    }
    renderDecided();
    dialog.showModal();
  });
}
