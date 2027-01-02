// A text field that lists matching elements while typing. Picking one remembers its id, so that the right
// element is used and not only one with a similar name. Anything else can be typed too.
import { findMatches } from "../core/names.js";
import { make } from "./tile.js";

let count = 0;

// Adds the list to a field. `getItems` returns the elements now.
export function addItemList(field, getItems) {
  const list = make("ul", "item-list");
  list.id = `item-list-${++count}`;
  list.setAttribute("role", "listbox");
  list.popover = "manual"; // above everything, so that no window cuts it off
  field.setAttribute("role", "combobox");
  field.setAttribute("aria-autocomplete", "list");
  field.setAttribute("aria-controls", list.id);
  field.setAttribute("aria-expanded", "false");
  field.autocomplete = "off";
  let active = -1;
  let isPicking = false;
  let shown = []; // the elements in the list

  function close() {
    if (list.isConnected && list.matches(":popover-open")) list.hidePopover();
    list.remove();
    active = -1;
    field.setAttribute("aria-expanded", "false");
    field.removeAttribute("aria-activedescendant");
  }

  function pick(item) {
    field.value = item.name;
    field.dataset.itemId = item.id; // first, because the listeners read it
    isPicking = true;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    isPicking = false;
    close();
  }

  function setActive(next) {
    const options = [...list.querySelectorAll("[role=option]")];
    if (!options.length) return;
    active = (next + options.length) % options.length;
    options.forEach((option, i) => option.setAttribute("aria-selected", String(i === active)));
    field.setAttribute("aria-activedescendant", options[active].id);
    options[active].scrollIntoView({ block: "nearest" });
  }

  function open() {
    close();
    const { matches, more } = findMatches(getItems(), field.value);
    if (!matches.length || document.activeElement !== field) return;
    shown = matches;
    const query = field.value.trim().toLowerCase();
    list.replaceChildren(
      ...matches.map((item, i) => {
        const option = make("li", "item-option");
        option.id = `${list.id}-${i}`;
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        option.append(make("span", "emoji", item.emoji), make("span", "name", item.name));
        const alias = (item.aliases ?? []).find((a) => a.toLowerCase().startsWith(query));
        if (alias && !item.name.toLowerCase().includes(query)) {
          option.append(make("span", "review-kind", `also ${alias}`));
        }
        option.addEventListener("pointerdown", (e) => {
          e.preventDefault(); // the field keeps the focus
          pick(item);
        });
        return option;
      }),
    );
    if (more) list.append(make("li", "item-more", `${more} more, keep typing`));
    (field.closest("dialog") ?? document.body).append(list);
    list.showPopover();
    const { left, top, bottom, width } = field.getBoundingClientRect();
    list.style.width = `${Math.max(width, 200)}px`;
    list.style.left = `${Math.min(left, window.innerWidth - list.offsetWidth - 8)}px`;
    const isBelow = bottom + list.offsetHeight + 8 <= window.innerHeight;
    list.style.top = `${isBelow ? bottom + 4 : Math.max(8, top - list.offsetHeight - 4)}px`;
    field.setAttribute("aria-expanded", "true");
  }

  field.addEventListener("input", () => {
    if (isPicking) return;
    delete field.dataset.itemId; // it was for the text before
    open();
  });
  field.addEventListener("blur", close);
  field.addEventListener("keydown", (e) => {
    const isOpen = list.isConnected;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) open();
      setActive(active + (e.key === "ArrowDown" ? 1 : active < 0 ? 0 : -1));
    } else if (e.key === "Enter" && isOpen && active >= 0) {
      e.preventDefault(); // the first Enter picks, and the next one sends the form
      pick(shown[active]);
    } else if (e.key === "Enter") close();
    else if (e.key === "Escape" && isOpen) {
      e.preventDefault(); // closes the list, and not the window around it
      e.stopPropagation();
      close();
    }
  });
  return field;
}
