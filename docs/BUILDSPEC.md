# ForeverCraft — Build Specification

Version: 0.1 (draft) · Owner: project lead · Last updated: 2026-12-22

ForeverCraft is a drag-and-drop crafting game. The **first vertical slice** ships as one target: a static web game with no server.
Features outside the slice (desktop app, AI combinations, progression, save encryption) are specified in `docs/later/BUILDSPEC_FULL.md` and are not built yet.

---

## 1. Goals and non-goals

**Goals (first vertical slice)**

1. Playable in a browser with one command (`npm start`), using a static file server with no dependencies.
2. Drag one item onto another. A matching recipe consumes both and adds the result. No match snaps back.
3. Game state survives a page reload.
4. Rules are data-driven: items and recipes live in JSON, not in code.
5. Core logic is pure and covered by automated tests.

**Non-goals (parked, see `docs/later/`)**

1. Desktop app (Electron), multiplayer, accounts, cloud saves.
2. AI-generated combinations, the registry, rate limits.
3. Save encryption, export and import, save migrations, connection lights, version popup.
4. Game modes, depth, copies, XP, and upgrades.
5. The twist, art, keyboard drawer, localization, mobile.

---

## 2. Technology stack

| Concern        | Choice                                      | Notes                                                        |
| -------------- | ------------------------------------------- | ------------------------------------------------------------ |
| Runtime        | Node.js 22 LTS or newer                     | Pin in `package.json` `engines` (`>=22`).                    |
| Language       | JavaScript (ES2022+), ES modules            | No TypeScript (D-4).                                         |
| Static server  | Node `node:http` (no dependency)            | `scripts/serve.js` serves `src/client` and `src/data` for `npm start`. |
| Client UI      | Plain DOM + HTML5 drag-and-drop             | No framework.                                                |
| Unit tests     | Node built-in test runner (`node --test`)   | No test framework dependency.                                |
| Browser tests  | Playwright (Chromium)                       | Browser smoke tests only in the slice.                       |
| Lint / format  | ESLint (flat config) + Prettier             | Added in P0.1.                                               |
| Hosting (later)| Cloudflare Pages (static client); Workers + D1 (server) | Free tier. Not used in the slice. Decided in ADR 0006. |

Keep runtime dependencies minimal. Every new dependency needs a one-line reason in the PR.

---

## 3. Architecture

```
  src/core/      Pure rules. No DOM, no fs, no network.
  src/client/    DOM rendering, drag-and-drop, calls core, saves via platform.js.
  scripts/       Local static server for `npm start`. No game rules.
```

**Layer rules (enforced by review, and by lint rule in P0.1):**

1. `src/core` MUST NOT import from `src/client`, `scripts`, `document`, `window`, `fs`.
2. `src/client` MUST NOT import Node APIs. Storage goes only through `src/client/platform.js`.
3. The slice has no server. `scripts/` holds no game rules.

**Platform abstraction:** `src/client/platform.js` exposes `save(key, data)` and `load(key)`, backed by `localStorage`. The desktop adapter is parked.

---

## 4. Folder structure

```
ForeverCraft/
├── docs/                    # specs, roadmap, tasklist, decisions
│   └── later/               # parked specs, not built yet
├── src/
│   ├── core/                # pure game logic
│   │   ├── items.js
│   │   ├── recipes.js
│   │   ├── inventory.js
│   │   ├── combine.js
│   │   └── resolver.js      # pairKey, resolveAuthored
│   ├── data/
│   │   ├── items/starter.json     # split by category when content grows (ADR 0001)
│   │   └── recipes/starter.json
│   └── client/
│       ├── index.html
│       ├── main.js
│       ├── platform.js
│       ├── ui/              # rendering and drag-and-drop
│       └── css/
├── scripts/
│   └── serve.js             # node:http static server for npm start
├── test/
│   ├── core/                # unit tests for src/core
│   ├── server/              # static server smoke tests
│   ├── e2e/                 # Playwright browser smoke tests
│   └── fixtures/            # sample save
├── package.json
├── playwright.config.js
├── eslint.config.js
├── .prettierrc
├── .gitignore
└── README.md
```

---

## 5. Data formats

Items and recipes are JSON. Everything is validated at startup and indexed in memory (ADR 0001).

Item record:

```json
{ "id": "rock", "name": "Rock", "emoji": "🪨", "tags": ["material", "stone"], "aliases": ["Boulder"], "origin": "authored", "introduced": "0.0.00" }
```

Recipe record:

```json
{ "id": "r-0002", "inputs": ["guitar", "rock"], "output": "rock_and_roll", "origin": "authored", "reviewed": true }
```

Rules:

1. An item's identity is its immutable `id`. Names, aliases, and emoji are display and search text only, and they never decide a result (ADR 0002).
2. Inputs are stored sorted, so lookup does not depend on order.
3. Every item id referenced by a recipe must exist. The validator fails fast at load.
4. A pair of items has at most one recipe across authored data and the registry.
5. Unknown combinations return `null`. They are not errors.
6. Only combinations that exist are stored. The full set of possible pairs is never stored.
7. A recipe always makes exactly one item id, so `a + b` gives `c`.
8. A recipe's `origin` is `authored` (generated recipes are parked, see `docs/later/`).
9. Starter items are counted like any other item in the slice. The `source` tag is not used yet.

---

## 6. Core engine contract

`src/core` exposes pure functions. They do not mutate their inputs.

| Function                                    | Returns                                    |
| ------------------------------------------- | ------------------------------------------ |
| `loadItems(json)` / `loadRecipes(json)` | Validated, indexed data; throws on invalid |
| `combine(recipeBook, inputIds)`           | `{ output: id } \| null`         |
| `addItem(inventory, id, count)`           | New inventory                              |
| `removeItem(inventory, id, count)`        | New inventory; throws if insufficient      |

---

## 7. Functional requirements (Phase 1 scope)

- **FR-1 Dock.** The dock lists the items the player holds, with counts. It is the only inventory.
- **FR-2 Place from dock.** Dragging an item from the dock onto the workspace places a copy there. The dock count does not change.
- **FR-3 Craft.** Dropping one workspace item onto another combines them when a recipe matches and the dock has enough of each input. Then one of each input is used up from the dock counts, both workspace copies are removed, the output is placed on the workspace, and the output's dock count goes up by one. If both inputs are the same item, the count must be at least 2. Nothing is used up until a craft succeeds.
- **FR-4 Failure.** If no recipe matches, or the dock count of an input is too low, the dragged item snaps back and nothing is used up. The target shows a red border that lasts 1 second and pulses on and off every 300 ms. No other flash is used.
- **FR-5 Persistence.** Dock counts, workspace items and their positions, and the pan position survive a reload.
- **FR-6 Starting dock.** Starting counts are defined in data (`src/data/start.json`): Earth, Fire, Water, and Air at 10 each.
- **FR-7 Workspace.** A large workspace that the player can pan. It holds at most 100 items. A drop that would go over 100 snaps back, as in FR-4.
- **Item metadata:** items may carry optional fields `aliases` (alternative names, used for search and display only) and `introduced` (the build that first created the item). Optional fields do not change the save schema. Readers ignore unknown fields.

---

## 8. Non-functional requirements

1. **Determinism:** the same action list produces the same state.
2. **Security (web):** `index.html` sets a Content-Security-Policy meta tag that blocks inline scripts and remote origins. The local server serves only `src/client`, `src/core` (at `/core`), and `src/data` (at `/data`), and sends the same policy as a header. The deployed `_headers` file repeats it (ADR 0006).
3. **Performance:** drag feedback under 16 ms per frame with the starter content.
4. **Browsers:** the latest two versions of Chrome and Firefox.

---

## 9. Development conventions

1. **Branches:** `main` is always runnable. Work on `feat/…`, `fix/…`, `chore/…` branches. Merge by PR.
2. **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
3. **Tests:** every change to `src/core` ships with a test. Run `npm run test:quick` before a push and `npm run test:full` before a PR.
4. **Lint and format:** `npm run lint` and `npm run format:check` must pass.
5. **Docs:** when a decision changes, update BUILDSPEC first, then code.

### Scripts (slice)

| Script                 | Does                                          |
| ---------------------- | --------------------------------------------- |
| `npm start`            | Start the static server on `PORT` (default 3000) |
| `npm test`             | Same as `npm run test:quick` then `npm run test:core` |
| `npm run test:quick`   | Smoke suite (QS tests), run on every push     |
| `npm run test:core`    | Core unit tests                               |
| `npm run test:e2e`     | Browser end-to-end smoke tests                |
| `npm run lint`         | ESLint                                        |
| `npm run format:check` | Prettier check                                |

---

### Release and versioning

Build label: `MAJOR.MINOR.PATCH` plus a save-format letter, for example `1.2.34a`.

1. **MAJOR:** plain integer, 0 until 1.0. Set by hand for significant changes, such as a reworked AI system. A MAJOR increase triggers a release.
2. **MINOR:** plain integer, incremented when a roadmap deliverable closes.
3. **PATCH:** two-digit, zero-padded (`00` to `99`), incremented on every push to `main`.
4. **Save-format letter:** a label derived from the save schema number (SAVE_FORMAT.md §7). Schema 1 is `a`, through 26 is `z`, 27 is `Aa`, 28 is `Ab`, and so on. It never resets. It changes only when saves need a migration, and it is independent of MAJOR, MINOR, and PATCH. Two builds with the same letter read and write the same save format.
5. **Ranges:** MAJOR 0 to 99, MINOR 0 to 9, PATCH 00 to 99. Examples: `0.0.00`, `0.0.05`, `0.1.00`, `1.2.34a`.
6. **Overflow (provisional, to confirm):** PATCH 99 rolls to the next MINOR with PATCH 00. MINOR 9 rolls to the next MAJOR with MINOR 0.

---

## 10. Definition of done (per task)

1. Code follows the layer rules in §3.
2. Tests added or updated, and passing locally.
3. Lint and format pass.
4. Works in the browser target.
5. Docs updated if behavior or structure changed.
6. Acceptance criteria in TASKLIST.md are met.

---

## 11. Open decisions

| ID   | Question                                                                                                | Default if not decided                                                                                                                                                                                                                                                                                                                                                                                         | Needed by |
| ---- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| D-1  | What is the "twist"? (mechanic that sets ForeverCraft apart)                                            | Placeholder; Phase 0 uses plain crafting                                                                                                                                                                                                                                                                                                                                                                       | Phase 3   |
| D-2  | Save strategy on desktop: user data folder JSON, or SQLite?                                             | JSON files (as long as it still doesnt drastically reduce performance at 100k items/combinations)                                                                                                                                                                                                                                                                                                              | Phase 2   |
| D-3  | Art style and asset pipeline (sprites, icons, sound)                                                    | Placeholder shapes and emoji.                                                                                                                                                                                                                                                                                                                                                                                  | Phase 3   |
| D-4  | Adopt TypeScript before the content grows?                                                              | JavaScript, with JSDoc types                                                                                                                                                                                                                                                                                                                                                                                   | Phase 3   |
| D-5  | Multiplayer model: host-authoritative server or peer-to-peer?                                           | Deferred                                                                                                                                                                                                                                                                                                                                                                                                       | Phase 6   |
| D-6  | Target keyboard-only play in MVP, or later?                                                             | Keyboard search + mouse drag on workspace.<br />Mouse only play available as well.<br />Essentially hidden drawer, showing short row of recently used items, keyboard always starts searching. Automatically opens drawer and filters as you type. Sorting options available in the drawer/tray. Items have a section for alias/tags that will also be used here to help search. Keyboard only play deferred. | Phase 3   |
| D-7  | Project license                                                                                         | Not set; decide before first public release                                                                                                                                                                                                                                                                                                                                                                    | Phase 6   |
| D-8  | Which AI model and provider judges new combinations?                                                    | `NullJudge` (rejects everything) until chosen; check current provider docs at implementation time                                                                                                                                                                                                                                                                                                            | Phase 4 |
| D-9  | Registry storage for generated items: SQLite or JSON file?                                              | SQLite (atomic unique inserts need a database)                                                                                                                                                                                                                                                                                                                                                                 | Phase 4 |
| D-10 | Desktop and offline: does generation run via an embedded host, a hosted service, or not at all offline? | Authored and cached results only when offline; hosted service when online                                                                                                                                                                                                                                                                                                                                      | Phase 4 |
| D-11 | Is land counted (depth 0, start count 10) or an unlimited source? Earlier it was a source, but the depth-0 list now includes it. | Decided: counted when made from base resources (depth 1). Unlimited only if tagged `source`. | Phase 3 |
| D-12 | Starting count beyond depth 1: formula and floor. | Decided: `max(1, 11 − depth)`, so depth 1 is 10, depth 9 is 2, and depth 10 onward is 1 (the threshold) | Phase 3 |
| D-13 | Is XP shared across the two modes, or kept per mode?                | Decided: per mode                     | Phase 5 |
| D-14 | Should XP per action grow over time, as well as upgrade cost?       | Decided: no. XP depends on depth only. | Phase 5 |

---

*Parked: generative combinations (§12), game modes, depth, and XP (§13). See `docs/later/BUILDSPEC_FULL.md`.*
