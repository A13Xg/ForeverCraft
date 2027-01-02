// Item loading and validation. Pure: no I/O.

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

// The emoji as it should be stored, or null when the text is not exactly one emoji.
export function readEmoji(text) {
  if (typeof text !== "string") return null;
  const isOne = (candidate) => /^\p{RGI_Emoji}$/v.test(candidate);
  return [text.trim(), `${text.trim()}\uFE0F`].find(isOne) ?? null; // the last part is often left out
}

// Validates an array of item records and returns a Map from id to item.
// Throws on duplicate ids, missing fields, and bad ids.
export function loadItems(json) {
  if (!Array.isArray(json)) throw new Error("items must be an array");
  const index = new Map();
  for (const item of json) {
    if (!item || typeof item !== "object") throw new Error("item must be an object");
    if (typeof item.id !== "string" || !ID_PATTERN.test(item.id)) {
      throw new Error(`invalid item id: ${JSON.stringify(item.id)}`);
    }
    if (typeof item.name !== "string" || item.name.trim() === "") {
      throw new Error(`item ${item.id} is missing a name`);
    }
    if (typeof item.emoji !== "string" || item.emoji === "") {
      throw new Error(`item ${item.id} is missing an emoji`);
    }
    if (!Array.isArray(item.tags) || !item.tags.every((t) => typeof t === "string")) {
      throw new Error(`item ${item.id} has invalid tags`);
    }
    if (index.has(item.id)) throw new Error(`duplicate item id: ${item.id}`);
    index.set(item.id, item);
  }
  return index;
}
