# ForeverCraft — Backlog task drafts

> Everything below was built by 2026-12-23. Kept for its acceptance criteria; see ROADMAP.md for status.

Drafted tasks for slice deliverables that are not active yet. A block moves into `docs/TASKLIST.md` when its roadmap item becomes the active job. Task IDs stay the same when they move.

Parked tasks (desktop, AI, progression) are in `docs/later/P0-backlog_FULL.md`.

---

## P0.2 — Local static server

- [x] **P0-06 Static server**
  1. `scripts/serve.js` using `node:http` only (no dependency). Serves `src/client` and `src/data` as static files. Port from `PORT`, default 3000. Path traversal outside those folders returns 404.
  2. Acceptance: `npm start` then `GET /` returns the client HTML with status 200.
  3. Depends on: P0-02.

- [x] **P0-07 Content-Security-Policy**
  1. `src/client/index.html` has a CSP `<meta>` tag that blocks inline scripts and remote origins. Add `_headers` at deploy time with the same policy (ADR 0006).
  2. Acceptance: the page loads with no CSP console errors, and a test in `test/server/` asserts the meta tag.
  3. Depends on: P0-06.

- [x] **P0-08 Static server smoke tests**
  1. `test/server/serve.test.js` starts the server on an ephemeral port and checks `/`, `/data/items/starter.json`, a traversal path, and a 404 path.
  2. Acceptance: `npm run test:quick` runs and passes.
  3. Depends on: P0-06, P0-07.

---

## P0.3 — Core engine slice

- [x] **P0-10 Items and data loading with validation**
  1. `src/core/items.js` and `src/data/items/starter.json` (at least 3 items). `loadItems` throws on duplicate ids, missing fields, or unknown tags.
  2. Acceptance: tests cover valid and invalid input.

- [x] **P0-11 Recipes and combine**
  1. `src/core/recipes.js` and `src/data/recipes/starter.json` (at least 2 recipes).
  2. `loadRecipes` validates that every referenced item exists (fails fast).
  3. `combine(recipeBook, inputIds)` sorts inputs, looks up the recipe, returns `{ output }` or `null`. Does not mutate inputs.
  4. Acceptance: tests cover order independence, no-match returns null, and invalid recipe reference throws.
  5. Depends on: P0-10.

- [x] **P0-12 Inventory functions**
  1. `src/core/inventory.js`: `addItem` and `removeItem`, both pure. `removeItem` throws if insufficient.
  2. Acceptance: tests check immutability (input object unchanged) and the throw case.

- [x] **P0-20 Pure resolver in core**
  1. `src/core/resolver.js`: `pairKey(ids)` (sorted, joined with `+`, order-independent) and `resolveAuthored(recipeBook, ids)` returning `{ status: 'found', output }` or `{ status: 'unknown' }`.
  2. No I/O. Unknown pairs return a status, they do not throw.
  3. Acceptance: tests show `pairKey(['b','a'])` equals `pairKey(['a','b'])`, and unknown pairs return `{ status: 'unknown' }`.
  4. Depends on: P0-11.

---

## P0.4 — Client shell and local save

- [x] **P0-13 Client shell page**
  1. `src/client/index.html`, `main.js`, `css/`. Renders the dock from data (names and counts).
  2. Uses only `src/core` and `platform.js`. No Node imports.
  3. Acceptance: `npm start` shows the inventory in a browser.
  4. Depends on: P0-06, P0-12.

- [x] **P0-14 Platform adapter (web)**
  1. `src/client/platform.js` with `save` and `load`, backed by `localStorage`.
  2. Acceptance: a value saved then loaded after reload is identical.
  3. Depends on: P0-13.

---

## P1.1 — Drag-and-drop combine

- [x] **P1-01 Drag one item onto another**
  1. Placing from the dock leaves the count unchanged (FR-2). A matching recipe with enough counts uses one of each input and adds the output to the workspace and the dock (FR-3).
  2. No match, or too few counts: the item snaps back and the target flashes red for 1 s, pulsing every 300 ms. Nothing is used up (FR-4).
  3. Acceptance: browser smoke test QS-5 passes in Chromium.
  4. Depends on: P0-13, P0-20.

---

## P1.2 — Save and reload

- [x] **P1-02 Save state on change, load on start**
  1. Save inventory and workspace positions as JSON `{ schema: 1, inventory, workspace }` through `platform.js`.
  2. Load on start. An unknown or newer schema starts a fresh game and logs a warning. No migration in the slice.
  3. Acceptance: a reload keeps the workspace and inventory (QS-3, QS-5).
  4. Depends on: P0-14, P1-01.

---

## P1.3 — Starter content

- [x] **P1-03 Starter batch**
  1. Items: Earth, Fire, Water, Air (starters), Dust, Steam, Mud. Recipes: Earth + Air = Dust, Fire + Water = Steam, Earth + Water = Mud. Starting counts 10 each in `src/data/start.json`.
  2. Acceptance: data validator passes, and the QS-2 data tests pass.
  3. Depends on: P0-10, P0-11.
