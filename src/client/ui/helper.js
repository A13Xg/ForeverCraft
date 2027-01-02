// The review helper (ADR 0015): exports recipes for an AI to judge, checks and imports its answers, and lists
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
  const say = (text) => (message.textContent = text);

  // ---------- export ----------

  const getExport = () => {
    const list = exportReview(getContent(), Number(amount.value) || Infinity);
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
  $("helper-check").addEventListener("click", check);
  files.addEventListener("change", readFile);
  for (const kind of ["approved", "denied"]) {
    $(`helper-${kind}`).addEventListener("toggle", renderDecided);
  }
  $("helper-button").addEventListener("click", () => {
    const { count } = exportReview(getContent());
    say(`${plural(count)} the helper has not looked at yet.`);
    preview.replaceChildren();
    renderDecided();
    dialog.showModal();
  });
}
