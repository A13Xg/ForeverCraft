// QS-5 Browser smoke (Chromium): the slice's core path works in a real browser.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect } from "@playwright/test";
import { loadContent } from "../../src/core/content.js";
import { startProxy } from "./proxy.js";

const readData = (path) => JSON.parse(readFileSync(`src/data/${path}/starter.json`, "utf8"));
const ALL = [...loadContent(readData("items"), readData("recipes")).items.keys()];

const dockTile = (page, name) => page.locator(`#dock-tray [data-item]`).filter({ hasText: name });
const boardTile = (page, name) => page.locator(".ws-tile").filter({ hasText: name });
const center = async (locator) => {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

async function dragTo(page, from, to) {
  const a = await center(from);
  const b = await center(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
}

async function dragToPoint(page, from, x, y) {
  const a = await center(from);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 8 });
  await page.mouse.up();
}

const dockCount = (page, name) => dockTile(page, name).locator(".dock-count");

// Starts the page from a schema 1 save, without overwriting it on later reloads.
const seedSave = (page, { mode = "normal", inventory, items = [] }) =>
  page.addInitScript(
    (save) => {
      if (!localStorage.getItem("fc.save")) localStorage.setItem("fc.save", JSON.stringify(save));
    },
    { schema: 1, mode, saved: "2026-12-28T00:00:00Z", inventory, workspace: { items } },
  );

test("QS-5 the starting dock renders the four elements without counts", async ({ page }) => {
  await page.goto("./");
  for (const name of ["Earth", "Fire", "Water", "Air"]) {
    await expect(dockTile(page, name)).toBeVisible();
    await expect(dockCount(page, name)).toHaveCount(0);
  }
  await expect(page.locator("#workspace-counter")).toHaveText("0 / 100");
});

test("QS-5 placing from the dock keeps the element", async ({ page }) => {
  await page.goto("./");
  await dragToPoint(page, dockTile(page, "Earth"), 600, 230);
  await expect(boardTile(page, "Earth")).toHaveCount(1);
  await expect(page.locator("#workspace-counter")).toHaveText("1 / 100");
});

test("QS-5 a normal craft adds the output and uses nothing up", async ({ page }) => {
  await page.goto("./");
  await dragToPoint(page, dockTile(page, "Earth"), 500, 230);
  await dragTo(page, dockTile(page, "Air"), boardTile(page, "Earth"));
  await expect(boardTile(page, "Dust")).toHaveCount(1);
  await expect(page.locator(".label-new")).toHaveText("✨ New discovery");
  await expect(dockTile(page, "Dust")).toBeVisible();
});

test("QS-5 an invalid drop snaps back and changes nothing", async ({ page }) => {
  await page.goto("./");
  await dragToPoint(page, dockTile(page, "Fire"), 500, 230);
  await dragTo(page, dockTile(page, "Fire"), boardTile(page, "Fire"));
  await expect(page.locator(".ws-tile.is-failing")).toHaveCount(1);
  await expect(page.locator(".label-fail")).toHaveText("✕ Can't combine");
  await expect(boardTile(page, "Fire")).toHaveCount(1);
});

test("QS-5 the board and counts survive a reload", async ({ page }) => {
  await page.goto("./");
  await dragToPoint(page, dockTile(page, "Earth"), 500, 230);
  await dragTo(page, dockTile(page, "Air"), boardTile(page, "Earth"));
  await page.reload();
  await expect(boardTile(page, "Dust")).toHaveCount(1);
  await expect(dockTile(page, "Dust")).toBeVisible();
});

test("QS-5 a full workspace refuses a new item", async ({ page }) => {
  const board = Array.from({ length: 100 }, (_, i) => ({
    uid: `u${i + 1}`,
    item: "fire",
    x: (i % 10) * 130,
    y: Math.floor(i / 10) * 130,
  }));
  await seedSave(page, { inventory: { earth: 10, fire: 10, water: 10, air: 10 }, items: board });
  await page.goto("./");
  await expect(page.locator("#workspace-counter")).toHaveText("100 / 100");
  await dragToPoint(page, dockTile(page, "Water"), 800, 600);
  await expect(page.locator("#capacity-notice")).toBeVisible();
  await expect(page.locator("#workspace-counter")).toHaveText("100 / 100");
});

test("QS-5 keyboard can craft without the mouse", async ({ page }) => {
  await page.goto("./");
  await dragToPoint(page, dockTile(page, "Earth"), 500, 230);
  await dockTile(page, "Air").focus();
  await page.keyboard.press("Enter");
  await boardTile(page, "Earth").focus();
  await page.keyboard.press("Enter");
  await expect(boardTile(page, "Dust")).toHaveCount(1);
});

test("QS-5 reduced motion keeps the failure outline static", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await dragToPoint(page, dockTile(page, "Fire"), 500, 230);
  await dragTo(page, dockTile(page, "Fire"), boardTile(page, "Fire"));
  const animation = await page
    .locator(".ws-tile.is-failing")
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(animation).toBe("none");
});

test("QS-5 clicking a dock element places a copy in a free spot", async ({ page }) => {
  await page.goto("./");
  await dockTile(page, "Earth").click();
  await dockTile(page, "Water").click();
  await expect(page.locator(".ws-tile")).toHaveCount(2);
  const a = await boardTile(page, "Earth").boundingBox();
  const b = await boardTile(page, "Water").boundingBox();
  expect(Math.abs(a.x - b.x) >= 112 || Math.abs(a.y - b.y) >= 112).toBe(true);
});

test("QS-5 dropping a tile on the dock puts it away", async ({ page }) => {
  await page.goto("./");
  await dockTile(page, "Earth").click();
  await dragTo(page, boardTile(page, "Earth"), dockTile(page, "Fire"));
  await expect(page.locator(".ws-tile")).toHaveCount(0);
});

test("QS-5 the keyboard can move and remove a workspace tile", async ({ page }) => {
  await page.goto("./");
  await dockTile(page, "Earth").click();
  const tile = boardTile(page, "Earth");
  const before = await tile.boundingBox();
  await tile.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  expect((await tile.boundingBox()).x).toBe(before.x + 24);
  await page.keyboard.press("Delete");
  await expect(page.locator(".ws-tile")).toHaveCount(0);
});

test("QS-5 typing searches the dock by name and alias", async ({ page }) => {
  await seedSave(page, { inventory: { earth: 5, fire: 5, lava: 2, stone: 1 } });
  await page.goto("./");
  await expect(page.locator(".dock-tile")).toHaveCount(4);
  await page.keyboard.type("magma");
  await expect(page.locator("#dock-search")).toHaveValue("magma");
  await expect(page.locator(".dock-tile")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(boardTile(page, "Lava")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator(".dock-tile")).toHaveCount(4);
});

test("QS-5 sorting by name reorders the dock", async ({ page }) => {
  await page.goto("./");
  await page.locator("#dock-sort").selectOption("name");
  await expect(page.locator(".dock-tile .name")).toHaveText(["Air", "Earth", "Fire", "Water"]);
});

test("QS-5 discoveries show found recipes and hide the rest", async ({ page }) => {
  await seedSave(page, { inventory: { earth: 5, fire: 5, lava: 1 } });
  await page.goto("./");
  await expect(page.locator("#discoveries-count")).toHaveText(`3 / ${ALL.length}`);
  await page.locator("#discoveries-button").click();
  await expect(page.locator(".card").filter({ hasText: "Lava" })).toContainText("Earth + Fire");
  await expect(page.locator(".card.is-unknown")).toHaveCount(ALL.length - 3);
});

test("QS-5 a pop-up shows an element, its description, and the recipes found for it", async ({
  page,
}) => {
  await seedSave(page, { inventory: { earth: 1, fire: 1, water: 1, air: 1, dust: 1 } });
  await page.goto("./");
  await dragToPoint(page, dockTile(page, "Dust"), 500, 230);
  await boardTile(page, "Dust").hover();
  await boardTile(page, "Dust").getByTitle("About Dust").click();
  const dialog = page.locator("#item-dialog");
  await expect(dialog.getByRole("heading")).toHaveText("Dust");
  await expect(page.locator("#item-description")).not.toBeEmpty();
  const makers = page.locator("#item-makers-list");
  await expect(makers).toBeHidden(); // folded at first
  await page.locator("#item-makers-summary").click();
  await expect(makers.locator("li").first()).toHaveText(
    /^[1-9]\d* found, [1-9]\d* still undiscovered$/,
  );
  await expect(makers).toContainText("Air + Earth");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.locator(".ws-tile"), "the button does not copy the tile").toHaveCount(1);

  await page.locator("#discoveries-button").click();
  await page.getByRole("button", { name: "About Fire" }).click();
  await expect(dialog.getByRole("heading")).toHaveText("Fire");
  await page.keyboard.press("Escape");
  await expect(page.locator("#discoveries-dialog")).toBeVisible();
});

test("QS-5 a hardcore craft without enough copies says what is missing", async ({ page }) => {
  await seedSave(page, {
    mode: "hardcore",
    inventory: { earth: 1, fire: 1, mud: 0 },
    items: [
      { uid: "u1", item: "mud", x: 200, y: 200 },
      { uid: "u2", item: "fire", x: 500, y: 200 },
    ],
  });
  await page.goto("./");
  await dragTo(page, boardTile(page, "Fire"), boardTile(page, "Mud"));
  await expect(page.locator(".label-fail")).toHaveText("✕ Not enough Mud");
});

test("QS-5 a new hardcore game counts crafted items and keeps sources unlimited", async ({
  page,
}) => {
  await page.goto("./");
  await page.locator("#new-game-button").click();
  await page.getByRole("radio", { name: "Hardcore" }).check();
  await page.getByRole("button", { name: "Start new game" }).click();
  await expect(page.locator("#mode-label")).toBeVisible();
  await dockTile(page, "Earth").click();
  await dragTo(page, dockTile(page, "Water"), boardTile(page, "Earth"));
  await expect(dockCount(page, "Earth")).toHaveCount(0);
  // 10 made, and one of them is on the workspace.
  await expect(dockCount(page, "Mud")).toHaveText("×9");
  await dragTo(page, dockTile(page, "Fire"), boardTile(page, "Mud"));
  await expect(dockCount(page, "Mud")).toHaveText("×9");
  await expect(dockCount(page, "Brick")).toHaveText("×8");
  await page.reload();
  await expect(dockCount(page, "Brick")).toHaveText("×8");
});

test("QS-5 a new game asks first, then resets everything", async ({ page }) => {
  await seedSave(page, { inventory: { earth: 1, lava: 1 } });
  await page.goto("./");
  await page.locator("#new-game-button").click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(dockTile(page, "Lava")).toBeVisible();
  await page.locator("#new-game-button").click();
  await page.getByRole("button", { name: "Start new game" }).click();
  await expect(dockTile(page, "Lava")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".dock-tile")).toHaveCount(4);
});

test("QS-5 finding everything shows the banner until dismissed", async ({ page }) => {
  await seedSave(page, { inventory: Object.fromEntries(ALL.map((id) => [id, 1])) });
  await page.goto("./");
  await expect(page.locator("#banner")).toContainText(`all ${ALL.length}`);
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.locator("#banner")).toBeHidden();
});

test("QS-5 an unreadable save is set aside, not destroyed", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("fc.save", "{broken"));
  await page.goto("./");
  await dockTile(page, "Earth").click();
  expect(await page.evaluate(() => localStorage.getItem("fc.save.rejected"))).toBe("{broken");
});

test("QS-5 typing opens the drawer and Escape closes it and clears the filter", async ({
  page,
}) => {
  await page.goto("./");
  const dock = page.locator("#dock");
  await expect(dock).not.toHaveClass(/is-open/);
  await page.keyboard.type("wat");
  await expect(dock).toHaveClass(/is-open/);
  await expect(page.locator(".dock-tile .name")).toHaveText(["Water"]);
  await page.keyboard.press("Escape");
  await expect(dock).not.toHaveClass(/is-open/);
  await expect(page.locator("#dock-search")).toHaveValue("");
  await expect(page.locator(".dock-tile")).toHaveCount(4);
  await page.keyboard.type("f");
  await expect(page.locator("#dock-search")).toHaveValue("f");
});

test("QS-5 clicking the search box opens the drawer, and Escape works from anywhere", async ({
  page,
}) => {
  await page.goto("./");
  await page.locator("#dock-search").click();
  await expect(page.locator("#dock")).toHaveClass(/is-open/);
  await page.keyboard.type("earth");
  await expect(page.locator(".dock-tile")).toHaveCount(1);
  await page.locator("#workspace").click({ position: { x: 300, y: 200 } });
  await page.keyboard.press("Escape");
  await expect(page.locator("#dock")).not.toHaveClass(/is-open/);
  await expect(page.locator(".dock-tile")).toHaveCount(4);
});

async function ctrlDragTo(page, from, x, y) {
  await page.keyboard.down("Control");
  await dragToPoint(page, from, x, y);
  await page.keyboard.up("Control");
}

test("QS-5 Ctrl+drag copies a tile and leaves the original", async ({ page }) => {
  await page.goto("./");
  await dragToPoint(page, dockTile(page, "Earth"), 400, 250);
  const before = await boardTile(page, "Earth").boundingBox();
  await ctrlDragTo(page, boardTile(page, "Earth"), 700, 250);
  await expect(boardTile(page, "Earth")).toHaveCount(2);
  expect((await boardTile(page, "Earth").first().boundingBox()).x).toBeCloseTo(before.x, 0);
});

test("QS-5 a hardcore Ctrl+drag uses one from the dock and stops when none are left", async ({
  page,
}) => {
  await seedSave(page, {
    mode: "hardcore",
    inventory: { earth: 1, mud: 2 },
    items: [{ uid: "u1", item: "mud", x: 200, y: 150 }],
  });
  await page.goto("./");
  await expect(dockCount(page, "Mud")).toHaveText("×1");
  await ctrlDragTo(page, boardTile(page, "Mud"), 600, 206);
  await expect(boardTile(page, "Mud")).toHaveCount(2);
  await expect(dockCount(page, "Mud")).toHaveText("×0");
  // The label shows for a second from the press, so it is checked before the drag goes on.
  const { x, y } = await center(boardTile(page, "Mud").first());
  await page.keyboard.down("Control");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await expect(page.locator(".label-fail")).toHaveText("✕ No more Mud");
  await page.mouse.move(900, 206, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up("Control");
  await expect(boardTile(page, "Mud")).toHaveCount(2);
  await dragTo(page, boardTile(page, "Mud").first(), dockTile(page, "Earth"));
  await expect(dockCount(page, "Mud")).toHaveText("×1");
});

test("QS-5 the page is styled when the proxy address has no trailing slash", async ({ page }) => {
  await page.goto("../3000");
  await expect(page).toHaveURL(/\/proxy\/3000\/index\.html$/);
  await expect(page.locator(".dock-tile")).toHaveCount(4);
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(3, 20, 39)");
});

test("QS-5 a tile deleted during a drag stays gone", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto("./");
  await dragToPoint(page, dockTile(page, "Earth"), 400, 250);
  const { x, y } = await center(boardTile(page, "Earth"));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 3 });
  await page.keyboard.press("Delete");
  const tray = await center(page.locator("#dock-tray"));
  await page.mouse.move(tray.x, tray.y, { steps: 3 });
  await page.mouse.up();
  await expect(boardTile(page, "Earth")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("QS-5 right-click removes a tile and double-click copies it", async ({ page }) => {
  await page.goto("./");
  await dockTile(page, "Earth").click();
  await boardTile(page, "Earth").dblclick();
  await expect(boardTile(page, "Earth")).toHaveCount(2);
  const a = await boardTile(page, "Earth").first().boundingBox();
  const b = await boardTile(page, "Earth").last().boundingBox();
  expect(Math.abs(a.x - b.x) >= 112 || Math.abs(a.y - b.y) >= 112).toBe(true);
  await boardTile(page, "Earth").first().click({ button: "right" });
  await expect(boardTile(page, "Earth")).toHaveCount(1);
});

test("QS-5 a hardcore double-click stops when none are left", async ({ page }) => {
  await seedSave(page, {
    mode: "hardcore",
    inventory: { earth: 1, mud: 1 },
    items: [{ uid: "u1", item: "mud", x: 300, y: 150 }],
  });
  await page.goto("./");
  await boardTile(page, "Mud").dblclick();
  await expect(page.locator(".label-fail")).toHaveText("✕ No more Mud");
  await expect(boardTile(page, "Mud")).toHaveCount(1);
});

test("QS-5 the tray starts at three rows, scrolls down only, and remembers its size", async ({
  page,
}) => {
  await seedSave(page, { inventory: Object.fromEntries(ALL.map((id) => [id, 1])) });
  await page.goto("./");
  const tray = page.locator("#dock-tray");
  const metrics = () =>
    tray.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const tiles = [...el.children].map((tile) => tile.getBoundingClientRect());
      return {
        rows: new Set(tiles.filter((t) => t.bottom <= box.bottom).map((t) => t.top)).size,
        tile: tiles[0].width,
        height: box.height,
        scrollsDown: el.scrollHeight > el.clientHeight,
        scrollsSideways: el.scrollWidth > el.clientWidth,
      };
    });
  const start = await metrics();
  expect(start).toMatchObject({ rows: 3, tile: 96, scrollsDown: true, scrollsSideways: false });

  await page.locator("#zoom-in").click();
  await expect(page.locator("#zoom-reset")).toHaveText("125%");
  expect((await metrics()).tile).toBe(120);
  await page.locator("#zoom-in").press("-");
  expect((await metrics()).tile).toBe(96);
  await page.locator("#zoom-in").click();

  const handle = await center(page.locator("#dock-handle"));
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move(handle.x, handle.y - 80, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await metrics()).height).toBe(start.height + 80);
  await page.reload();
  await expect.poll(async () => (await metrics()).height).toBe(start.height + 80);
  expect((await metrics()).tile).toBe(120);
  await page.locator("#dock-handle").dblclick();
  await expect.poll(async () => (await metrics()).height).toBe(start.height);
});

async function clickLogo(page, times) {
  for (let i = 0; i < times; i++) await page.locator("#info-logo").click();
}

test("QS-5 a normal server has no review menu, even with the code", async ({ page }) => {
  await page.goto("./");
  await page.locator("#info-button").click();
  await clickLogo(page, 5);
  await page.locator("#code-input").fill("debug");
  await page.keyboard.press("Enter");
  await expect(page.locator("#info-admin")).toContainText("npm run admin");
  await expect(page.locator("#admin-button")).toBeHidden();
});

// Opens a game served in admin mode from a copy of the data, with a known queue of three elements.
async function withAdmin(page, run, { isUnlocked = true, clashes = [], health } = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), "forevercraft-"));
  const read = (kind) => JSON.parse(readFileSync(join(dataDir, `${kind}/starter.json`), "utf8"));
  cpSync("src/data", dataDir, { recursive: true });
  const old = ["air", "earth", "fire", "water", "dust", "steam", "mud", "lava", "rain", "cloud"];
  const names = [...old, "energy", "sky", "sun"];
  const all = readData("recipes");
  const base = all
    .slice(0, 15)
    .filter((r) => [...r.inputs, r.output].every((i) => old.includes(i)));
  const pending = [
    { id: "t-0", inputs: ["air", "fire"], output: "energy", reviewed: false },
    { id: "t-1", inputs: ["air", "cloud"], output: "sky", reviewed: false },
    { id: "t-2", inputs: ["cloud", "energy"], output: "sky", reviewed: false },
    { id: "t-3", inputs: ["fire", "sky"], output: "sun", reviewed: false },
  ];
  const label = (id) => id[0].toUpperCase() + id.slice(1);
  const items = names.map((id) => {
    const tags = old.indexOf(id) >= 0 && old.indexOf(id) < 4 ? ["source"] : [];
    return { id, name: label(id), emoji: "✨", tags };
  });
  writeFileSync(join(dataDir, "items/starter.json"), JSON.stringify(items));
  writeFileSync(join(dataDir, "recipes/starter.json"), JSON.stringify([...base, ...pending]));
  writeFileSync(join(dataDir, "review/clashes.json"), JSON.stringify(clashes));
  writeFileSync(join(dataDir, "review/suggestions.json"), "{}");
  if (isUnlocked) await page.addInitScript(() => localStorage.setItem("fc.admin", "true"));
  const server = await startProxy({ admin: true, dataDir, health, log: () => {} });
  try {
    await page.goto(`http://localhost:${server.address().port}/proxy/3000/`);
    await expect(page.locator("#admin-count")).toHaveText(String(4 + clashes.length));
    if (isUnlocked) await page.locator("#admin-button").click();
    const readSuggestions = () =>
      JSON.parse(readFileSync(join(dataDir, "review/suggestions.json"), "utf8"));
    await run({ has: (kind, id) => read(kind).some((r) => r.id === id), read, readSuggestions });
  } finally {
    server.close();
    server.closeAllConnections();
    rmSync(dataDir, { recursive: true });
  }
}

test("QS-5 the review list approves, denies, and undoes, and saves to the data", async ({
  page,
}) => {
  await withAdmin(page, async ({ has, read }) => {
    const message = page.locator("#admin-message");
    const isClipped = (cards) => cards.some((card) => card.scrollHeight > card.clientHeight);
    expect(await page.locator(".review").evaluateAll(isClipped)).toBe(false);
    await page.keyboard.press("a");
    await expect(message).toHaveText("Approved Energy.");
    expect(read("recipes").find((r) => r.id === "t-0").reviewed).toBe(true);
    await page.getByRole("button", { name: "Deny Sky" }).click();
    await expect(message).toHaveText("Denied Sky. Also removed: Sun.");
    expect([has("items", "sky"), has("items", "sun"), has("recipes", "t-3")]).not.toContain(true);
    await page.keyboard.press("z");
    await expect(message).toHaveText("Sky is back in the queue.");
    expect([has("items", "sky"), has("items", "sun"), has("recipes", "t-3")]).not.toContain(false);
  });
});

test("QS-5 the review helper exports a list, checks the answers, and marks what it decided", async ({
  page,
}) => {
  await withAdmin(page, async ({ has, read }) => {
    await page.locator("#helper-button").click();
    const download = page.waitForEvent("download");
    await page.locator("#helper-download").click();
    const list = JSON.parse(readFileSync(await (await download).path(), "utf8"));
    expect(list.count).toBe(4);
    const answers = { "t-0": ["approve", "Heat is energy"], "t-2": ["deny", "No link"] };
    for (const r of list.recipes) [r.decision, r.reason] = answers[r.id] ?? ["unsure", "Iffy"];

    const message = page.locator("#helper-message");
    await page.locator("#helper-input").fill("{ cut off");
    await page.locator("#helper-check").click();
    await expect(message).toHaveText(/Cannot use it/);
    await page.locator("#helper-input").fill(`Here you go: ${JSON.stringify(list)}`);
    await page.locator("#helper-check").click();
    await expect(page.locator("#helper-preview summary")).toHaveText([
      "Auto-approve: 1",
      "Auto-deny: 1",
      "Left for you: 2",
      "Problems, not changed: 0",
    ]);
    expect(has("recipes", "t-2"), "nothing is saved by looking").toBe(true);
    await page.getByRole("button", { name: "Apply to 4 recipes" }).click();
    await expect(message).toHaveText(/Auto-approved 1, auto-denied 1, and left 2 for you/);
    expect(read("recipes").find((r) => r.id === "t-0")).toMatchObject({
      reviewed: "auto",
      why: "Heat is energy",
    });
    expect(has("recipes", "t-2")).toBe(false);

    await page.locator("#helper-denied summary").click();
    await expect(page.locator("#helper-denied-list")).toContainText("Auto-denied: No link");
    await page.getByRole("button", { name: "Approve instead: Cloud + Energy = Sky" }).click();
    await expect(message).toContainText("Approved Cloud + Energy = Sky.");
    expect(read("recipes").find((r) => r.id === "t-2").reviewed).toBe(true);
    await page.locator("#helper-dialog").getByRole("button", { name: "Close" }).click();
    await expect(page.locator("#admin-list").getByText("Helper: Iffy")).toHaveCount(2);
  });
});

test("QS-5 the review helper asks a model itself, and shows the answer before it is saved", async ({
  page,
}) => {
  const replies = [
    () => Promise.reject(Object.assign(new Error("full"), { status: 429 })),
    () => ({ recipes: [{ id: "t-0", decision: "approve", reason: "Heat is energy" }] }),
  ];
  const api = {
    buildTextRequest: () => null,
    send: async () => ({
      response: await replies.shift()(),
      usage: { input: 1200, cached: 0, written: 0, output: 30 },
    }),
    parseResponse: (response) => response,
  };
  const health = { getUsable: async () => [{ name: "openai", models: ["one"], api }] };
  const run = async ({ read }) => {
    const message = page.locator("#helper-message");
    const ask = page.locator("#helper-ask");
    await page.locator("#helper-button").click();
    await expect(page.locator("#helper-model")).toHaveValue("openai/one");
    await ask.click();
    await expect(message).toHaveText("No answer: it is at its limit, or busy.");
    await ask.click();
    await expect(message).toContainText("Got 4 of 4 (1,200 tokens in, 30 out).");
    await expect(page.locator("#helper-preview summary").first()).toHaveText("Auto-approve: 1");
    const stateOf = () => read("recipes").find((r) => r.id === "t-0").reviewed;
    expect(stateOf()).toBe(false);
    await page.getByRole("button", { name: "Apply to 1 recipe" }).click();
    await expect(message).toHaveText(/Auto-approved 1/);
    expect(stateOf()).toBe("auto");
  };
  await withAdmin(page, run, { health });
});

test("QS-5 the auto-workflow shows one element at a time and removes what is unticked", async ({
  page,
}) => {
  await withAdmin(page, async ({ has }) => {
    const hero = page.locator(".flow-hero .name");
    const message = page.locator("#admin-message");
    await page.getByRole("button", { name: "Auto-workflow" }).click();
    await expect(hero).toHaveText("Energy");
    await page.getByRole("button", { name: "Approve Energy" }).click();
    await expect(hero).toHaveText("Sky");
    const boxes = page.locator("#admin-flow .picks input");
    await expect(boxes).toHaveCount(2);
    await expect(boxes.nth(0)).toBeChecked();
    await expect(boxes.nth(1)).toBeChecked();
    await expect(page.locator(".flow-warning")).toContainText("Denying also removes 1");
    for (const name of ["Deny Sky", "Approve Sky"]) {
      await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
    }
    await boxes.nth(1).uncheck();
    const approve = page.getByRole("button", { name: "Approve Sky" });
    await expect(approve).toHaveText("Approve 1 of 2");
    const rows = page.locator("#admin-flow label");
    await expect(rows.nth(0)).toHaveCSS("text-decoration-line", "none");
    await expect(rows.nth(1)).toHaveCSS("text-decoration-line", "line-through");
    await boxes.nth(0).uncheck();
    await expect(approve).toBeDisabled();
    await boxes.nth(0).check();
    await approve.click();
    await expect(message).toHaveText("Approved Sky. Removed 1 unticked.");
    expect([has("recipes", "t-1"), has("recipes", "t-2")]).toEqual([true, false]);
    await expect(hero).toHaveText("Sun");
    await page.keyboard.press("d");
    await expect(page.locator(".flow-done")).toBeVisible();
    expect(has("items", "sun")).toBe(false);
    await Promise.all([
      page.waitForEvent("load"),
      page.locator("#admin-dialog").getByRole("button", { name: "Close" }).click(),
    ]);
    await expect(page.locator("#admin-count")).toHaveText("0");
    await expect(page.locator("#discoveries-count")).toHaveText("4 / 12");
  });
});

test("QS-5 five quick clicks on the logo and the code unlock the review menu", async ({ page }) => {
  const gate = async () => {
    const review = page.locator("#admin-button");
    const code = page.locator("#code-dialog");
    await expect(review).toBeHidden();
    await page.locator("#info-button").click();
    await clickLogo(page, 4);
    await page.waitForTimeout(700); // too slow: the count starts again
    await clickLogo(page, 1);
    await expect(code).toBeHidden();
    await page.waitForTimeout(700);
    await clickLogo(page, 5);
    await expect(code).toBeVisible();
    await page.keyboard.type("nope");
    await page.keyboard.press("Enter");
    await expect(page.locator("#code-error")).toHaveText("That code is not right.");
    await expect(review).toBeHidden();
    await page.keyboard.type("debug");
    await page.keyboard.press("Enter");
    await expect(code).toBeHidden();
    await expect(review).toBeVisible();
    await page.reload();
    await expect(review).toBeVisible();
    await page.locator("#info-button").click();
    await page.getByRole("button", { name: "Turn off admin" }).click();
    await expect(review).toBeHidden();
  };
  await withAdmin(page, gate, { isUnlocked: false });
});

test("QS-5 a clash asks which result a pair should have, and keeps only that one", async ({
  page,
}) => {
  const clashes = [
    { id: "t-8", inputs: ["earth", "water"], output: "sky" },
    { id: "t-9", inputs: ["fire", "water"], output: "energy" },
  ];
  const settle = async ({ read }) => {
    const message = page.locator("#admin-message");
    const made = (...inputs) =>
      read("recipes")
        .filter((r) => r.inputs.join() === inputs.join())
        .map((r) => r.output);
    await expect(page.locator("#admin-summary")).toHaveText("2 clashes, 3 elements to review");
    await page.getByRole("button", { name: "Auto-workflow" }).click();
    await expect(page.locator(".flow-pair")).toContainText("Earth");
    await expect(page.locator("#admin-flow .choice")).toHaveCount(2);
    const sky = page.getByRole("button", { name: "Earth + Water makes Sky" });
    await expect(sky).toBeInViewport({ ratio: 1 });
    await sky.click();
    await expect(message).toContainText("Earth + Water now makes Sky.");
    expect(made("earth", "water")).toEqual(["sky"]);
    await expect(page.locator(".flow-pair")).toContainText("Fire");
    await page.keyboard.press("1");
    await expect(message).toHaveText("Fire + Water now makes Steam.");
    expect(made("fire", "water")).toEqual(["steam"]);
    await expect(page.locator(".flow-hero .name")).toHaveText("Energy");
    await page.keyboard.press("z");
    await expect(message).toHaveText("Fire + Water is back in the queue.");
    await expect(page.locator("#admin-flow .choice")).toHaveCount(2);
  };
  await withAdmin(page, settle, { clashes });
});

test("QS-5 a custom suggestion sets a pair aside without approving or denying it", async ({
  page,
}) => {
  const clashes = [{ id: "t-9", inputs: ["fire", "water"], output: "energy" }];
  const suggest = async ({ read, readSuggestions }) => {
    const message = page.locator("#admin-message");
    const before = read("recipes");
    const field = page.locator("#admin-flow .custom .field");
    await page.getByRole("button", { name: "Auto-workflow" }).click();
    await page.keyboard.press("s");
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("");
    await page.keyboard.type("Sauna z1ad"); // letters that are shortcuts outside the field
    await expect(field).toHaveValue("Sauna z1ad");
    await page.keyboard.press("Enter");
    await expect(message).toHaveText("Suggested Sauna z1ad for Fire + Water.");
    const hero = page.locator(".flow-hero .name");
    await expect(hero).toHaveText("Energy");
    await page.keyboard.press("ArrowRight");
    await expect(hero).toHaveText("Sky");
    await page.locator("#admin-flow .picks input").nth(1).uncheck();
    await field.fill("Heaven");
    await page.locator("#admin-flow").getByRole("button", { name: "Suggest" }).click();
    await expect(message).toHaveText("Suggested Heaven for Air + Cloud.");
    await expect(page.locator("#admin-flow .picks input"), "the unticked one stays").toHaveCount(1);
    for (const name of ["Deny Sky", "Approve Sky"]) {
      await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
    }
    expect(readSuggestions()).toEqual({ "air+cloud": "Heaven", "fire+water": "Sauna z1ad" });
    expect(read("recipes")).toEqual(before);
    await page.getByRole("button", { name: "Back to list" }).click();
    await expect(page.locator(".review-waiting")).toHaveCount(2);
    await page.getByRole("button", { name: "Take back the suggestion for Air + Cloud" }).click();
    await expect(page.locator(".review-waiting")).toHaveCount(1);
    expect(readSuggestions()).toEqual({ "fire+water": "Sauna z1ad" });
  };
  await withAdmin(page, suggest, { clashes });
});

// Opens a game whose judge gives `reply()` as its answer. The data is a copy, removed afterwards.
async function openJudged(page, reply, options = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), "forevercraft-"));
  cpSync("src/data", dataDir, { recursive: true });
  const ask = async (...args) => reply(...args);
  const server = await startProxy({ dataDir, ask, log: () => {}, ...options });
  await seedSave(page, { inventory: { earth: 1, fire: 1, robot: 1 } });
  await page.goto(`http://localhost:${server.address().port}/proxy/3000/`);
  const close = () => {
    server.close();
    server.closeAllConnections();
    rmSync(dataDir, { recursive: true });
  };
  return { dataDir, close };
}
const reasoned = (result) => ({ reason: "Because.", result });
const ZORB = { kind: "new", name: "Zorb", also_called: [], emoji: "🗿", tags: ["fun"] };

async function dropRobotOnEarth(page) {
  await dragToPoint(page, dockTile(page, "Earth"), 500, 230);
  await dragTo(page, dockTile(page, "Robot"), boardTile(page, "Earth"));
}

test("QS-5 a pair nobody has tried goes to the judge, and a new element is celebrated", async ({
  page,
}) => {
  let answer;
  const { dataDir, close } = await openJudged(page, () => new Promise((done) => (answer = done)));
  try {
    await dropRobotOnEarth(page);
    await expect(boardTile(page, "Earth")).toHaveClass(/is-judging/);
    // The item from the dock is shown beside the tile, and both work together.
    await expect(page.locator(".partner.is-judging")).toContainText("Robot");
    for (const word of ["Combining…", "Mixing…", "Testing…"]) {
      await expect(page.locator(".label-judge")).toHaveText([word, word]);
    }
    await expect.poll(() => !!answer).toBe(true);
    answer(reasoned(ZORB));

    await expect(page.locator(".confetti").first()).toBeAttached();
    await expect(page.locator(".label-new")).toHaveText("✨ First ever discovery");
    await expect(boardTile(page, "Zorb")).toHaveCSS("border-style", "dashed");
    await expect(boardTile(page, "Earth")).toHaveCount(0);
    await expect(page.locator(".partner")).toHaveCount(0);
    await expect(page.locator(".confetti")).toHaveCount(0); // it cleans up after itself
    const recipes = JSON.parse(readFileSync(join(dataDir, "recipes/starter.json"), "utf8"));
    expect(recipes.at(-1)).toMatchObject({ output: "zorb", origin: "generated", reviewed: false });

    await page.reload();
    await expect(boardTile(page, "Zorb")).toHaveCSS("border-style", "dashed");
    await expect(dockTile(page, "Zorb")).toHaveCSS("border-style", "dashed");
  } finally {
    close();
  }
});

test("QS-5 the judge can answer with an element that exists, which gives it a new recipe", async ({
  page,
}) => {
  const { close } = await openJudged(page, () => reasoned({ kind: "existing", id: "fire" }));
  try {
    await dropRobotOnEarth(page);
    await expect(boardTile(page, "Fire")).toHaveCount(1);
    await expect(page.locator(".label-new")).toHaveText("✨ New recipe");
    await expect(boardTile(page, "Fire")).not.toHaveClass(/is-generated/);
    await expect(page.locator(".confetti")).toHaveCount(0);
  } finally {
    close();
  }
});

test("QS-5 a tile waits for one answer at a time, and the focus stays where the player is", async ({
  page,
}) => {
  const answers = [];
  const { close } = await openJudged(page, () => new Promise((done) => answers.push(done)));
  try {
    const fire = boardTile(page, "Fire");
    await dragToPoint(page, dockTile(page, "Fire"), 500, 230);
    await dockTile(page, "Robot").press("Enter");
    await fire.press("Enter");
    await expect(fire).toHaveClass(/is-judging/);
    await dragTo(page, dockTile(page, "Fire"), fire); // a second new pair, on the same tile
    await expect(page.getByText("Still thinking about these.")).toBeAttached();
    await expect(page.locator(".partner")).toHaveCount(1);
    await expect.poll(() => answers.length).toBe(1);
    await page.locator("#dock-search").focus();
    answers[0](reasoned(ZORB));
    await expect(boardTile(page, "Zorb")).toHaveCount(1);
    await expect(page.locator("#dock-search")).toBeFocused();
  } finally {
    close();
  }
});

test("QS-5 trouble with the judge changes nothing, and nothing is asked twice", async ({
  page,
}) => {
  let asked = 0;
  const { close } = await openJudged(page, () => {
    if (++asked === 1) throw new Error("offline");
    return reasoned({ kind: "nothing" });
  });
  try {
    await dropRobotOnEarth(page);
    const failed = page.locator(".label-fail");
    await expect(boardTile(page, "Earth")).toHaveClass(/is-unsure/); // an amber border, and no message
    await expect(failed).toHaveCount(0);
    await expect(boardTile(page, "Earth")).not.toHaveClass(/is-unsure/);
    for (let i = 0; i < 2; i++) {
      await dragTo(page, dockTile(page, "Robot"), boardTile(page, "Earth"));
      await expect(failed).toHaveText("✕ Can't combine");
      await expect(failed).toHaveCount(0);
    }
    expect(asked).toBe(2);
    await expect(boardTile(page, "Earth")).toHaveCount(1);
  } finally {
    close();
  }
});

test("QS-5 a tile put away while the judge thinks stays away, and the recipe is kept", async ({
  page,
}) => {
  let answer;
  const { close } = await openJudged(page, () => new Promise((done) => (answer = done)));
  try {
    await dropRobotOnEarth(page);
    await expect.poll(() => !!answer).toBe(true);
    const { x, y } = await center(boardTile(page, "Earth"));
    await page.mouse.click(x, y, { button: "right" }); // click() would wait for the pulse to stop
    await expect(boardTile(page, "Earth")).toHaveCount(0);
    await expect(page.locator(".partner")).toHaveCount(0);
    answer(reasoned(ZORB));
    await expect(page.getByText("Robot and Earth can now be combined.")).toBeAttached();
    await expect(page.locator(".ws-tile")).toHaveCount(0);
    await dropRobotOnEarth(page);
    await expect(boardTile(page, "Zorb")).toHaveCount(1);
  } finally {
    close();
  }
});

test("QS-5 the lights show the network, the server, and the AI, with details in the info window", async ({
  page,
  context,
}) => {
  const status = { judge: true, state: "fallback", model: "gemini/two" };
  const skipped = [{ what: "openai", problem: "OPENAI_API_KEY is not valid" }];
  const health = { getStatus: () => ({ ...status, skipped }) };
  const { close } = await openJudged(page, () => reasoned(ZORB), { health });
  const light = (name) => page.locator(`#light-${name}`);
  try {
    await expect(light("network")).toHaveAccessibleName("Network: working");
    await expect(light("server")).toHaveAccessibleName(/^Server: (working|slow) \(\d+ ms\)$/);
    await expect(light("judge")).toHaveAccessibleName("AI: using a fallback: gemini/two");
    await expect(light("judge")).toHaveText("◐");
    await page.locator("#info-button").click();
    await expect(page.locator("#info-skipped")).toHaveText(
      "Skipped openai: OPENAI_API_KEY is not valid",
    );
    status.state = "down";
    await page.getByRole("button", { name: "Close" }).click();
    await page.locator("#info-button").click(); // opening it looks again
    await expect(page.locator("#info-judge")).toHaveText(/✕ Not answering/);
    await context.setOffline(true);
    await expect(light("network")).toHaveText("✕");
    await expect(light("server")).toHaveAccessibleName("Server: not reachable");
    await context.setOffline(false);
    await expect(light("network")).toHaveText("●");
  } finally {
    close();
  }
});

test("QS-5 at the limit of every model, pairs just do not combine, and only the lights say why", async ({
  page,
}) => {
  let asked = 0;
  const status = { judge: true, state: "ready", model: "openai/one", skipped: [] };
  const health = { getStatus: () => status };
  const { close } = await openJudged(
    page,
    () => {
      asked++;
      const retryAt = Date.now() + 6 * 3600_000;
      const skipped = [{ what: "openai/one", problem: "limit reached", retryAt }];
      Object.assign(status, { judge: false, state: "limit", model: null, retryAt, skipped });
      throw Object.assign(new Error("every model is at its limit"), { isLimit: true });
    },
    { health },
  );
  try {
    await dropRobotOnEarth(page);
    const failed = page.locator(".label-fail");
    await expect(boardTile(page, "Earth")).toHaveClass(/is-unsure/);
    await expect(page.locator("#light-judge")).toHaveText("✕");
    await expect(page.locator("#light-judge")).toHaveAttribute(
      "title",
      /^AI: limit reached, next try after \d/,
    );
    await expect(boardTile(page, "Earth")).not.toHaveClass(/is-unsure/);
    await dragTo(page, dockTile(page, "Robot"), boardTile(page, "Earth"));
    await expect(boardTile(page, "Earth")).toHaveClass(/is-unsure/);
    await expect(failed).toHaveCount(0);
    expect(asked).toBe(1); // the second time, nothing was sent

    // Back online: the same pair is asked again.
    Object.assign(status, { judge: true, state: "ready" });
    await page.locator("#info-button").click();
    await expect(page.locator("#info-skipped")).toContainText("openai/one: limit reached");
    await page.getByRole("button", { name: "Close" }).click();
    await dragTo(page, dockTile(page, "Robot"), boardTile(page, "Earth"));
    await expect.poll(() => asked).toBe(2);
  } finally {
    close();
  }
});
