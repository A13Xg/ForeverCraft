// Bootstrap: load starter data, restore or start the game, and mount the board.
// Paths are relative so the game also works under a sub-path, such as an editor's /proxy/3000/.
// /core and /data are mapped by scripts/serve.js.
import { loadContent } from "./core/content.js";
import { computeDepths } from "./core/modes.js";
import { createConnection } from "./connection.js";
import { createJudge } from "./judge.js";
import { freshState, parseSave, SAVE_KEY } from "./state.js";
import { platform } from "./platform.js";
import { mountAdmin } from "./ui/admin.js";
import { mountGame } from "./ui/game.js";
import { mountInfo } from "./ui/info.js";
import { mountLights } from "./ui/lights.js";
import { mountSoundControl } from "./ui/sound-control.js";
import { createSounds } from "./ui/sounds.js";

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
  const [itemJson, recipeJson, startJson, connection] = await Promise.all([
    getJson("./data/items/starter.json"),
    getJson("./data/recipes/starter.json"),
    getJson("./data/start.json"),
    createConnection(),
  ]);
  const { items, book } = loadContent(itemJson, recipeJson);
  const depths = computeDepths(items, book);

  const saved = platform.load(SAVE_KEY);
  const restored = saved === null ? null : parseSave(saved, items);
  if (saved !== null && restored === null) {
    console.warn("Saved game is not a valid schema 1 save; starting a new game.");
    platform.setAside(SAVE_KEY);
  }
  if (restored?.dropped.length) {
    console.warn(`Dropped unknown items from the save: ${restored.dropped.join(", ")}`);
  }
  const state = restored ?? freshState(startJson);
  const sounds = createSounds();
  let admin;
  mountGame({
    state,
    sounds,
    book,
    items,
    depths,
    judge: createJudge(connection),
    announce,
    newState: (mode) => freshState(startJson, mode),
    onLearned: () => admin?.refresh(),
  });
  mountSoundControl({ sounds, announce });
  mountLights({ connection });
  admin = await mountAdmin({ announce });
  mountInfo({ admin, announce });
}

start().catch((err) => {
  console.error(err);
  document.getElementById("start-error").hidden = false;
  announce("The game could not start. Check the console for details.");
});
