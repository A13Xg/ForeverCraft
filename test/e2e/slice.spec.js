// QS-5 Browser smoke (Chromium): the slice's core path works in a real browser.
import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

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
  await page.goto("/");
  for (const name of ["Earth", "Fire", "Water", "Air"]) {
    await expect(dockTile(page, name)).toBeVisible();
    await expect(dockCount(page, name)).toHaveCount(0);
  }
  await expect(page.locator("#workspace-counter")).toHaveText("0 / 100");
});

test("QS-5 placing from the dock keeps the element", async ({ page }) => {
  await page.goto("/");
  await dragToPoint(page, dockTile(page, "Earth"), 600, 400);
  await expect(boardTile(page, "Earth")).toHaveCount(1);
  await expect(page.locator("#workspace-counter")).toHaveText("1 / 100");
});

test("QS-5 a normal craft adds the output and uses nothing up", async ({ page }) => {
  await page.goto("/");
  await dragToPoint(page, dockTile(page, "Earth"), 500, 400);
  await dragTo(page, dockTile(page, "Air"), boardTile(page, "Earth"));
  await expect(boardTile(page, "Dust")).toHaveCount(1);
  await expect(page.locator(".label-new")).toHaveText("✨ New discovery");
  await expect(dockTile(page, "Dust")).toBeVisible();
});

test("QS-5 an invalid drop snaps back and changes nothing", async ({ page }) => {
  await page.goto("/");
  await dragToPoint(page, dockTile(page, "Air"), 500, 400);
  await dragTo(page, dockTile(page, "Fire"), boardTile(page, "Air"));
  await expect(page.locator(".ws-tile.is-failing")).toHaveCount(1);
  await expect(page.locator(".label-fail")).toHaveText("✕ Can't combine");
  await expect(boardTile(page, "Air")).toHaveCount(1);
});

test("QS-5 the board and counts survive a reload", async ({ page }) => {
  await page.goto("/");
  await dragToPoint(page, dockTile(page, "Earth"), 500, 400);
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
  await page.goto("/");
  await expect(page.locator("#workspace-counter")).toHaveText("100 / 100");
  await dragToPoint(page, dockTile(page, "Water"), 800, 600);
  await expect(page.locator("#capacity-notice")).toBeVisible();
  await expect(page.locator("#workspace-counter")).toHaveText("100 / 100");
});

test("QS-5 keyboard can craft without the mouse", async ({ page }) => {
  await page.goto("/");
  await dragToPoint(page, dockTile(page, "Earth"), 500, 400);
  await dockTile(page, "Air").focus();
  await page.keyboard.press("Enter");
  await boardTile(page, "Earth").focus();
  await page.keyboard.press("Enter");
  await expect(boardTile(page, "Dust")).toHaveCount(1);
});

test("QS-5 reduced motion keeps the failure outline static", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await dragToPoint(page, dockTile(page, "Air"), 500, 400);
  await dragTo(page, dockTile(page, "Fire"), boardTile(page, "Air"));
  const animation = await page
    .locator(".ws-tile.is-failing")
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(animation).toBe("none");
});

test("QS-5 clicking a dock element places a copy in a free spot", async ({ page }) => {
  await page.goto("/");
  await dockTile(page, "Earth").click();
  await dockTile(page, "Water").click();
  await expect(page.locator(".ws-tile")).toHaveCount(2);
  const a = await boardTile(page, "Earth").boundingBox();
  const b = await boardTile(page, "Water").boundingBox();
  expect(Math.abs(a.x - b.x) >= 112 || Math.abs(a.y - b.y) >= 112).toBe(true);
});

test("QS-5 dropping a tile on the dock puts it away", async ({ page }) => {
  await page.goto("/");
  await dockTile(page, "Earth").click();
  await dragTo(page, boardTile(page, "Earth"), dockTile(page, "Fire"));
  await expect(page.locator(".ws-tile")).toHaveCount(0);
});

test("QS-5 the keyboard can move and remove a workspace tile", async ({ page }) => {
  await page.goto("/");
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
  await page.goto("/");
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
  await page.goto("/");
  await page.locator("#dock-sort").selectOption("name");
  await expect(page.locator(".dock-tile .name")).toHaveText(["Air", "Earth", "Fire", "Water"]);
});

test("QS-5 discoveries show found recipes and hide the rest", async ({ page }) => {
  await seedSave(page, { inventory: { earth: 5, fire: 5, lava: 1 } });
  await page.goto("/");
  await expect(page.locator("#discoveries-count")).toHaveText("3 / 17");
  await page.locator("#discoveries-button").click();
  await expect(page.locator(".card").filter({ hasText: "Lava" })).toContainText("Earth + Fire");
  await expect(page.locator(".card.is-unknown")).toHaveCount(14);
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
  await page.goto("/");
  await dragTo(page, boardTile(page, "Fire"), boardTile(page, "Mud"));
  await expect(page.locator(".label-fail")).toHaveText("✕ Not enough Mud");
});

test("QS-5 a new hardcore game counts crafted items and keeps sources unlimited", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator("#new-game-button").click();
  await page.getByRole("radio", { name: "Hardcore" }).check();
  await page.getByRole("button", { name: "Start new game" }).click();
  await expect(page.locator("#mode-label")).toBeVisible();
  await dockTile(page, "Earth").click();
  await dragTo(page, dockTile(page, "Water"), boardTile(page, "Earth"));
  await expect(dockCount(page, "Earth")).toHaveCount(0);
  await expect(dockCount(page, "Mud")).toHaveText("×10");
  await dragTo(page, dockTile(page, "Fire"), boardTile(page, "Mud"));
  await expect(dockCount(page, "Mud")).toHaveText("×9");
  await expect(dockCount(page, "Brick")).toHaveText("×9");
  await page.reload();
  await expect(dockCount(page, "Brick")).toHaveText("×9");
});

test("QS-5 a new game asks first, then resets everything", async ({ page }) => {
  await seedSave(page, { inventory: { earth: 1, lava: 1 } });
  await page.goto("/");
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
  const ids = JSON.parse(readFileSync("src/data/items/starter.json", "utf8")).map((i) => i.id);
  await seedSave(page, { inventory: Object.fromEntries(ids.map((id) => [id, 1])) });
  await page.goto("/");
  await expect(page.locator("#banner")).toContainText("all 17");
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.locator("#banner")).toBeHidden();
});

test("QS-5 an unreadable save is set aside, not destroyed", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("fc.save", "{broken"));
  await page.goto("/");
  await dockTile(page, "Earth").click();
  expect(await page.evaluate(() => localStorage.getItem("fc.save.rejected"))).toBe("{broken");
});
