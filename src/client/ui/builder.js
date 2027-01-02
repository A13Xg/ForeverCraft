// The pop-up to make or replace a recipe (ADR 0019): three names, then a plan with everything it creates and
// breaks, and only then a button that saves it. Part of the admin menu.
import { buildRecipe, findByName } from "../core/build.js";
import { isPending } from "../core/content.js";
import { pairKey } from "../core/resolver.js";
import { describeLoss } from "./approved.js";
import { mountConnect } from "./connect.js";
import { addItemList } from "./item-field.js";
import { make } from "./tile.js";

// `tools` are the parts of the admin menu that it shares, and `reload` gets the content again, because the AI may
// have added recipes since. Returns open({ recipe, names, note }), all optional.
export function mountBuilder({ getContent, reload, commit, tools }) {
  const { name, pairName, createIconButton } = tools;
  const $ = (id) => document.getElementById(id);
  const dialog = $("build-dialog");
  const form = $("build-form");
  const fields = ["build-first", "build-second", "build-result"].map($);
  const planButton = $("build-plan");
  const preview = $("build-preview");
  const message = $("build-message");
  let replaced = null; // the recipe that goes when this one is saved
  let plan = null; // what the server made of the three names
  let asking = null; // an AbortController while it works
  let connections = Object.create(null); // the pairs that were chosen for new ingredients: { id: [id, id] }
  let setPair = null; // puts such a pair in the plan, while there is one
  const openConnect = mountConnect({ getContent });

  const itemOf = (id) => getContent().items.find((item) => item.id === id);
  const say = (text) => (message.textContent = text);

  function button(className, text, run) {
    const el = make("button", `button ${className}`, text);
    el.type = "button";
    el.addEventListener("click", run);
    return el;
  }

  const getItems = () => getContent().items;
  // What a box stands for: the element that was picked, or else what its text says.
  function findIn(field) {
    const picked = field.dataset.itemId && itemOf(field.dataset.itemId);
    return picked
      ? { id: picked.id, name: picked.name, isNew: false }
      : findByName(getItems(), field.value);
  }

  // Under each box: whether the name is in the game, also under another name.
  function showKnown(field) {
    const hint = field.nextElementSibling;
    const found = field.value.trim() ? findIn(field) : null;
    hint.classList.toggle("is-new", found?.isNew === true);
    if (!field.value.trim()) hint.textContent = "";
    else if (!found) hint.textContent = "Not a usable name";
    else if (found.isNew) hint.textContent = "New, will be created";
    else hint.textContent = `${itemOf(found.id).emoji} ${found.name} is in the game`;
  }

  // For each new ingredient, how it is made, and the button to choose that.
  function showConnections() {
    const output = findIn(fields[2])?.id;
    const entries = fields.slice(0, 2).map((field) => field.value.trim() && findIn(field));
    const wanted = new Map(
      entries.filter((e) => e && e.isNew && e.id !== output).map((e) => [e.id, e]),
    );
    const rows = [...wanted.values()].map((entry) => {
      const pair = connections[entry.id];
      const row = make("li");
      const choose = button("button-quiet", pair ? "Change…" : "Add a connection recipe…", () =>
        openConnect({
          name: entry.name,
          pair,
          output,
          used: [...wanted.keys()]
            .filter((id) => id !== entry.id && connections[id])
            .map((id) => pairKey(connections[id])),
          onDone: (next) => {
            connections[entry.id] = next;
            setPair?.(entry.id, next);
            showConnections();
            planButton.focus();
          },
        }),
      );
      choose.setAttribute(
        "aria-label",
        `${pair ? "Change the" : "Add a"} connection recipe for ${entry.name}`,
      );
      const text = pair
        ? `🔗 ${pair.map(name).join(" + ")} = ${entry.name}`
        : `${entry.name} does not exist yet. The AI finds a way to make it, or you choose one.`;
      row.append(make("span", "", text), choose);
      return row;
    });
    $("build-connections").replaceChildren(...rows);
  }

  function reset() {
    asking?.abort();
    asking = plan = setPair = null;
    preview.replaceChildren();
    planButton.disabled = false;
    planButton.textContent = "Show the plan";
    say("");
  }

  // ---------- the plan ----------

  async function makePlan() {
    reset();
    const wanted = fields.map((field) => {
      const found = findIn(field);
      return found && !found.isNew ? { id: found.id } : field.value;
    });
    const isNew = fields.some((field) => findIn(field)?.isNew);
    asking = new AbortController();
    const { signal } = asking;
    planButton.disabled = true;
    const start = Date.now();
    const show = () =>
      say(
        isNew
          ? `The AI is connecting what is new to the game… ${Math.round((Date.now() - start) / 1000)} s`
          : "",
      );
    show();
    const timer = setInterval(show, 1000);
    try {
      const res = await fetch("./admin/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inputs: wanted.slice(0, 2),
          output: wanted[2],
          connections,
          remove: replaced ? [replaced.id] : [],
        }),
        signal,
      });
      const answer = await res.json();
      await reload().catch(() => {}); // the server refuses a plan that no longer fits
      if (signal.aborted) return;
      if (!res.ok) throw new Error(answer.error);
      say(answer.trouble ? `${answer.trouble} You can fill it in below.` : "");
      plan = answer;
      renderPlan();
    } catch (err) {
      if (!signal.aborted) say(`No plan: ${err.message}.`);
    } finally {
      clearInterval(timer);
      if (!signal.aborted) {
        planButton.disabled = false;
        planButton.textContent = isNew ? "Ask again" : "Show the plan";
      }
    }
  }

  // The plan as the server takes it. `boxes` hold the pair that makes each new ingredient.
  function readPlan(boxes) {
    const idOf = (field) => {
      const found = findIn(field);
      if (!found || found.isNew) {
        throw new Error(`there is no element ${field.value.trim() || "chosen"}`);
      }
      return found.id;
    };
    const inputs = plan.inputs.map(({ id }) => id);
    const key = pairKey(inputs);
    const recipes = [{ inputs, output: plan.output.id }];
    for (const { entry, pair } of boxes) {
      recipes.push({ inputs: pair.map(idOf), output: entry.item.id });
    }
    return {
      items: plan.entries.map(({ item }) => item),
      recipes,
      remove: replaced ? [replaced.id] : [],
      replaces: getContent().recipes.find((r) => pairKey(r.inputs) === key)?.output ?? null,
    };
  }

  function createField(label, onInput) {
    const field = make("input", "field");
    field.type = "text";
    field.maxLength = 30;
    field.setAttribute("aria-label", label);
    addItemList(field, getItems);
    field.addEventListener("input", onInput);
    return field;
  }

  // Puts two elements in two boxes.
  const fill = (pair, ids) =>
    ids.forEach((id, i) => {
      pair[i].value = name(id);
      pair[i].dataset.itemId = id;
    });

  // A new element: its icon, what it is, and for an ingredient how it is made.
  function createEntry(entry, boxes, update) {
    const { item, isResult, ways, alike } = entry;
    const card = make("li", "build-entry");
    const head = make("div", "review-subject has-emoji");
    const about = [item.description, item.tags.join(", ")].filter(Boolean).join(" · ");
    const icon = () =>
      createIconButton(item, false, (_, emoji) => {
        item.emoji = emoji;
        head.querySelector(".icon-button").replaceWith(icon());
        update();
      });
    head.append(icon(), make("span", "name", item.name), make("span", "review-kind", about));
    card.append(head);
    if (alike.length) {
      card.append(make("p", "flow-warning", `Shares a name with ${alike.join(", ")}.`));
    }
    if (isResult) return card;

    const pair = [0, 1].map((i) =>
      createField(`${i ? "Second" : "First"} element that makes ${item.name}`, update),
    );
    if (ways[0]) fill(pair, ways[0].inputs);
    boxes.push({ entry, pair });
    const row = make("div", "build-row");
    row.append(make("span", "review-kind", "Made by"), pair[0], make("span", "plus", "+"), pair[1]);
    card.append(row);
    if (ways.length) {
      const chips = make("div", "build-ways");
      for (const { inputs, why } of ways) {
        const chip = button("button-quiet", inputs.map(name).join(" + "), () => {
          fill(pair, inputs);
          update();
        });
        chip.title = why;
        chips.append(chip);
      }
      card.append(chips);
    }
    return card;
  }

  function renderPlan() {
    const boxes = [];
    const effects = make("div", "build-effects");
    const approve = button("button-primary", "Approve", save);
    const title = `${plan.inputs.map((e) => e.name).join(" + ")} = ${plan.output.name}`;

    // What it does to the game, worked out again after each change.
    function update() {
      let result;
      try {
        result = buildRecipe(getContent(), readPlan(boxes));
      } catch (err) {
        effects.replaceChildren(make("p", "flow-warning", `Not ready: ${err.message}.`));
        approve.disabled = true;
        return;
      }
      approve.disabled = false;
      const { removed } = result;
      const key = pairKey(plan.inputs.map(({ id }) => id));
      const isGone = (r) => r.id === replaced?.id || pairKey(r.inputs) === key;
      const gone = removed.recipes.filter(isGone);
      const lines = gone.map((r) => `${pairName(r)} = ${name(r.output)} is replaced.`);
      lines.push(
        ...describeLoss(
          removed.items,
          removed.recipes.filter((r) => !isGone(r)),
          tools,
        ),
      );
      const isLive = removed.recipes.some((r) => !isPending(r));
      if (!lines.length) {
        effects.replaceChildren(make("p", "hint", "Nothing that is in the game changes."));
        return;
      }
      const box = make("div", isLive ? "live-warning" : "live-note");
      const list = make("ul");
      list.append(...lines.map((line) => make("li", "", line)));
      const heading = isLive ? "⚠ This changes the games of all players" : "What changes";
      box.append(make("strong", "", heading), list);
      effects.replaceChildren(box);
    }

    async function save() {
      approve.disabled = true;
      const made = plan.entries.map(({ item }) => item.name);
      const done = `Added ${title}${made.length ? `, with ${made.join(" and ")} as new` : ""}.`;
      if (await commit({ build: readPlan(boxes) }, null, title, () => done)) return dialog.close();
      say($("admin-message").textContent);
      approve.disabled = false;
    }

    const list = make("ul", "build-list");
    list.append(...plan.entries.map((entry) => createEntry(entry, boxes, update)));
    setPair = (id, ids) => {
      const box = boxes.find(({ entry }) => entry.item.id === id);
      if (!box) return;
      fill(box.pair, ids);
      update();
    };
    // One may have been chosen while the AI was still working on the plan.
    for (const [id, ids] of Object.entries(connections)) setPair(id, ids);
    const actions = make("div", "review-actions");
    actions.append(
      button("", "Abort", () => dialog.close()),
      approve,
    );
    const heading = plan.entries.length
      ? `${plan.entries.length} new element${plan.entries.length === 1 ? "" : "s"}`
      : "Everything in it exists already";
    preview.replaceChildren(
      make("p", "build-title", title),
      make("p", "review-kind", heading),
      list,
      effects,
      actions,
    );
    update();
    actions.scrollIntoView({ block: "nearest" });
  }

  for (const field of fields) {
    addItemList(field, getItems);
    field.addEventListener("input", () => {
      if (plan || asking) reset(); // the plan was for other names
      showKnown(field);
      showConnections();
    });
  }
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    makePlan();
  });
  dialog.addEventListener("close", reset);
  $("build-close").addEventListener("click", () => dialog.close());

  return function open({ recipe = null, names = ["", "", ""], note = "" } = {}) {
    reset();
    replaced = recipe;
    connections = Object.create(null);
    $("build-title").textContent = recipe ? "Replace a recipe" : "New recipe";
    $("build-note").textContent = note;
    fields.forEach((field, i) => {
      field.value = names[i];
      delete field.dataset.itemId;
      showKnown(field);
    });
    showConnections();
    dialog.showModal();
    fields[0].focus();
  };
}
