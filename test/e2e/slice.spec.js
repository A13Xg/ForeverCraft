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

// Waits until a tile is at rest. Landing squeezes it for a moment, which changes its measured edges.
const settled = (tile) =>
  tile.evaluate((el) => Promise.all(el.getAnimations().map(({ finished }) => finished)));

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

test("QS-5 reduced motion draws no effects", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  await dragToPoint(page, dockTile(page, "Earth"), 600, 230);
  await dragTo(page, dockTile(page, "Water"), boardTile(page, "Earth"));
  await expect(page.locator(".label-new")).toHaveText("✨ New discovery");
  await expect(page.locator("#effects")).not.toHaveAttribute("data-show");
  await expect(page.locator(".leaving")).toHaveCount(0);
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
  await settled(tile);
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
  await settled(boardTile(page, "Earth"));
  const before = await boardTile(page, "Earth").boundingBox();
  await ctrlDragTo(page, boardTile(page, "Earth"), 700, 250);
  await expect(boardTile(page, "Earth")).toHaveCount(2);
  expect((await boardTile(page, "Earth").first().boundingBox()).x).toBeCloseTo(before.x, 0);
});

test("QS-5 the middle button tells about a tile, in the workspace and in the dock", async ({
  page,
}) => {
  await page.goto("./");
  await dragToPoint(page, dockTile(page, "Earth"), 400, 250);
  const dialog = page.locator("#item-dialog");
  for (const tile of [boardTile(page, "Earth"), dockTile(page, "Earth")]) {
    await tile.click({ button: "middle", position: { x: 12, y: 80 } });
    await expect(dialog).toContainText("Earth");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  }
  await expect(boardTile(page, "Earth")).toHaveCount(1);
});

test("QS-5 a new element keeps its border until it is looked at in the dock, or used", async ({
  page,
}) => {
  await page.goto("./");
  const make = async (a, b) => {
    await dragToPoint(page, dockTile(page, a), 600, 230);
    await dragTo(page, dockTile(page, b), boardTile(page, a));
  };
  await make("Earth", "Water");
  const tiles = [boardTile(page, "Mud"), dockTile(page, "Mud")];
  for (const tile of tiles) await expect(tile).toHaveClass(/is-fresh/);
  await boardTile(page, "Mud").hover(); // only the dock counts
  await page.reload();
  for (const tile of tiles) await expect(tile).toHaveClass(/is-fresh/);

  await dockTile(page, "Earth").hover(); // the first move after loading has no distance yet
  await dockTile(page, "Mud").hover();
  for (const tile of tiles) await expect(tile).toHaveClass(/is-fading/);
  await page.keyboard.type("m"); // the dock is drawn again, and the fade goes on
  await expect(dockTile(page, "Mud")).toHaveClass(/is-fading/);
  await page.keyboard.press("Escape");
  for (const tile of tiles) await expect(tile).not.toHaveClass(/is-fresh|is-fading/);
  await page.reload();
  await expect(dockTile(page, "Mud")).not.toHaveClass(/is-fresh/);

  await page.locator("#clear-button").click();
  await make("Fire", "Water");
  await expect(dockTile(page, "Steam")).toHaveClass(/is-fresh/);
  await dragTo(page, dockTile(page, "Earth"), dockTile(page, "Steam")); // dragging over it is not looking
  await expect(dockTile(page, "Steam")).not.toHaveClass(/is-fading/);
  await page.locator("#dock-sort").focus();
  await dragTo(page, dockTile(page, "Air"), boardTile(page, "Steam"));
  await expect(dockTile(page, "Steam")).toHaveClass(/is-fading/);
});

test("QS-5 the sound can be turned off, and stays off", async ({ page }) => {
  await page.goto("./");
  const button = page.locator("#sound-button");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await page.locator("#info-button").click();
  await expect(page.locator("#info-volume")).toHaveValue("0");
  await page.locator("#info-volume").fill("80");
  await expect(button).toHaveAttribute("aria-pressed", "true");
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
  // The copy slides out of the first tile, so they only lie apart after a moment.
  const isApart = async () => {
    const a = await boardTile(page, "Earth").first().boundingBox();
    const b = await boardTile(page, "Earth").last().boundingBox();
    return Math.abs(a.x - b.x) >= 112 || Math.abs(a.y - b.y) >= 112;
  };
  await expect.poll(isApart).toBe(true);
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
async function withAdmin(
  page,
  run,
  { isUnlocked = true, clashes = [], ideas = [], health, strong, ask } = {},
) {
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
  writeFileSync(
    join(dataDir, "review/ideas.jsonl"),
    ideas.map((i) => JSON.stringify(i)).join("\n"),
  );
  if (isUnlocked) await page.addInitScript(() => localStorage.setItem("fc.admin", "true"));
  const server = await startProxy({ admin: true, dataDir, health, strong, ask, log: () => {} });
  try {
    await page.goto(`http://localhost:${server.address().port}/proxy/3000/`);
    await expect(page.locator("#admin-count")).toHaveText(String(4 + clashes.length));
    if (isUnlocked) await page.locator("#admin-button").click();
    const readSuggestions = () =>
      JSON.parse(readFileSync(join(dataDir, "review/suggestions.json"), "utf8"));
    // What the judge adds while the admin works.
    const addRecipe = (recipe) =>
      writeFileSync(
        join(dataDir, "recipes/starter.json"),
        JSON.stringify([...read("recipes"), recipe]),
      );
    const has = (kind, id) => read(kind).some((r) => r.id === id);
    await run({ has, read, readSuggestions, addRecipe });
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

test("QS-5 the answers of the AI can be read, filtered, and searched", async ({ page }) => {
  const entry = (time, inputs, output, ideas) => ({
    at: `2027-01-02T0${time}:00:00Z`,
    inputs,
    kind: output ? "existing" : "nothing",
    output,
    reason: `Reason ${time}.`,
    model: "openai/one",
    ideas: ideas.map(([name, listed, fit]) => ({ name, listed, fit, link: `${name}!` })),
  });
  const ideas = [
    entry(1, ["air", "sun"], "sky", [["Sky", "sky", "strong"]]),
    entry(2, ["mud", "sun"], null, [["Brick", null, "fair"]]),
    entry(3, ["gone", "sun"], null, [["<b>Ash</b>", null, "weak"]]),
  ];
  await withAdmin(
    page,
    async () => {
      await page.locator("#answers-button").click();
      const rows = page.locator(".answer");
      await expect(page.locator(".answer-pair")).toHaveText([
        "gone + ✨ Sun = nothing", // no longer in the game, so only the id
        "✨ Mud + ✨ Sun = nothing",
        "✨ Air + ✨ Sun = ✨ Sky",
      ]);
      await rows.first().locator("summary").click();
      await expect(rows.first()).toContainText("Reason 3.");
      await expect(rows.first().locator("td").first()).toHaveText("<b>Ash</b>");
      await page.locator("#answers-filter").selectOption("dropped");
      await expect(rows).toHaveCount(1);
      await expect(rows).toContainText("Had a good idea");
      await page.locator("#answers-filter").selectOption("all");
      await page.locator("#answers-search").fill("sky");
      await expect(rows).toHaveCount(1);
      await rows.locator("summary").click();
      await expect(rows.locator("td").first()).toContainText("picked");
      await page.keyboard.press("Escape");
      await expect(page.locator("#admin-dialog")).toBeVisible();
    },
    { ideas },
  );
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

    await page.locator("#helper-denied > summary").click();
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
    const log = page.locator("#helper-log-lines");
    await expect(log).toContainText("No answer: it is at its limit, or busy.");
    await ask.click();
    await expect(message).toContainText("Got 4 of 4 (1,200 tokens in, 30 out).");
    await expect(log).toContainText("Question 1 of 1: sent recipes 1 to 4 of 4.");
    await expect(log).toContainText("approve: Air + Fire = Energy (Heat is energy)");
    await expect(log).toContainText("1 approve, 0 deny, 0 unsure");
    await expect(log, "the log starts again").not.toContainText("at its limit");
    await expect(page.locator("#helper-log-now")).toBeEmpty();
    await expect(page.locator("#helper-preview summary").first()).toHaveText("Auto-approve: 1");
    const stateOf = () => read("recipes").find((r) => r.id === "t-0").reviewed;
    expect(stateOf()).toBe(false);
    await page.getByRole("button", { name: "Apply to 1 recipe" }).click();
    await expect(message).toHaveText(/Auto-approved 1/);
    expect(stateOf()).toBe("auto");
  };
  await withAdmin(page, run, { health });
});

test("QS-5 recipes marked unsure can go through the helper again with a strong model", async ({
  page,
}) => {
  const asked = [];
  const api = {
    buildTextRequest: ({ system, question }, { models, effort }) => {
      asked.push({ system, lines: question.split("\n").sort(), model: models[0], effort });
      return question;
    },
    send: async (question) => ({
      response: {
        recipes: question.split("\n").map((line) => ({
          id: line.split(":")[0],
          decision: asked.length === 1 ? "unsure" : "approve",
          reason: "Iffy",
        })),
      },
      usage: { input: 1, cached: 0, written: 0, output: 1 },
    }),
    parseResponse: (response) => response,
  };
  const only = (model) => ({ getUsable: async () => [{ name: "openai", models: [model], api }] });
  const run = async ({ read }) => {
    const message = page.locator("#helper-message");
    const which = page.locator("#helper-which");
    await page.locator("#helper-button").click();
    await expect(page.locator("#helper-model")).toHaveValue("openai/small");
    await page.locator("#helper-ask").click();
    await page.getByRole("button", { name: "Apply to 4 recipes" }).click();
    await expect(message).toContainText("left 4 for you");
    await expect(which.locator("option")).toHaveText([
      "Not looked at yet (0)",
      "Marked unsure (4)",
    ]);
    await which.selectOption("again");
    await expect(page.locator("#helper-model")).toHaveValue("openai/big");
    await expect(page.locator("#helper-effort")).toHaveValue("high");
    await page.locator("#helper-ask").click();
    await expect(page.locator("#helper-log-lines")).toContainText("a second pass over 4 recipes");
    await page.getByRole("button", { name: "Apply to 4 recipes" }).click();
    await expect(message).toContainText("Auto-approved 4");
    expect(read("recipes").filter((r) => r.reviewed === "auto")).toHaveLength(4);
    const [first, second] = asked;
    expect([first.model, second.model, second.effort]).toEqual(["small", "big", "high"]);
    expect([second.system, second.lines]).toEqual([first.system, first.lines]);
  };
  await withAdmin(page, run, { health: only("small"), strong: only("big") });
});

test("QS-5 the icon of an element can be changed in the review", async ({ page }) => {
  await withAdmin(page, async ({ read }) => {
    const iconOf = (id) => read("items").find((item) => item.id === id).emoji;
    const search = page.locator("#icon-search");
    const message = page.locator("#admin-message");
    await page.getByRole("button", { name: "Change the icon of Sky" }).click();
    await expect(page.locator("#icon-note"), "it is not approved yet").toBeHidden();
    await search.fill("castle");
    await page.locator(".icon-choice", { hasText: "🏰" }).click();
    await expect(message).toHaveText("Sky is now 🏰.");
    expect(iconOf("sky")).toBe("🏰");

    // Letters typed in here are not the keys of the menu, and any emoji can be pasted.
    await page.getByRole("button", { name: "Change the icon of Sky" }).click();
    await search.pressSequentially("add");
    await search.fill("🧑‍🚀");
    await search.press("Enter");
    await expect(message).toHaveText("Sky is now 🧑‍🚀.");
    expect(read("recipes").filter((r) => r.output === "sky")).toHaveLength(2);
    await page.locator("#admin-undo").click();
    await expect.poll(() => iconOf("sky")).toBe("🏰");

    await page.getByRole("button", { name: "Auto-workflow" }).click();
    await page.getByRole("button", { name: "Change the icon of Sky" }).click();
    await search.fill("high voltage");
    await search.press("Enter");
    await expect(message).toHaveText("Sky is now ⚡.");
  });
});

test("QS-5 approved recipes can be searched and removed, after a warning about what breaks", async ({
  page,
}) => {
  await withAdmin(page, async ({ has }) => {
    const warning = page.locator(".live-warning");
    const cards = page.locator("#approved-list .review");
    const message = page.locator("#admin-message");
    await page.locator("#admin-approved-button").click();
    await expect(page.locator(".live-note").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Change the icon of Energy" })).toHaveCount(0);
    await page.locator("#approved-search").fill("zzz");
    await expect(page.locator("#approved-empty")).toBeVisible();
    await page.locator("#approved-search").fill("dust");
    await expect(cards.first().locator(".name")).toHaveText("Dust");

    await page.getByRole("button", { name: "Change the icon of Dust" }).click();
    await expect(page.locator("#icon-note")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.locator("#approved-search").fill("cloud");
    const remove = page.getByRole("button", { name: "Remove all recipes for Cloud" });
    await remove.click();
    await expect(warning).toContainText("This changes the games of all players");
    await expect(warning).toContainText(/This breaks \d+ other recipes?: .*Air \+ Cloud = Sky/);
    await expect(warning).toContainText(/Nothing else makes Cloud.* lose them from their dock/);
    await warning.getByRole("button", { name: "Cancel" }).click();
    await expect(warning).toHaveCount(0);
    expect(has("items", "cloud")).toBe(true);

    await remove.click();
    await warning.getByRole("button", { name: /^Remove \d+ recipe/ }).click();
    await expect(message).toContainText("Also removed: Cloud");
    expect([has("items", "cloud"), has("items", "sky")]).toEqual([false, false]);
    await page.locator("#admin-undo").click();
    await expect(message).toHaveText("Undone: Cloud.");
    expect([has("items", "cloud"), has("items", "sky")]).toEqual([true, true]);
  });
});

test("QS-5 a missing ingredient gets a connection recipe in a pop-up, and the work underneath stays", async ({
  page,
}) => {
  const asked = [];
  let isSlow = false;
  let release;
  const ask = async () => {};
  ask.text = async ({ question }) => {
    asked.push(question);
    if (isSlow) await new Promise((done) => (release = done));
    return {
      elements: [
        {
          name: "Cocoa",
          emoji: "🫘",
          description: "A bean.",
          tags: [],
          also_called: [],
          made_by: [],
        },
      ],
    };
  };
  const addIt = async ({ read, has }) => {
    const build = page.locator("#build-dialog");
    const connect = page.locator("#connect-dialog");
    const options = page.locator(".item-option");
    await page.locator("#admin-new").click();

    // Arrows and Enter pick one, and Escape only closes the list.
    await page.locator("#build-first").pressSequentially("e");
    await expect(options.first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(options).toHaveCount(0);
    await expect(build).toBeVisible();
    await page.locator("#build-first").fill("clou");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.locator("#build-first")).toHaveValue("Cloud");
    await expect(page.locator("#build-first")).toHaveAttribute("data-item-id", "cloud");
    await page.locator("#build-second").fill("Cocoa");
    await page.locator("#build-result").fill("sky");
    await options
      .filter({ hasText: /^.+Sky$/ })
      .first()
      .click();

    await build.getByRole("button", { name: "Add a connection recipe for Cocoa" }).click();
    await expect(page.locator("#connect-result")).toHaveText("Cocoa");
    const use = page.locator("#connect-save");
    await expect(use).toBeDisabled();
    await page.locator("#connect-first").fill("Nougat");
    await expect(connect).toContainText("Not in the game");
    await page.locator("#connect-first").fill("air");
    await page.locator("#connect-second").fill("cloud");
    await expect(page.locator("#connect-message")).toHaveText("Air + Cloud makes Sky already.");
    await expect(use).toBeDisabled();
    await page.locator("#connect-first").fill("dust");
    await page.locator("#connect-second").fill("rain");
    await use.click();
    await expect(connect).toBeHidden();
    await expect(page.locator("#build-connections")).toContainText("Dust + Rain = Cocoa");
    await expect(page.locator("#build-first")).toHaveValue("Cloud");
    await expect(page.locator("#build-result")).toHaveValue("Sky");

    await page.locator("#build-plan").click();
    await expect(page.getByLabel("First element that makes Cocoa")).toHaveValue("Dust");
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("need `made_by`: none");

    // Changing it keeps the plan, and nobody is asked again.
    await build.getByRole("button", { name: "Change the connection recipe for Cocoa" }).click();
    await page.locator("#connect-first").fill("mud");
    await use.click();
    await expect(page.getByLabel("First element that makes Cocoa")).toHaveValue("Mud");
    expect(has("items", "cocoa")).toBe(false);
    await build.getByRole("button", { name: "Approve" }).click();
    await expect(build).toBeHidden();
    const pairs = read("recipes").map((r) => `${r.inputs.join("+")}=${r.output}`);
    expect(pairs).toEqual(expect.arrayContaining(["cloud+cocoa=sky", "mud+rain=cocoa"]));
    expect(asked).toHaveLength(1);

    // One that is chosen while the AI is still working is kept too.
    isSlow = true;
    await page.locator("#admin-new").click();
    await page.locator("#build-first").fill("Mud");
    await page.locator("#build-second").fill("Cocoa Bean");
    await page.locator("#build-result").fill("Sky");
    await page.locator("#build-plan").click();
    await expect.poll(() => asked.length).toBe(2);
    await build.getByRole("button", { name: "Add a connection recipe for Cocoa Bean" }).click();
    await page.locator("#connect-first").fill("dust");
    await page.locator("#connect-second").fill("rain");
    await use.click();
    isSlow = false; // it asks once more, because the first answer had no pair
    release();
    await expect(page.getByLabel("First element that makes Cocoa Bean")).toHaveValue("Dust");
    await expect(page.getByLabel("Second element that makes Cocoa Bean")).toHaveValue("Rain");
  };
  await withAdmin(page, addIt, { ask });
});

test("QS-5 a recipe can be replaced by another one, with a new ingredient that is connected", async ({
  page,
}) => {
  const ask = async () => {};
  const way = (first, second) => ({ first, second, why: "Fits" });
  ask.text = async () => ({
    elements: [
      {
        name: "Cocoa",
        emoji: "🫘",
        description: "A bean.",
        tags: [],
        also_called: [],
        made_by: [way("dust", "rain"), way("mud", "rain")],
      },
    ],
  });
  const suggestedBy = async ({ has, read, addRecipe }) => {
    const dialog = page.locator("#build-dialog");
    const approve = dialog.getByRole("button", { name: "Approve" });
    await page.getByRole("button", { name: "Replace Air + Cloud = Sky" }).click();
    await expect(page.locator("#build-first")).toHaveValue("Air");
    await expect(page.locator("#build-result")).toHaveValue("Sky");
    await page.locator("#build-first").fill("cocoa");
    await expect(dialog.getByText("New, will be created")).toBeVisible();
    // The list underneath shows what the judge adds meanwhile, so that Approve never includes it unseen.
    const late = { id: "t-9", inputs: ["energy", "energy"], output: "sky", reviewed: false };
    addRecipe(late);
    await page.keyboard.press("Enter");
    await expect(page.locator(".build-entry")).toContainText("Cocoa");
    await expect(page.locator(".build-effects")).toContainText("Air + Cloud = Sky is replaced.");

    // The pair that makes it can be changed, and a pair that is taken is refused.
    const first = page.getByLabel("First element that makes Cocoa");
    await expect(first).toHaveValue("Dust");
    await first.fill("nope");
    await expect(approve).toBeDisabled();
    await dialog.getByRole("button", { name: "Mud + Rain" }).click();
    await expect(first).toHaveValue("Mud");
    expect(has("items", "cocoa"), "nothing is saved yet").toBe(false);
    await expect(
      page.getByRole("button", { name: "Replace Energy + Energy = Sky" }),
    ).toBeAttached();
    await dialog.getByRole("button", { name: "Abort" }).click();
    expect(has("items", "cocoa")).toBe(false);
    // The list was drawn again, and the keys of the menu still work.
    await expect(page.locator("#admin-dialog *:focus")).toHaveCount(1);

    await page.getByRole("button", { name: "Replace Air + Cloud = Sky" }).click();
    await page.locator("#build-first").fill("cocoa");
    await page.keyboard.press("Enter");
    await approve.click();
    await expect(dialog).toBeHidden();
    await expect(page.locator("#admin-message")).toHaveText(
      "Added Cocoa + Cloud = Sky, with Cocoa as new.",
    );
    const pairs = read("recipes").map((r) => `${r.inputs.join("+")}=${r.output}`);
    expect(pairs).toEqual(expect.arrayContaining(["cloud+cocoa=sky", "dust+rain=cocoa"]));
    expect(pairs).not.toContain("air+cloud=sky");
    await page.locator("#admin-undo").click();
    await expect.poll(() => has("items", "cocoa")).toBe(false);
    expect(has("recipes", "t-1")).toBe(true);

    await page.locator("#admin-new").click();
    await expect(page.locator("#build-first")).toHaveValue("");
  };
  await withAdmin(page, suggestedBy, { ask });
});

test("QS-5 decisions of the helper can be changed before they are saved, and acknowledged after", async ({
  page,
}) => {
  await withAdmin(page, async ({ has, read }) => {
    const recipeOf = (id) => read("recipes").find((r) => r.id === id);
    const message = page.locator("#helper-message");
    await page.locator("#helper-button").click();
    const download = page.waitForEvent("download");
    await page.locator("#helper-download").click();
    const list = JSON.parse(readFileSync(await (await download).path(), "utf8"));
    for (const r of list.recipes) [r.decision, r.reason] = ["approve", "Fits"];
    await page.locator("#helper-input").fill(JSON.stringify(list));
    await page.locator("#helper-check").click();
    await page.locator("#helper-preview summary").first().click();
    const decide = (title) => page.getByLabel(`Decision for ${title}`);
    await decide("Cloud + Energy = Sky").selectOption("deny");
    await decide("Air + Cloud = Sky").selectOption("approve"); // as it was
    await decide("Fire + Sky = Sun").selectOption("leave");
    await expect(page.locator("#helper-preview summary").first()).toHaveText(
      "Auto-approve: 4 (2 changed by you)",
    );
    await page.getByRole("button", { name: "Apply to 4 recipes" }).click();
    await expect(message).toContainText("You approved 0 and denied 1.");
    expect([has("recipes", "t-2"), recipeOf("t-3").reviewed]).toEqual([false, false]);

    await page.locator("#helper-approved > summary").click();
    await page.getByRole("button", { name: "Acknowledge: Air + Fire = Energy" }).click();
    await expect(page.locator("#helper-approved-count")).toHaveText("1");
    await expect(page.locator("#helper-approved-seen-count")).toHaveText("1");
    expect(recipeOf("t-0").seen).toBe(true);
    const all = page.locator("#helper-approved-all");
    await all.click();
    await expect(page.locator("#helper-sure")).toContainText("All 1, are you sure?");
    await page.locator("#helper-sure-no").click();
    expect(recipeOf("t-1").seen).toBeUndefined();
    await all.click();
    await page.locator("#helper-sure-yes").click();
    await expect(page.locator("#helper-approved-count")).toHaveText("0");
    await expect(all).toBeHidden();
    await page.locator("#helper-approved-seen > summary").click();
    await expect(page.locator("#helper-approved-seen-list li")).toHaveCount(2);
  });
});

test("QS-5 admin mode has a striped frame, and a button at the top to leave it", async ({
  page,
}) => {
  await withAdmin(page, async () => {
    await page.locator("#admin-dialog").getByRole("button", { name: "Close" }).click();
    const box = await page.locator("#game-root").boundingBox();
    const { width, height } = page.viewportSize();
    for (const side of [box.x, box.y, width - box.x - box.width, height - box.y - box.height]) {
      expect(side).toBeGreaterThanOrEqual(10);
    }
    await page.getByRole("button", { name: "Exit admin mode" }).click();
    await expect(page.locator("#admin-button")).toBeHidden();
    await expect(page.locator("#admin-exit")).toBeHidden();
    expect(await page.locator("#game-root").boundingBox()).toEqual({ x: 0, y: 0, width, height });
  });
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
    await page.getByRole("button", { name: "Suggested 2" }).click();
    await expect(page.locator(".suggested")).toHaveCount(2);
    await expect(page.locator(".suggested").first()).toContainText("Air + Cloud");
    await expect(page.locator("#admin-suggested button"), "only to look at").toHaveCount(0);
    await page.getByRole("button", { name: "Back to review" }).click();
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

    await expect(page.locator("#effects")).toHaveAttribute("data-show", "first");
    await expect(page.locator(".label-new")).toHaveText("✨ First ever discovery");
    await expect(boardTile(page, "Zorb")).toHaveClass(/is-fresh/);
    await expect(boardTile(page, "Earth")).toHaveCount(0);
    await expect(page.locator(".partner")).toHaveCount(0);
    await expect(page.locator("#effects")).not.toHaveAttribute("data-show"); // it cleans up after itself
    await expect(page.locator(".leaving")).toHaveCount(0);
    const recipes = JSON.parse(readFileSync(join(dataDir, "recipes/starter.json"), "utf8"));
    expect(recipes.at(-1)).toMatchObject({ output: "zorb", origin: "generated", reviewed: false });

    await page.reload();
    const border = (tile) => tile.evaluate((el) => getComputedStyle(el, "::after").borderStyle);
    expect(await border(boardTile(page, "Zorb"))).toBe("dashed");
    expect(await border(dockTile(page, "Zorb"))).toBe("dashed");
  } finally {
    close();
  }
});

test("QS-5 what the AI makes while the game runs is in the review menu without a reload", async ({
  page,
}) => {
  test.slow(); // the review menu shows all of the real data here
  await page.addInitScript(() => localStorage.setItem("fc.admin", "true"));
  const { dataDir, close } = await openJudged(page, () => reasoned(ZORB), { admin: true });
  const isSaved = () =>
    readFileSync(join(dataDir, "recipes/starter.json"), "utf8").includes('"zorb"');
  try {
    const count = page.locator("#admin-count");
    await expect(page.locator("#admin-button")).toBeVisible();
    const before = Number(await count.textContent());
    await dropRobotOnEarth(page);
    await expect(boardTile(page, "Zorb")).toBeVisible();
    await expect(count).toHaveText(String(before + 1));
    await page.locator("#admin-button").click();
    await page.getByRole("button", { name: "Deny Zorb" }).click();
    await expect(page.locator("#admin-message")).toHaveText("Denied Zorb.");
    expect(isSaved()).toBe(false);
    await page.locator("#admin-undo").click();
    await expect(page.getByRole("button", { name: "Deny Zorb" })).toBeVisible();
    expect(isSaved()).toBe(true);
  } finally {
    close();
  }
});

test("QS-5 a bar for each pair follows the AI, and never goes back", async ({ page }) => {
  const asked = [];
  const { close } = await openJudged(
    page,
    (content, inputs, notes, onServed, onStage) =>
      new Promise((done, fail) => asked.push({ done, fail, onStage })),
  );
  try {
    const panel = page.locator("#progress");
    const bars = panel.getByRole("progressbar");
    await expect(panel).toBeHidden();
    await dropRobotOnEarth(page);
    await expect(page.locator("#progress-summary")).toHaveText("Robot + Earth: Submitted");
    await expect.poll(() => asked.length).toBe(1);
    const level = async () => Number(await bars.first().getAttribute("aria-valuenow"));
    const steps = [
      ["sent", "openai/one", "Waiting for one"],
      ["thinking", "openai/one", "one is thinking"],
      ["sent", "gemini/two", "Trying two"],
      ["answering", "gemini/two", "two is answering"],
    ];
    let last = await level();
    for (const [stage, model, words] of steps) {
      asked[0].onStage({ stage, model });
      await expect(page.locator("#progress-summary")).toHaveText(`Robot + Earth: ${words}`);
      expect(await level()).toBeGreaterThan(last);
      last = await level();
    }

    await dragToPoint(page, dockTile(page, "Fire"), 800, 330);
    await dragTo(page, dockTile(page, "Robot"), boardTile(page, "Fire"));
    await expect(page.locator("#progress-summary")).toHaveText("2 combinations");
    await expect(bars).toHaveCount(2);
    await expect(page.locator(".progress-pair").first()).toBeHidden();
    await page.locator("#progress-toggle").click();
    await expect(page.locator(".progress-pair")).toHaveText(["Robot + Earth", "Robot + Fire"]);
    await expect(page.locator(".progress-stage").first()).toHaveText("two is answering");

    await expect.poll(() => asked.length).toBe(2);
    asked[0].done(reasoned(ZORB));
    await expect(page.locator(".progress-stage").first()).toHaveText("🗿 Zorb");
    asked[1].fail(new Error("offline"));
    await expect(page.locator(".progress-row.is-bad")).toContainText("No answer");
    await expect(panel).toBeHidden({ timeout: 8000 });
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
    await expect(page.locator("#effects")).not.toHaveAttribute("data-show");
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
