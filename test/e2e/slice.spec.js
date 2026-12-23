// QS-5 Browser smoke (Chromium): the slice's core path works in a real browser.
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

const dockCount = (page, name) =>
  dockTile(page, name)
    .locator(".dock-count")
    .innerText()
    .then((t) => Number(t.replace("×", "")));

test("QS-5 the starting dock renders the four elements with counts of 10", async ({ page }) => {
  await page.goto("/");
  for (const name of ["Earth", "Fire", "Water", "Air"]) {
    await expect(dockTile(page, name)).toBeVisible();
    expect(await dockCount(page, name)).toBe(10);
  }
  await expect(page.locator("#workspace-counter")).toHaveText("0 / 100");
});

test("QS-5 placing from the dock leaves the count unchanged", async ({ page }) => {
  await page.goto("/");
  await dragToPoint(page, dockTile(page, "Earth"), 600, 400);
  await expect(boardTile(page, "Earth")).toHaveCount(1);
  expect(await dockCount(page, "Earth")).toBe(10);
  await expect(page.locator("#workspace-counter")).toHaveText("1 / 100");
});

test("QS-5 a valid craft uses one of each input and adds the output", async ({ page }) => {
  await page.goto("/");
  await dragToPoint(page, dockTile(page, "Earth"), 500, 400);
  await dragTo(page, dockTile(page, "Air"), boardTile(page, "Earth"));
  await expect(boardTile(page, "Dust")).toHaveCount(1);
  await expect(page.locator(".label-new")).toHaveText("✨ New discovery");
  expect(await dockCount(page, "Earth")).toBe(9);
  expect(await dockCount(page, "Air")).toBe(9);
  expect(await dockCount(page, "Dust")).toBe(1);
});

test("QS-5 an invalid drop snaps back and changes nothing", async ({ page }) => {
  await page.goto("/");
  await dragToPoint(page, dockTile(page, "Earth"), 500, 400);
  await dragTo(page, dockTile(page, "Fire"), boardTile(page, "Earth"));
  await expect(page.locator(".ws-tile.is-failing")).toHaveCount(1);
  await expect(page.locator(".label-fail")).toHaveText("✕ Can't combine");
  await expect(boardTile(page, "Earth")).toHaveCount(1);
  expect(await dockCount(page, "Earth")).toBe(10);
  expect(await dockCount(page, "Fire")).toBe(10);
});

test("QS-5 the board and counts survive a reload", async ({ page }) => {
  await page.goto("/");
  await dragToPoint(page, dockTile(page, "Earth"), 500, 400);
  await dragTo(page, dockTile(page, "Air"), boardTile(page, "Earth"));
  await page.reload();
  await expect(boardTile(page, "Dust")).toHaveCount(1);
  expect(await dockCount(page, "Earth")).toBe(9);
  expect(await dockCount(page, "Dust")).toBe(1);
});

test("QS-5 a full workspace refuses a new item", async ({ page }) => {
  const board = Array.from({ length: 100 }, (_, i) => ({
    uid: `u${i + 1}`,
    item: "fire",
    x: (i % 10) * 130,
    y: Math.floor(i / 10) * 130,
  }));
  await page.addInitScript(
    (save) => {
      if (!localStorage.getItem("fc.save")) localStorage.setItem("fc.save", JSON.stringify(save));
    },
    {
      schema: 1,
      saved: new Date().toISOString(),
      inventory: { earth: 10, fire: 10, water: 10, air: 10 },
      workspace: { items: board, view: { x: 0, y: 0 } },
    },
  );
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
  await dragToPoint(page, dockTile(page, "Earth"), 500, 400);
  await dragTo(page, dockTile(page, "Fire"), boardTile(page, "Earth"));
  const animation = await page
    .locator(".ws-tile.is-failing")
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(animation).toBe("none");
});
