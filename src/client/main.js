// Bootstrap: load starter data, restore or start the game, and mount the board.
import { loadItems } from "/core/items.js";
import { loadRecipes } from "/core/recipes.js";
import { freshState, parseSave, SAVE_KEY } from "./state.js";
import { platform } from "./platform.js";
import { mountBoard } from "./ui/board.js";

const live = document.getElementById("live-announcer");
const announce = (msg) => {
  live.textContent = "";
  requestAnimationFrame(() => {
    live.textContent = msg;
  });
};

async function getJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`could not load ${path}: ${res.status}`);
  return res.json();
}

async function start() {
  const [itemJson, recipeJson, startJson] = await Promise.all([
    getJson("/data/items/starter.json"),
    getJson("/data/recipes/starter.json"),
    getJson("/data/start.json"),
  ]);
  const items = loadItems(itemJson);
  const book = loadRecipes(recipeJson, items);

  const saved = platform.load(SAVE_KEY);
  const restored = saved === null ? null : parseSave(saved, items);
  if (saved !== null && restored === null) {
    console.warn("Saved game is not a valid schema 1 save; starting a new game.");
  }
  const state = restored ?? freshState(startJson);
  mountBoard({ state, book, items, announce });
}

start().catch((err) => {
  console.error(err);
  announce("The game could not start. Check the console for details.");
});
