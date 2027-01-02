// The admin menu: settle clashes, and approve, deny, or suggest something else for new recipes, in a list
// or one element at a time (auto-workflow).
// It needs a server started with `npm run admin`, and the code from the info window (info.js).
import { applyReview, groupClashes, isPending, listSuggestions } from "../core/content.js";
import { pairKey } from "../core/resolver.js";
import { applyDecision } from "../core/build.js";
import { mountAnswers } from "./answers.js";
import { mountApproved } from "./approved.js";
import { mountBuilder } from "./builder.js";
import { mountHelper } from "./helper.js";
import { mountIconPicker } from "./icon-picker.js";
import { addItemList } from "./item-field.js";
import { make, setTileContent } from "./tile.js";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// A better recipe in the words of the helper, such as "Better: Pipe + Water = Bong", without the words around it.
const BETTER =
  /(?:^|[:.;,]\s*)(?:(?:should be|better|rather|maybe|use|try)\s+)?([\w' /-]+?) \+ ([\w' /-]+?) = ([\w' /-]+?)(?=\s+(?:is|instead|would|fits)\b|[.;,:!]|$)/i;

export async function mountAdmin({ announce }) {
  const status = await fetch("./admin/status").then(
    (res) => (res.ok ? res.json() : {}),
    () => ({}),
  );
  if (!status.admin) return { isAvailable: false, show() {}, refresh() {} };

  const $ = (id) => document.getElementById(id);
  const button = $("admin-button");
  const dialog = $("admin-dialog");
  const list = $("admin-list");
  const flow = $("admin-flow");
  const flowButton = $("admin-flow-button");
  const approvedPanel = $("admin-approved");
  const approvedButton = $("admin-approved-button");
  const suggestedPanel = $("admin-suggested");
  const suggestedButton = $("admin-suggested-button");
  const undoButton = $("admin-undo");
  const message = $("admin-message");

  // Everything to review, as it is on the server now.
  async function load() {
    const get = async (file, empty) => {
      const res = await fetch(`./data/${file}.json`);
      if (res.ok) return res.json();
      if (empty) return empty;
      throw new Error(`could not load ${file}: ${res.status}`);
    };
    const [items, recipes, clashes, suggestions, denied] = await Promise.all([
      get("items/starter"),
      get("recipes/starter"),
      get("review/clashes", []),
      get("review/suggestions", {}),
      get("review/auto-denied", []),
    ]);
    return { items, recipes, clashes, suggestions, denied };
  }
  let content = await load();
  let isFlow = false;
  let view = "review"; // or "approved" or "suggested", instead of what waits for a review
  let position = 0; // which queued element is current
  let busy = false;
  let changed = false; // the running game no longer matches the data
  const history = []; // { key, title } of each decision, newest last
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

  // Opens the recipe in the builder. When the helper named a better one, that one is filled in.
  function createReplace(recipe) {
    const title = `${pairName(recipe)} = ${name(recipe.output)}`;
    const replace = make("button", "button button-quiet pick-replace", "Replace…");
    replace.type = "button";
    replace.setAttribute("aria-label", `Replace ${title}`);
    replace.addEventListener("click", () => {
      const better = recipe.why?.match(BETTER);
      const names = better
        ? better.slice(1).map((text) => text.trim())
        : [...recipe.inputs, recipe.output].map(name);
      const note = recipe.why ? ` The helper said: ${recipe.why}` : "";
      openBuilder({ recipe, names, note: `This replaces ${title}.${note}` });
    });
    return replace;
  }

  // A ticked box for each way to make the element.
  const helperNote = ({ why }) => (why ? `Helper: ${why}` : "");
  function createPicks(pending, onChange, createLabel, noteOf = helperNote) {
    const picks = make("div", "picks");
    for (const recipe of pending) {
      const row = make("div", "pick");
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
      const note = noteOf(recipe);
      if (note) label.append(make("span", "review-kind", note));
      row.append(label, createReplace(recipe));
      picks.append(row);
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

  const isLive = (id) => content.recipes.some((r) => r.output === id && !isPending(r));
  const kindOf = (id) => (isLive(id) ? "New recipes" : "New element");

  const createIconButton = mountIconPicker({
    getItems: () => content.items,
    onPick: (item, emoji) =>
      commit(
        { icons: { [item.id]: emoji } },
        item.id,
        item.name,
        () => `${item.name} is now ${emoji}.`,
      ),
  });
  const replaceIcon = (el, id) =>
    el.querySelector(".emoji").replaceWith(createIconButton(itemOf(id), isLive(id)));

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
    addItemList(field, () => content.items);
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
    replaceIcon(subject, id);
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
    replaceIcon(hero, id);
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

  // Every suggestion that waits for a sweep. Only to look at, to see when a sweep is worth it.
  function renderSuggested(waiting) {
    $("admin-summary").textContent =
      `${plural(waiting.length, "pair waits", "pairs wait")} for a sweep`;
    $("suggested-list").replaceChildren(
      ...waiting.map(({ inputs, now, word, match }) => {
        const row = make("li", "suggested");
        row.append(
          make("span", "name", pairName({ inputs })),
          make("span", "review-kind", `Makes ${name(now)} now`),
          make("span", "waiting-word", word),
          make("span", "review-kind", match ? `${name(match)} is in the game` : ""),
        );
        return row;
      }),
    );
    $("suggested-empty").hidden = waiting.length > 0;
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
    flowButton.textContent = isFlow ? "Back to list" : "▶ Auto-workflow";
    flowButton.classList.toggle("button-primary", !isFlow);
    const isReview = view === "review";
    flowButton.hidden = !isReview;
    approvedButton.textContent = view === "approved" ? "Back to review" : "Approved";
    suggestedButton.textContent =
      view === "suggested" ? "Back to review" : `Suggested ${waiting.length}`;
    $("admin-title").textContent = {
      review: "Review",
      approved: "Approved",
      suggested: "Suggested",
    }[view];
    $("admin-help").hidden = !isReview;
    approvedPanel.hidden = view !== "approved";
    suggestedPanel.hidden = view !== "suggested";
    list.hidden = isFlow || !isReview;
    flow.hidden = !isFlow || !isReview;
    dialog.classList.toggle("is-flow", isFlow && isReview);
    if (view === "approved") return ($("admin-summary").textContent = approved.render());
    if (view === "suggested") return renderSuggested(waiting);
    if (isFlow) return renderFlow(groups);
    const scroll = list.scrollTop;
    list.replaceChildren(...groups.map(createCard), ...waiting.map(createWaitingCard));
    list.scrollTop = scroll;
  }

  // Focus stays inside the dialog so the keys keep working after a card goes away.
  const focusCurrent = () =>
    view === "approved"
      ? approvedPanel.focus()
      : (isFlow ? flow : (list.children[position] ?? undoButton)).focus();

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
    const { removed, ...next } = applyDecision(content, plan);
    history.push({ key, title });
    // The server numbers new recipes itself, and may have had others in the meantime.
    content = (plan.build && (await load().catch(() => null))) || next;
    if (removed.recipes.length || plan.restore || plan.icons || plan.build) changed = true;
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
    const before = isSaved && (await load().catch(() => null));
    busy = false;
    if (!isSaved) return;
    const last = history.pop();
    if (!before) return say("It is undone, but the list could not be loaded. Reload the page.");
    content = before;
    changed = true;
    position = queue().findIndex(({ key }) => key === last.key);
    const isQueued = position >= 0;
    render();
    focusCurrent();
    say(isQueued ? `${last.title} is back in the queue.` : `Undone: ${last.title}.`);
  }

  function step(by) {
    position += by;
    render();
    focusCurrent();
  }

  // The AI adds recipes while the game runs, so the list is loaded again each time that the menu opens, and
  // after each answer for the number on the button. Never while it is open: the cards would move.
  async function refresh() {
    const next = await load();
    if (dialog.open || busy) return;
    content = next;
    render();
  }

  button.addEventListener("click", async () => {
    message.textContent = "";
    position = 0;
    view = "review";
    await refresh().catch(() =>
      say("The newest recipes could not be loaded, so they are not shown."),
    );
    if (dialog.open) return; // a second click while it loaded
    dialog.showModal();
    focusCurrent();
  });
  flowButton.addEventListener("click", () => {
    isFlow = !isFlow;
    render();
    focusCurrent();
  });
  // Opens a list, or goes back to the review when it is open already.
  function show(next) {
    view = view === next ? "review" : next;
    message.textContent = "";
    render();
    if (view === "review") focusCurrent();
  }
  approvedButton.addEventListener("click", () => {
    show("approved");
    if (view === "approved") approved.focus();
  });
  suggestedButton.addEventListener("click", () => show("suggested"));
  $("admin-new").addEventListener("click", () => openBuilder());
  undoButton.addEventListener("click", undo);
  dialog.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.target.matches("input[type=text], input[type=search]")) return;
    const key = e.key.toLowerCase();
    if (key === "z") return void undo();
    if (view !== "review") return; // one key must not change what players have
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
  // The button that opened the builder may be gone, and then the keys of the menu would do nothing.
  $("build-dialog").addEventListener("close", () => {
    if (!dialog.contains(document.activeElement)) focusCurrent();
  });
  // The board and dock were built from the old data, so load the game again. Not while the helper waits for a
  // model, because that would throw the answers away. Then it happens the next time that the menu closes.
  dialog.addEventListener("close", () => {
    if (!changed) return;
    if (!helper.isAsking()) return location.reload();
    announce(
      "The helper is still working. The game loads your changes when you close the review menu again.",
    );
  });

  const getContent = () => content;
  const tools = {
    name,
    pairName,
    listNames,
    keyOf: ({ inputs }) => pairKey(inputs),
    createPicks,
    createCustom,
    createIconButton,
    unticked,
  };
  const approved = mountApproved({ getContent, commit, tools });
  const openBuilder = mountBuilder({
    getContent,
    // Draws the list again too, so that a button never approves a recipe that is not shown.
    reload: async () => {
      const { key } = queue()[position] ?? {};
      content = await load();
      position = Math.max(
        0,
        queue().findIndex((entry) => entry.key === key),
      );
      render();
    },
    commit,
    tools,
  });
  mountAnswers();
  const helper = mountHelper({
    getContent,
    commit: (plan, title, describe) => commit(plan, null, title, describe),
  });

  await refresh();
  return {
    isAvailable: true,
    refresh: () => refresh().catch(() => {}), // it is loaded again when the menu opens
    show: (isShown) => {
      button.hidden = !isShown;
    },
  };
}
