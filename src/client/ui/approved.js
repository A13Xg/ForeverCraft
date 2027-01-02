// The approved elements and recipes in the admin menu, with a search box. They are in players' games, so
// every change first says what it does there, and asks (ADR 0018).
import { applyReview, isAuto, isPending } from "../core/content.js";
import { make } from "./tile.js";

const PAGE = 40; // elements shown at first, and added by "Show more"
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// What else goes with a change, as sentences: other recipes that break, and elements that nothing makes.
export function describeLoss(items, broken, { name, pairName, listNames }) {
  const lines = [];
  if (broken.length) {
    const some = broken.slice(0, 4).map((r) => `${pairName(r)} = ${name(r.output)}`);
    if (broken.length > 4) some.push(`${broken.length - 4} more`);
    lines.push(`This breaks ${plural(broken.length, "other recipe")}: ${some.join(", ")}.`);
  }
  if (items.length) {
    const [goes, lose] =
      items.length === 1
        ? ["it goes", "it lose it"]
        : [`these ${items.length} elements go`, "them lose them"];
    lines.push(
      `Nothing else makes ${listNames(items)}, so ${goes} too. Players who found ${lose} from their dock, workspace, and discoveries.`,
    );
  }
  return lines;
}

// What denying these recipes does to the games of players, as sentences.
export function describeRemoval(content, ids, tools) {
  const { name, pairName } = tools;
  const { removed } = applyReview(content, { deny: ids });
  const picked = content.recipes.filter((r) => ids.includes(r.id));
  const broken = removed.recipes.filter((r) => r.output && !ids.includes(r.id));
  const lines = [
    `Players can no longer craft ${picked.map(pairName).join(", ")}.`,
    ...describeLoss(removed.items, broken, tools),
  ];
  if (!removed.items.length) {
    const made = [...new Set(picked.map((r) => name(r.output)))].join(", ");
    lines.push(`${made} stays in the game, because something else still makes it.`);
  }
  return lines;
}

// `tools` are the parts of the admin menu that both lists share.
export function mountApproved({ getContent, commit, tools }) {
  const { pairName, listNames, createPicks, createCustom, createIconButton, unticked } = tools;
  const $ = (id) => document.getElementById(id);
  const list = $("approved-list");
  const search = $("approved-search");
  let shown = PAGE;

  // Elements with an approved recipe, and the starting elements: { item, recipes }, by name.
  function collect() {
    const { items, recipes } = getContent();
    const groups = Map.groupBy(
      recipes.filter((r) => !isPending(r)),
      ({ output }) => output,
    );
    return items
      .filter(({ id, tags }) => groups.has(id) || tags.includes("source"))
      .map((item) => ({ item, recipes: groups.get(item.id) ?? [] }))
      .sort((a, b) => a.item.name.localeCompare(b.item.name));
  }

  // How well an element fits the search: its own name first, then its other names, then its ingredients.
  function rank({ item, recipes }, query) {
    const own = item.name.toLowerCase();
    if (own.startsWith(query)) return 0;
    if (own.includes(query)) return 1;
    if ((item.aliases ?? []).some((alias) => alias.toLowerCase().includes(query))) return 2;
    return recipes.some((r) => pairName(r).toLowerCase().includes(query)) ? 3 : 4;
  }

  // Asks before a change, right under the element.
  function ask(card, lines, label, run) {
    card.querySelector(".live-warning")?.remove();
    const box = make("div", "live-warning");
    box.setAttribute("role", "alert");
    const texts = make("ul");
    texts.append(...lines.map((line) => make("li", "", line)));
    const yes = make("button", "button button-danger", label);
    const no = make("button", "button", "Cancel");
    yes.type = no.type = "button";
    yes.addEventListener("click", async () => {
      yes.disabled = true;
      if (!(await run())) yes.disabled = false;
    });
    no.addEventListener("click", () => box.remove());
    const actions = make("div", "review-actions");
    actions.append(no, yes);
    box.append(make("strong", "", "⚠ This changes the games of all players"), texts, actions);
    card.append(box);
    no.focus();
    box.scrollIntoView({ block: "nearest" });
  }

  function createCard({ item, recipes }) {
    const card = make("li", "review");
    const subject = make("div", "review-subject has-emoji");
    subject.append(
      createIconButton(item, true),
      make("span", "name", item.name),
      make(
        "span",
        "review-kind",
        item.tags.includes("source") ? "Starting element" : plural(recipes.length, "recipe"),
      ),
    );
    if (!recipes.length) {
      card.append(subject);
      return card;
    }

    const remove = (ids) =>
      ask(
        card,
        describeRemoval(getContent(), ids, tools),
        `Remove ${plural(ids.length, "recipe")}`,
        () =>
          commit({ deny: ids }, null, item.name, (items) => {
            const also = items.length ? ` Also removed: ${listNames(items)}.` : "";
            return `Removed ${plural(ids.length, "recipe")} for ${item.name}.${also}`;
          }),
      );
    const left = () => recipes.filter((r) => unticked.has(r.id)).map((r) => r.id);
    const some = make("button", "button", "Remove unticked");
    const all = make("button", "button button-deny", "Remove all");
    const open = make("button", "button button-quiet", "Suggest…");
    some.type = all.type = open.type = "button";
    all.setAttribute("aria-label", `Remove all recipes for ${item.name}`);
    some.setAttribute("aria-label", `Remove the unticked recipes for ${item.name}`);
    some.addEventListener("click", () => remove(left()));
    all.addEventListener("click", () => remove(recipes.map((r) => r.id)));

    const form = createCustom(`the recipes for ${item.name}`, (word) => {
      const kept = recipes.filter((r) => !unticked.has(r.id));
      if (!kept.length) return;
      const pairs = kept.map(pairName).join(", ");
      const lines = [
        `Until the next sweep nothing changes. Then ${pairs} will make ${word} instead of ${item.name}.`,
        ...describeRemoval(
          getContent(),
          kept.map((r) => r.id),
          tools,
        ).slice(1),
      ];
      const suggest = Object.fromEntries(kept.map((r) => [tools.keyOf(r), word]));
      ask(card, lines, `Suggest ${word}`, () =>
        commit({ suggest }, null, item.name, () => `Suggested ${word} for ${pairs}.`),
      );
    });
    form.hidden = true;
    open.addEventListener("click", () => {
      form.hidden = !form.hidden;
      if (!form.hidden) form.querySelector(".field").focus();
    });

    const update = () => {
      card.querySelector(".live-warning")?.remove(); // it was about other recipes
      some.hidden = left().length === 0;
    };
    const picks = createPicks(
      recipes,
      update,
      (r) => [make("span", "", pairName(r))],
      (r) => (isAuto(r) ? `Auto-approved: ${r.why}` : ""),
    );
    const actions = make("div", "review-actions");
    actions.append(open, some, all);
    update();
    card.append(subject, picks, actions, form);
    return card;
  }

  function render() {
    const query = search.value.trim().toLowerCase();
    const all = collect();
    const found = query
      ? all
          .map((entry) => ({ entry, score: rank(entry, query) }))
          .filter(({ score }) => score < 4)
          .sort((a, b) => a.score - b.score)
          .map(({ entry }) => entry)
      : all;
    const scroll = list.scrollTop;
    list.replaceChildren(...found.slice(0, shown).map(createCard));
    if (found.length > shown) {
      const more = make("button", "button", `Show more (${found.length - shown} left)`);
      more.type = "button";
      more.addEventListener("click", () => {
        shown += PAGE;
        render();
      });
      const row = make("li", "approved-more");
      row.append(more);
      list.append(row);
    }
    list.scrollTop = scroll;
    $("approved-empty").hidden = found.length > 0;
    const recipes = found.reduce((sum, entry) => sum + entry.recipes.length, 0);
    return `${plural(found.length, "element")}, ${plural(recipes, "recipe")}`;
  }

  search.addEventListener("input", () => {
    shown = PAGE;
    list.scrollTop = 0;
    $("admin-summary").textContent = render();
  });
  return { render, focus: () => search.focus() };
}
