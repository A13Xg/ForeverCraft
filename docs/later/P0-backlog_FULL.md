# ForeverCraft — Backlog task drafts

Drafted tasks for deliverables that are not active yet. A block moves into docs/TASKLIST.md when its roadmap item becomes the active job. Task IDs stay the same when they move.

## Group B — Web host

- [ ] **P0-06 Express host**
  1. `server/index.js` serves `src/client` and `src/data` as static files. Port from `PORT`, default 3000.
  2. Acceptance: `npm start` then `GET /` returns the client HTML with status 200.
  3. Depends on: P0-02.

- [ ] **P0-07 Security headers**
  1. Add a Content-Security-Policy that blocks inline scripts and disallows remote origins. Also `X-Content-Type-Options: nosniff`.
  2. Acceptance: a test in `test/server/` asserts the headers; the page loads with no CSP console errors.
  3. Depends on: P0-06.

- [ ] **P0-08 Host smoke tests**
  1. `test/server/host.test.js` starts the server on an ephemeral port and checks `/`, `/data/items/starter.json`, and a 404 path.
  2. Acceptance: `npm test` runs and passes.
  3. Depends on: P0-06, P0-07.

---

## Group C — Core engine (first slice)

- [ ] **P0-09 Seeded RNG**
  1. `src/core/rng.js`: `createRng(seed)` returns a deterministic PRNG (for example mulberry32).
  2. Acceptance: same seed gives the same first 100 values; different seeds differ. Tests in `test/core/rng.test.js`.

- [ ] **P0-10 Items and data loading with validation**
  1. `src/core/items.js` and `src/data/items/starter.json` (at least 3 items). `loadItems` throws on duplicate ids, missing fields, or unknown tags.
  2. Acceptance: tests cover valid and invalid input.

- [ ] **P0-11 Recipes and combine**
  1. `src/core/recipes.js` and `src/data/recipes/starter.json` (at least 2 recipes).
  2. `loadRecipes` validates that every referenced item exists (fails fast).
  3. `combine(recipeBook, inputIds)` sorts inputs, looks up the recipe, returns `{ output }` or `null`. Does not mutate inputs.
  4. Acceptance: tests cover order independence, no-match returns null, and invalid recipe reference throws.
  5. Depends on: P0-10.

- [ ] **P0-12 Inventory functions**
  1. `src/core/inventory.js`: `addItem` and `removeItem`, both pure. `removeItem` throws if insufficient.
  2. Acceptance: tests check immutability (input object unchanged) and the throw case.

---

## Group D — Client skeleton

- [ ] **P0-13 Client shell page**
  1. `src/client/index.html`, `main.js`, `css/`. Renders the starting inventory from data (names and counts only).
  2. Uses only `src/core` and `platform.js`. No Node or Electron imports.
  3. Acceptance: `npm start` shows the inventory in a browser.
  4. Depends on: P0-06, P0-12.

- [ ] **P0-14 Platform adapter (web)**
  1. `src/client/platform.js` with `save`, `load`, `isDesktop` backed by `localStorage`.
  2. Acceptance: a value saved then loaded after reload is identical.
  3. Depends on: P0-13.

---

## Group E — Desktop shell

- [ ] **P0-15 Electron main process**
  1. `desktop/main.js` opens a window that loads `src/client/index.html` (via file path, or via the embedded host, decided in the PR and noted in BUILDSPEC §3).
  2. Settings: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
  3. Acceptance: `npm run desktop` opens the same page as `npm start`.
  4. Depends on: P0-13.

- [ ] **P0-16 Preload bridge**
  1. `desktop/preload.js` uses `contextBridge` to expose only `isDesktop()`. No `ipcRenderer` exposure.
  2. `platform.js` detects the bridge and reports `isDesktop() === true` in Electron.
  3. Acceptance: in the Electron devtools console, `window.ipcRenderer` is undefined and `isDesktop()` is true.
  4. Depends on: P0-15, P0-14.

---

## Group F — Verification and docs

- [ ] **P0-17 Parity check**
  1. Manually verify the page is identical in browser and Electron. Record results in the PR description.
  2. Acceptance: checklist in the PR is complete with no open differences.
  3. Depends on: P0-13, P0-15.

- [ ] **P0-18 README update**
  1. Replace the one-line README with: what the game is, prerequisites, the three run commands, link to `docs/`.
  2. Acceptance: a new developer can run both targets from the README alone.

- [ ] **P0-19 Phase 0 close-out**
  1. Mark ROADMAP Phase 0 as done. Move leftover items to Phase 1 in ROADMAP. Set Phase 1 as current here.
  2. Acceptance: ROADMAP and TASKLIST agree on the current phase.

---

## Group G — Extension seams for generative combinations

Spec: BUILDSPEC §12. These tasks add no AI. They make the AI step a drop-in later.

- [ ] **P0-20 Pure resolver seam in core**
  1. `src/core/resolver.js`: `pairKey(ids)` (sorted, joined with `+`, order-independent) and `resolveAuthored(recipeBook, ids)` returning `{ status: 'found', output }` or `{ status: 'unknown' }`.
  2. No I/O. Unknown pairs return a status, they do not throw.
  3. Acceptance: tests show `pairKey(['b','a'])` equals `pairKey(['a','b'])`, and unknown pairs return `{ status: 'unknown' }`.
  4. Depends on: P0-11.

- [ ] **P0-21 Server resolution pipeline with NullJudge**
  1. `server/resolution/`: ordered list of steps. Registers the authored step and a `NullJudge` that always rejects.
  2. `POST /api/combine` with body `{ ids: [string, string] }` returns `200 { result }` on a hit, `200 { result: null }` on no result, and `400` on invalid input.
  3. Acceptance: tests cover a hit, a no-result case, and invalid input. The client still calls core directly in Phase 0.
  4. Depends on: P0-06, P0-20.

---

## Suggested order

1. P0-01 → P0-02 → P0-03 → P0-04
2. P0-09, P0-10 (parallel with 1)
3. P0-06 → P0-07 → P0-08
4. P0-11 → P0-12 → P0-20 → P0-21
5. P0-13 → P0-14
6. P0-15 → P0-16
7. P0-05 (CI) once tests and lint exist
8. P0-17 → P0-18 → P0-19

---

## Open questions blocking Phase 0

None. Phase 0 uses defaults from BUILDSPEC §11. The twist (D-1) is not needed until Phase 3.

## Up next (Phase 1 preview, not started)

1. Drag-and-drop combine in the UI (FR-2, FR-3).
2. Expand data to 10 items and 10 recipes.
3. Save and reload inventory (FR-5).
