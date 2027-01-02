// The admin menu: settle clashes, and approve, deny, or suggest something else for new recipes, in a list
// or one element at a time (auto-workflow).
// It needs a server started with `npm run admin`, and the code from the info window (info.js).
import { applyReview, groupClashes, isPending, listSuggestions } from "../core/content.js";
import { pairKey } from "../core/resolver.js";
import { mountHelper } from "./helper.js";
import { make, setTileContent } from "./tile.js";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export async function mountAdmin({ itemJson, recipeJson, announce }) {
  const status = await fetch("./admin/status").then(
    (res) => (res.ok ? res.json() : {}),
    () => ({}),
  );
  if (!status.admin) return { isAvailable: false, show() {} };

  const $ = (id) => document.getElementById(id);
  const button = $("admin-button");
  const dialog = $("admin-dialog");
  const list = $("admin-list");
  const flow = $("admin-flow");
  const flowButton = $("admin-flow-button");
  const undoButton = $("admin-undo");
  const message = $("admin-message");

  const getReview = (file, empty) =>
    fetch(`./data/review/${file}.json`).then((res) => (res.ok ? res.json() : empty));
  const [clashes, suggestions, denied] = await Promise.all([
    getReview("clashes", []),
    getReview("suggestions", {}),
    getReview("auto-denied", []),
  ]);
  let content = { items: itemJson, recipes: recipeJson, clashes, suggestions, denied };
  let isFlow = false;
  let position = 0; // which queued element is current
  let busy = false;
  let changed = false; // the running game no longer matches the data
  const history = []; // { content, key, title } from before each decision, newest last
  const unticked = new Set(); // recipe ids

  const itemOf = (id) => content.items.find((item) => item.id === id);
  const name = (id) => itemOf(id).name;

  // What is left to review, clashes first:
  // { key, clash } for a pair with more than one idea, and
  // { key, id, pending } for an element with new recipes. A recipe in a clash is settled there.
  // Pairs with a suggestion are left out until a sweep has answered it.
  function queue() {
    const choices = groupClashes(content);
    const isWaiting = (key) => key in content.suggestions;
    const inClash = new Set(choices.map(({ current }) => current));
    const groups = new Map();
    for (const recipe of content.recipes) {
      if (!isPending(recipe) || inClash.has(recipe) || isWaiting(pairKey(recipe.inputs))) continue;
      groups.set(recipe.output, [...(groups.get(recipe.output) ?? []), recipe]);
    }
    return [
      ...choices.filter(({ key }) => !isWaiting(key)).map((clash) => ({ key: clash.key, clash })),
      ...[...groups].map(([id, pending]) => ({ key: id, id, pending })),
    ];
  }

  // What a decision does. Unticked recipes are denied either way.
  function planFor(pending, isApprove) {
    const isKept = (r) => isApprove && !unticked.has(r.id);
    return {
      approve: pending.filter(isKept).map((r) => r.id),
      deny: pending.filter((r) => !isKept(r)).map((r) => r.id),
    };
  }

  const alsoRemoved = (id, plan) =>
    applyReview(content, plan).removed.items.filter((item) => item.id !== id);

  const pairName = ({ inputs }) => inputs.map(name).join(" + ");

  const listNames = (items, most = 8) => {
    const names = items.slice(0, most).map((item) => item.name);
    if (items.length > most) names.push(`${items.length - most} more`);
    return names.join(", ");
  };

  function say(text) {
    message.textContent = text;
    announce(text);
  }

  // Returns true when the server saved it.
  async function post(path, body) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    if (res?.ok) return true;
    const answer = await res?.json().catch(() => null);
    say(`Not saved: ${answer?.error ?? "the server did not answer"}.`);
    return false;
  }

  // ---------- rendering ----------

  // A ticked box for each way to make the element.
  function createPicks(pending, onChange, createLabel) {
    const picks = make("div", "picks");
    for (const recipe of pending) {
      const label = make("label");
      const box = make("input");
      box.type = "checkbox";
      box.value = recipe.id;
      box.checked = !unticked.has(recipe.id);
      box.addEventListener("change", () => {
        if (box.checked) unticked.delete(recipe.id);
        else unticked.add(recipe.id);
        onChange?.();
      });
      label.append(box, ...createLabel(recipe));
      if (recipe.why) label.append(make("span", "review-kind", `Helper: ${recipe.why}`));
      picks.append(label);
    }
    return picks;
  }

  function createActions(id, className = "review-actions") {
    const actions = make("div", className);
    for (const [isApprove, text] of [
      [false, "Deny"],
      [true, "Approve"],
    ]) {
      const action = make("button", `button button-${text.toLowerCase()}`, text);
      action.type = "button";
      action.setAttribute("aria-label", `${text} ${name(id)}`);
      action.addEventListener("click", () => decide(id, isApprove));
      actions.append(action);
    }
    return actions;
  }

  const kindOf = (id) =>
    content.recipes.some((r) => r.output === id && !isPending(r)) ? "New recipes" : "New element";

  // One button for each result a pair could have, and one for none of them.
  function createChoices(clash) {
    const { key, current, ideas } = clash;
    const choices = make("div", "choices");
    [current, ...ideas].forEach(({ output }, i) => {
      const choice = make("button", "choice");
      choice.type = "button";
      setTileContent(choice, itemOf(output));
      const isNow = output === current.output;
      choice.append(make("span", "review-kind", isNow ? "In the game now" : "New idea"));
      const lost = applyReview(content, { picks: { [key]: output } }).removed.items;
      if (lost.length) {
        choice.append(make("span", "choice-lost", `Removes ${listNames(lost, 4)}`));
      }
      choice.append(make("kbd", "", i + 1));
      choice.setAttribute("aria-label", `${pairName(clash)} makes ${name(output)}`);
      choice.addEventListener("click", () => settle(clash, output));
      choices.append(choice);
    });
    return choices;
  }

  function createNeither(clash) {
    const neither = make("button", "button button-deny", "None of these");
    neither.type = "button";
    neither.setAttribute("aria-label", `${pairName(clash)} makes none of these`);
    neither.addEventListener("click", () => settle(clash, null));
    return neither;
  }

  // A word for what the pair should make instead. onSuggest gets the typed text.
  function createCustom(label, onSuggest) {
    const form = make("form", "custom");
    const field = make("input", "field");
    field.type = "text";
    field.maxLength = 40;
    field.placeholder = "Custom result";
    field.autocomplete = "off";
    field.setAttribute("aria-label", `Suggest what ${label} should make`);
    field.setAttribute("list", "admin-names");
    const send = make("button", "button", "Suggest");
    send.type = "submit";
    form.append(field, send);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (field.value.trim()) onSuggest(field.value.trim());
      else field.focus();
    });
    return form;
  }

  const customFor = ({ id, pending, clash }) =>
    clash
      ? createCustom(pairName(clash), (word) => suggest(clash.key, pairName(clash), [clash], word))
      : createCustom(`the recipes for ${name(id)}`, (word) =>
          suggest(
            id,
            name(id),
            pending.filter((r) => !unticked.has(r.id)),
            word,
          ),
        );

  // In the list the field for a suggestion is out of the way until it is asked for.
  function createSuggest(entry) {
    const form = customFor(entry);
    form.hidden = true;
    const open = make("button", "button button-quiet", "Suggest…");
    open.type = "button";
    open.setAttribute("aria-expanded", "false");
    open.addEventListener("click", () => {
      form.hidden = !form.hidden;
      open.setAttribute("aria-expanded", String(!form.hidden));
      if (!form.hidden) form.querySelector(".field").focus();
    });
    return { open, form };
  }

  // A suggestion that no sweep has answered yet.
  function createWaitingCard({ key, inputs, now, word }) {
    const card = make("li", "review-waiting");
    const title = pairName({ inputs });
    const back = make("button", "button button-quiet", "Take back");
    back.type = "button";
    back.setAttribute("aria-label", `Take back the suggestion for ${title}`);
    back.addEventListener("click", () =>
      commit({ suggest: { [key]: null } }, key, title, () => `${title} is back in the queue.`),
    );
    const subject = make("div", "review-subject");
    subject.append(
      make("span", "name", title),
      make("span", "review-kind", `Makes ${name(now)} now`),
    );
    const idea = make("div");
    idea.append(
      make("span", "waiting-word", word),
      make("span", "review-kind", " waiting for the next sweep"),
    );
    card.append(subject, idea, back);
    return card;
  }

  function createCard(entry) {
    if (!entry.clash) return createElementCard(entry);
    const card = make("li", "review");
    card.tabIndex = -1;
    const subject = make("div", "review-subject");
    subject.append(
      make("span", "name", pairName(entry.clash)),
      make("span", "review-kind", "Pick one result"),
    );
    const { open, form } = createSuggest(entry);
    const actions = make("div", "review-actions");
    actions.append(open, createNeither(entry.clash));
    card.append(subject, createChoices(entry.clash), actions, form);
    return card;
  }

  function createElementCard(entry) {
    const { id, pending } = entry;
    const card = make("li", "review");
    card.tabIndex = -1;
    const subject = make("div", "review-subject has-emoji");
    setTileContent(subject, itemOf(id));
    subject.append(make("span", "review-kind", kindOf(id)));
    const { open, form } = createSuggest(entry);
    const actions = createActions(id);
    actions.prepend(open);
    const picks = createPicks(pending, null, (r) => [make("span", "", pairName(r))]);
    card.append(subject, picks, actions, form);
    return card;
  }

  function createChip(id) {
    const chip = make("span", "chip");
    setTileContent(chip, itemOf(id));
    return chip;
  }

  // The auto-workflow: one element, filling the dialog.
  function renderFlow(groups) {
    if (groups.length === 0) {
      const waiting = Object.keys(content.suggestions).length;
      flow.replaceChildren(
        make("p", "flow-done", "✓ Everything is reviewed"),
        make("p", "flow-question", waiting ? `${waiting} suggested, waiting for a sweep` : ""),
      );
      return;
    }
    const { id, pending, clash } = groups[position];
    if (clash) {
      const pair = make("div", "flow-pair");
      pair.append(
        createChip(clash.inputs[0]),
        make("span", "plus", "+"),
        createChip(clash.inputs[1]),
      );
      const question = make("p", "flow-question", "What should this make?");
      const choices = createChoices(clash);
      const actions = make("div", "flow-actions flow-actions-one");
      actions.append(createNeither(clash));
      flow.replaceChildren(pair, question, choices, customFor(groups[position]), actions);
      return;
    }
    const hero = make("div", "flow-hero");
    setTileContent(hero, itemOf(id));
    hero.append(make("span", "review-kind", kindOf(id)));

    const warning = make("p", "flow-warning");
    const actions = createActions(id, "flow-actions");
    const update = () => {
      const { approve } = planFor(pending, true);
      const [deny, ok] = actions.children;
      ok.disabled = approve.length === 0;
      const isAll = approve.length === pending.length;
      ok.textContent = isAll ? "Approve" : `Approve ${approve.length} of ${pending.length}`;
      deny.textContent = pending.length > 1 ? "Deny all" : "Deny";
      const lost = alsoRemoved(id, planFor(pending, false));
      warning.textContent = lost.length
        ? `Denying also removes ${lost.length} that need ${name(id)}: ${listNames(lost)}.`
        : "";
      const lostAnyway = isAll || !approve.length ? [] : alsoRemoved(id, planFor(pending, true));
      if (lostAnyway.length) {
        warning.textContent += ` Approving without the unticked also removes ${listNames(lostAnyway)}.`;
      }
    };
    const picks = createPicks(pending, update, (r) => [
      createChip(r.inputs[0]),
      make("span", "plus", "+"),
      createChip(r.inputs[1]),
    ]);
    update();
    flow.replaceChildren(hero, picks, warning, customFor(groups[position]), actions);
  }

  function render() {
    const groups = queue();
    position = Math.max(0, Math.min(position, groups.length - 1));
    const count = groups.reduce((sum, { pending }) => sum + (pending?.length ?? 1), 0);
    const clashCount = groups.filter(({ clash }) => clash).length;
    $("admin-count").textContent = count;
    $("admin-summary").textContent =
      groups.length === 0
        ? "Nothing to review"
        : isFlow
          ? `${position + 1} of ${groups.length}`
          : `${plural(clashCount, "clash", "clashes")}, ${plural(groups.length - clashCount, "element", "elements")} to review`;
    const waiting = listSuggestions(content);
    if (waiting.length) $("admin-summary").textContent += `, ${waiting.length} suggested`;
    undoButton.disabled = history.length === 0;
    dialog.classList.toggle("is-flow", isFlow);
    flowButton.textContent = isFlow ? "Back to list" : "▶ Auto-workflow";
    flowButton.classList.toggle("button-primary", !isFlow);
    list.hidden = isFlow;
    flow.hidden = !isFlow;
    if (isFlow) return renderFlow(groups);
    const scroll = list.scrollTop;
    list.replaceChildren(...groups.map(createCard), ...waiting.map(createWaitingCard));
    list.scrollTop = scroll;
  }

  // Focus stays inside the dialog so the keys keep working after a card goes away.
  const focusCurrent = () => (isFlow ? flow : (list.children[position] ?? undoButton)).focus();

  // ---------- actions ----------

  // Saves a decision, then shows the next thing to review. describe gets what else was removed.
  // Resolves to true when it is saved.
  async function commit(plan, key, title, describe) {
    const at = queue().findIndex((entry) => entry.key === key);
    if (busy) return false;
    busy = true;
    const isSaved = await post("./admin/review", plan);
    busy = false;
    if (!isSaved) return false;
    const { removed, ...next } = applyReview(content, plan);
    history.push({ content, key, title });
    content = next;
    if (removed.recipes.length || plan.restore) changed = true;
    if (at >= 0) position = at;
    render();
    focusCurrent();
    say(describe(removed.items));
    return true;
  }

  const andRemoved = (items) => (items.length ? ` Also removed: ${listNames(items)}.` : "");

  function decide(id, isApprove) {
    const entry = queue().find(({ key }) => key === id);
    if (!entry) return;
    const plan = planFor(entry.pending, isApprove);
    if (isApprove && plan.approve.length === 0) return say("Tick a recipe to approve, or deny it.");
    const title = name(id);
    commit(
      plan,
      id,
      title,
      (items) =>
        `${isApprove ? "Approved" : "Denied"} ${title}.` +
        (isApprove && plan.deny.length ? ` Removed ${plan.deny.length} unticked.` : "") +
        andRemoved(items.filter((item) => item.id !== id)),
    );
  }

  // Sets the pairs aside with a word for the next sweep. Nothing is approved or denied.
  function suggest(key, title, recipes, word) {
    if (recipes.length === 0) return say("Tick the recipes your suggestion is for.");
    const words = Object.fromEntries(recipes.map((r) => [pairKey(r.inputs), word]));
    const pairs = recipes.map(pairName).join(", ");
    commit({ suggest: words }, key, title, () => `Suggested ${word} for ${pairs}.`);
  }

  // output is null for none of them.
  function settle(clash, output) {
    const title = pairName(clash);
    const result = output === null ? "nothing" : name(output);
    commit(
      { picks: { [clash.key]: output } },
      clash.key,
      title,
      (items) => `${title} now makes ${result}.${andRemoved(items)}`,
    );
  }

  async function undo() {
    if (busy || history.length === 0) return;
    busy = true;
    const isSaved = await post("./admin/undo", {});
    busy = false;
    if (!isSaved) return;
    const last = history.pop();
    content = last.content;
    changed = true;
    position = queue().findIndex(({ key }) => key === last.key);
    render();
    focusCurrent();
    say(`${last.title} is back in the queue.`);
  }

  function step(by) {
    position += by;
    render();
    focusCurrent();
  }

  // Existing names complete as you type, so a suggestion can point at an element that is there.
  $("admin-names").append(
    ...itemJson.map((item) => {
      const option = make("option");
      option.value = item.name;
      return option;
    }),
  );
  button.addEventListener("click", () => {
    message.textContent = "";
    position = 0;
    render();
    dialog.showModal();
    focusCurrent();
  });
  flowButton.addEventListener("click", () => {
    isFlow = !isFlow;
    render();
    focusCurrent();
  });
  undoButton.addEventListener("click", undo);
  dialog.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target.matches("input[type=text]")) return;
    const key = e.key.toLowerCase();
    if (key === "z") return void undo();
    if (key === "s") {
      const field = (isFlow ? flow : e.target.closest(".review"))?.querySelector(".custom .field");
      if (field) {
        e.preventDefault();
        field.form.hidden = false;
      }
      return field?.focus();
    }
    const card = e.target.closest(".review");
    if (!isFlow && card) position = [...list.children].indexOf(card);
    const entry = isFlow || card ? queue()[position] : null;
    if (!entry) return;
    if (entry.clash) {
      const choice = [entry.clash.current, ...entry.clash.ideas][Number(key) - 1];
      if (choice) settle(entry.clash, choice.output);
      if (key === "d") settle(entry.clash, null);
    } else {
      if (key === "a") decide(entry.id, true);
      if (key === "d") decide(entry.id, false);
    }
    const by = { arrowright: 1, arrowleft: -1 }[key];
    if (!by) return;
    if (isFlow) step(by);
    else (by > 0 ? card.nextElementSibling : card.previousElementSibling)?.focus();
  });
  // The board and dock were built from the old data, so load the game again.
  dialog.addEventListener("close", () => {
    if (changed) location.reload();
  });

  mountHelper({
    getContent: () => content,
    commit: (plan, title, describe) => commit(plan, null, title, describe),
  });

  render();
  return {
    isAvailable: true,
    show: (isShown) => {
      button.hidden = !isShown;
    },
  };
}
