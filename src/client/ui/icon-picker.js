// The dropdown to change the icon of an element, in the admin menu. It searches by the name of an emoji
// and by the elements that use it, and takes any other emoji that is typed or pasted.
import { readEmoji } from "../core/items.js";
import { make } from "./tile.js";

const MOST = 240; // icons shown at once
const WIDTH = 340;
const HEIGHT = 380;

const wordsOf = (text) => text.toLowerCase().match(/[a-z]{3,}/g) ?? [];

export function mountIconPicker({ getItems, onPick }) {
  const $ = (id) => document.getElementById(id);
  const panel = $("icon-picker");
  const search = $("icon-search");
  const grid = $("icon-grid");
  const note = $("icon-note");
  let names = null; // { [emoji]: its name in Unicode }, loaded the first time
  let choices = []; // { emoji, users, text, score }, best first
  let item = null;
  let pick = onPick;

  // Every known emoji, with what fits the element's own words first, and then what the game uses already.
  function collect() {
    const users = Map.groupBy(getItems(), ({ emoji }) => emoji);
    const own = new Set(wordsOf([item.name, ...(item.aliases ?? [])].join(" ")));
    choices = [...new Set([...Object.keys(names), ...users.keys()])].map((emoji) => {
      const used = users.get(emoji) ?? [];
      const text = [
        names[emoji] ?? "",
        ...used.flatMap((u) => [u.name, ...(u.aliases ?? [])]),
      ].join(", ");
      const fits = wordsOf(text).some((word) => own.has(word));
      return {
        emoji,
        users: used,
        text: text.toLowerCase(),
        score: fits ? 2 : used.length ? 1 : 0,
      };
    });
    choices.sort((a, b) => b.score - a.score);
  }

  function createChoice({ emoji, users }) {
    const button = make("button", "icon-choice emoji", emoji);
    button.type = "button";
    const title = names[emoji] ?? "emoji";
    button.title = users.length
      ? `${title}, used by ${users.map(({ name }) => name).join(", ")}`
      : title;
    button.setAttribute("aria-label", `${emoji} ${button.title}`);
    button.classList.toggle("is-now", emoji === item.emoji);
    button.addEventListener("click", () => {
      panel.hidePopover();
      if (emoji !== item.emoji) pick(item, emoji);
    });
    return button;
  }

  function render() {
    const query = search.value.trim().toLowerCase();
    const typed = readEmoji(query);
    const found = typed
      ? [choices.find(({ emoji }) => emoji === typed) ?? { emoji: typed, users: [] }]
      : choices.filter(({ text }) => text.includes(query));
    grid.replaceChildren(...found.slice(0, MOST).map(createChoice));
    grid.scrollTop = 0;
    $("icon-empty").hidden = found.length > 0;
  }

  // Opens under `button`. `isLive` is for an element that is approved, which adds a warning.
  async function open(button, of, isLive, onChoice) {
    item = of;
    pick = onChoice;
    button.closest("dialog").append(panel); // a pop-up only works inside the window that is open
    names ??= await fetch("./data/emoji.json").then(
      (res) => (res.ok ? res.json() : {}),
      () => ({}),
    );
    collect();
    search.value = "";
    note.hidden = !isLive;
    const { left, bottom } = button.getBoundingClientRect();
    const fit = (at, size, room) => Math.max(8, Math.min(at, room - size - 8));
    panel.style.left = `${fit(left, WIDTH, window.innerWidth)}px`;
    panel.style.top = `${fit(bottom + 4, HEIGHT, window.innerHeight)}px`;
    panel.showPopover();
    render();
    search.focus();
  }

  search.addEventListener("input", render);
  search.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    grid.querySelector("button")?.click();
  });
  // The keys of the admin menu, such as A for approve, must not work from in here.
  panel.addEventListener("keydown", (e) => e.stopPropagation());

  // The icon of an element as a button that opens the dropdown. It saves the choice, unless `onChoice` takes it.
  return function createIconButton(of, isLive = false, onChoice = onPick) {
    const button = make("button", "emoji icon-button", of.emoji ?? "❔");
    button.type = "button";
    button.title = "Change the icon";
    button.setAttribute("aria-label", `Change the icon of ${of.name}`);
    button.addEventListener("click", () => open(button, of, isLive, onChoice));
    return button;
  };
}
