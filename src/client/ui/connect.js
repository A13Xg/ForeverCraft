// The pop-up for a connection recipe (ADR 0019): two elements that are in the game make a new ingredient. It
// opens over the window for the recipe that needs it, and saves nothing itself. Part of the admin menu.
import { findByName, findConnectionProblem } from "../core/build.js";
import { addItemList } from "./item-field.js";

// Returns open({ name, pair, output, used, onDone }): the name of the ingredient, the pair it has now if any,
// the id of what it is needed for, the pair keys that are used, and what gets the new pair of ids.
export function mountConnect({ getContent }) {
  const $ = (id) => document.getElementById(id);
  const dialog = $("connect-dialog");
  const fields = ["connect-first", "connect-second"].map($);
  const save = $("connect-save");
  let wanted = null;

  const getItems = () => getContent().items;
  const itemOf = (id) => getItems().find((item) => item.id === id);
  // Only what is in the game counts: picked from the list, or typed in full.
  function readField(field) {
    const found = field.dataset.itemId
      ? { id: field.dataset.itemId }
      : findByName(getItems(), field.value);
    return found && !found.isNew ? itemOf(found.id) : undefined;
  }

  function update() {
    const items = fields.map(readField);
    fields.forEach((field, i) => {
      const hint = field.nextElementSibling;
      const isUnknown = !!field.value.trim() && !items[i];
      hint.classList.toggle("is-wrong", isUnknown);
      if (items[i]) hint.textContent = `${items[i].emoji} ${items[i].name} is in the game`;
      else hint.textContent = isUnknown ? "Not in the game. Pick one from the list" : "";
    });
    const pair = items.every(Boolean) ? items.map(({ id }) => id) : null;
    const problem = pair && findConnectionProblem(getContent(), pair, wanted);
    $("connect-message").textContent = problem ? `${problem}.` : "";
    save.disabled = !pair || !!problem;
    return save.disabled ? null : pair;
  }

  for (const field of fields) {
    addItemList(field, getItems);
    field.addEventListener("input", update);
  }
  $("connect-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const pair = update();
    if (!pair) return;
    dialog.close();
    wanted.onDone(pair);
  });
  $("connect-cancel").addEventListener("click", () => dialog.close());

  return function open(options) {
    wanted = options;
    $("connect-title").textContent = `Connection recipe for ${wanted.name}`;
    $("connect-result").textContent = wanted.name;
    fields.forEach((field, i) => {
      const item = itemOf(wanted.pair?.[i]);
      field.value = item?.name ?? "";
      delete field.dataset.itemId;
      if (item) field.dataset.itemId = item.id;
    });
    update();
    dialog.showModal();
    fields[0].focus();
  };
}
