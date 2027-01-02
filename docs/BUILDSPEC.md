# ForeverCraft — Build Specification

Version: 0.1 (draft) · Owner: project lead · Last updated: 2027-01-01

ForeverCraft is a drag-and-drop crafting game. The **first vertical slice** ships as one target: a static web game with no server.
Features outside the slice (desktop app, progression, save encryption) are specified in `docs/later/BUILDSPEC_FULL.md` and are not built yet. The exceptions are AI combinations and the connection lights, which have a first version (ADR 0011 to 0013).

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
2. The registry, and AI-generated combinations in a hosted game.
3. Save encryption, export and import, save migrations, version check.
4. XP and upgrades.
5. Art, the full keyboard drawer, localization, mobile.

---

## 2. Technology stack

| Concern        | Choice                                      | Notes                                                        |
| -------------- | ------------------------------------------- | ------------------------------------------------------------ |
| Runtime        | Node.js 22 LTS or newer                     | Pin in `package.json` `engines` (`>=22`).                    |
| Language       | JavaScript (ES2022+), ES modules            | No TypeScript (D-4).                                         |
| Static server  | Node `node:http` (no dependency)            | `scripts/serve.js` serves `src/client`, `src/core`, and `src/data`. |
| Client UI      | Plain DOM + Pointer Events for dragging     | No framework.                                                |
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
  scripts/       Local server, review endpoint, and content tools. No game rules.
```

**Layer rules (enforced by review, and by lint rule in P0.1):**

1. `src/core` MUST NOT import from `src/client`, `scripts`, `document`, `window`, `fs`.
2. `src/client` MUST NOT import Node APIs. Storage goes only through `src/client/platform.js`.
3. The deployed game has no server. `scripts/` is for local use, and holds no game rules.

**Platform abstraction:** `src/client/platform.js` exposes `save(key, data)`, `load(key)`, and `setAside(key)`, backed by `localStorage`. The desktop adapter is parked.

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
│   │   ├── modes.js         # depth and the Normal and Hardcore rules
│   │   ├── content.js       # loading, batches, and review decisions
│   │   ├── judge.js         # what the AI judge sees, and what its answer does
│   │   ├── review.js        # the review helper: its list, and the checks on the answers
│   │   ├── build.js         # making a recipe by hand, and what has to be created for it
│   │   ├── names.js         # names that are nearly the same, and the search by name
│   │   ├── duplicates.js    # elements that may be the same thing
│   │   ├── listing.js       # short text views of the content
│   │   ├── sweep.js         # finds pairs that deserve a recipe
│   │   └── resolver.js      # pairKey, resolveAuthored
│   ├── data/
│   │   ├── items/starter.json     # split by category when content grows (ADR 0001)
│   │   ├── recipes/starter.json
│   │   ├── start.json       # the starting items
│   │   ├── emoji.json       # the icons to pick from, with their names
│   │   └── review/          # clashes, no-result, suggestions, auto-denied, and the log of ideas (ADR 0010, 0014, 0015)
│   └── client/
│       ├── index.html
│       ├── main.js
│       ├── platform.js
│       ├── state.js          # game state, save parsing
│       ├── judge.js         # asks the server about new pairs
│       ├── connection.js    # watches the network, the server, and the AI
│       ├── ui/              # the board, dock, and windows, the admin menu (admin, builder, connect, approved, helper, answers), and effects and sounds
│       └── css/
├── scripts/
│   ├── serve.js             # node:http static server for npm start and npm run admin
│   ├── admin.js             # saves review decisions
│   ├── items.js             # npm run items
│   ├── duplicates.js        # npm run duplicates
│   ├── gaps.js, add.js      # npm run gaps and npm run add
│   ├── judge.js, judge/     # npm run judge, the rules, the AI providers, and POST /judge
│   ├── request.js           # reads the JSON body of a request
│   └── content-files.js     # reads and writes the content files
├── test/
│   ├── core/                # unit tests for src/core
│   ├── client/              # save parsing tests
│   ├── server/              # static server smoke tests
│   ├── e2e/                 # Playwright browser smoke tests, run through a proxy stand-in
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
{ "id": "r-0002", "inputs": ["guitar", "rock"], "output": "rock-and-roll", "origin": "authored", "reviewed": true }
```

Rules:

1. An item's identity is its immutable `id`. Names, aliases, and emoji are display and search text only, and they never decide a result (ADR 0002).
2. Inputs are stored sorted, so lookup does not depend on order.
3. Every item id referenced by a recipe must exist. The validator fails fast at load.
4. A pair of items has at most one recipe across authored data and the registry. Loading fails otherwise. Another idea for a taken pair waits in `review/clashes.json` until one is picked (ADR 0010).
5. Unknown combinations return `null`. They are not errors.
6. Only combinations that exist are stored. The full set of possible pairs is never stored.
7. A recipe always makes exactly one item id, so `a + b` gives `c`.
8. A recipe's `origin` is `authored`, or `generated` when the AI judge made it (ADR 0011).
9. Items tagged `source` are the base elements, at depth 0. Any other item's depth is one more than the deeper input of its first recipe that does not lead back to it (ADR 0004, ADR 0009). Loading fails if an item cannot be made from sources.

---

## 6. Core engine contract

`src/core` exposes pure functions. They do not mutate their inputs.

| Function                                    | Returns                                    |
| ------------------------------------------- | ------------------------------------------ |
| `loadItems(json)` / `loadRecipes(json)` | Validated, indexed data; throws on invalid |
| `combine(recipeBook, inputIds)`           | `{ output: id } \| null`         |
| `craft(recipeBook, dock, inputIds, rules)` | `{ ok: true, output, isNew, dock }` or `{ ok: false, reason }` |
| `loadContent(itemJson, recipeJson)`       | `{ items, book }`, validated |
| `applyReview(content, { approve, deny, picks, suggest, auto, restore })` | New content, and what was removed |
| `addBatch(content, batch)`                | New content and a report; throws, adding nothing, on an invalid batch |
| `listSuggestions(content)`                | Custom words waiting for an answer |
| `groupClashes(content)`                   | Each clash with its current recipe and the other ideas |
| `findGaps(content, { focus, limit })`     | Free pairs worth a recipe, best first |
| `computeDepths(items, recipeBook)`        | Map of item id to depth; throws if an item is unreachable |
| `rulesFor(mode, depths)`                  | `{ isUnlimited(id), yieldOf(id) }` |
| `countFree(dock, board, id, rules)`       | Copies still free to place; `Infinity` when unlimited |
| `addItem(inventory, id, count)`           | New inventory                              |
| `removeItem(inventory, id, count)`        | New inventory; throws if insufficient      |

---

## 7. Functional requirements (Phase 1 scope)

- **FR-1 Dock.** The dock lists every item the player has found. A count shows only on items that are limited. It is the only inventory.
- **FR-2 Place from dock.** Dragging an item from the dock onto the workspace places a copy there. In Hardcore, each copy on the workspace holds one of a limited item's count, the dock shows what is left, and an item with none left cannot be placed (ADR 0008). Holding Ctrl (or Cmd) while dragging a workspace item leaves it in place and drags another copy, under the same rule. Double-clicking one places a copy in the nearest free spot.
- **FR-3 Craft.** Dropping one item onto a workspace item combines them when a recipe matches and the dock has enough of each limited input. Then one of each limited input is used up, both workspace copies are removed, and the output is placed on the workspace and added to the dock. If both inputs are the same limited item, the count must be at least 2. Nothing is used up until a craft succeeds.
- **FR-4 Failure.** If no recipe matches, or the dock count of an input is too low, the dragged item snaps back and nothing is used up. The label says which: "Can't combine", or "Not enough" with the item name. The target shows a red border that lasts 1 second and pulses on and off every 300 ms. No other flash is used.
- **FR-5 Persistence.** Dock counts, workspace items and their positions, and the pan position survive a reload.
- **FR-6 Starting dock.** Starting items are defined in data (`src/data/start.json`): Earth, Fire, Water, and Air. They are unlimited in both modes.
- **FR-7 Workspace.** A large workspace that the player can pan. It holds at most 100 items. A drop that would go over 100 snaps back, as in FR-4.
- **FR-8 Place by click.** Clicking a dock item, or pressing Enter in the search box, places a copy in the free spot nearest the centre of the view.
- **FR-9 Put away.** Dropping a workspace item on the dock, right-clicking it, or pressing Delete on it, removes that copy. "Clear" removes them all. Copies put away are free to place again.
- **FR-10 Search and sort.** The dock filters by name, alias, and tag, and sorts by discovery order, name, or count. Name matches come first. The dock is a drawer: by default it shows three rows of 96 px tiles at 100% and scrolls down only, and open it is taller. Dragging its top edge changes the height, and + and - change the tile size; both are remembered in `fc.ui`. Typing anywhere, or clicking the search box, opens it. Escape closes it and clears the search. This covers D-6 except the row of recently used items.
- **FR-11 Discoveries.** A dialog lists every item. Found items show the recipes whose inputs are also found. The rest show as "Not found yet".
- **FR-12 New game.** The player picks a mode and confirms. Counts, discoveries, and the workspace are reset. The mode is fixed for that game.
- **FR-13 End state.** A banner appears when every item is found. A game cannot run dry, because the base elements are unlimited.
- **FR-14 Modes** (ADR 0007). **Normal:** every item is unlimited, with no counts. **Hardcore:** depth 0 is unlimited. Everything else is counted, and each craft yields `max(1, 11 − depth)` copies: 10 at depth 1, 9 at depth 2, and 1 from depth 10.
- **FR-15 Review** (ADR 0009). With `npm run admin`, and after five quick clicks on the logo in the info window and the access code, a menu lists every recipe that has not been reviewed, grouped by item, to approve, deny, or undo. The auto-workflow shows one element at a time, with a ticked box for each recipe. Unticked and denied recipes are removed from the data, with the items that nothing else can make. No record of them is kept. Clashes come first: each shows a pair with its possible results, and only the one that is picked stays. A custom word sets a pair aside for the next sweep, without approving or denying it. The icon of an element opens a list to pick another one. What is approved has its own list with a search, and each change there first says what it does to players (ADR 0018). Admin mode has a striped frame and a button to leave it. A recipe can be made or replaced by name: the AI describes and connects what does not exist yet, and the whole plan is shown before it is saved. A missing ingredient can also get a connection recipe from two existing elements first (ADR 0019).
- **FR-16 Sweep** (ADR 0010). `npm run gaps` suggests free pairs from similar items, and `npm run add` puts a batch of ideas in the review queue. `npm run duplicates` reports elements that may be the same thing, and what would have to be remapped, without changing anything (ADR 0020).
- **FR-17 Element pop-up.** The (i) on a workspace tile, a middle-click anywhere on a tile, or a card in Discoveries, opens an animated pop-up with the element, its description, and two folded lists: the recipes found for it with the number still undiscovered, and what it makes. A recipe counts as found when both inputs are.
- **FR-18 Review helper** (ADR 0015). The admin menu asks a model about waiting recipes, or exports them as JSON for any AI chat, and takes the answers after a check. Its decisions are marked as automatic, and a person can overrule them. Recipes that it marked unsure can go through the same questions again, with a stronger model. Its decisions can be changed before they are saved, and acknowledged afterwards.
- **FR-19 Progress.** While the AI works on new pairs, a small panel at the top shows a bar for each, which moves with the stages of the request. It expands to show the stage, the model, and the time.
- **FR-20 Answers.** The admin menu lists what the AI answered for each pair, newest first, with its reason, the model, and every idea with its fit. It can be filtered and searched.
- **FR-21 Effects and sound** (ADR 0016). Each action has its own motion, particles, and sound. They never delay the game or change it. Under reduced motion there are no particles and nothing moves. Sound can be turned off, and the choice is remembered in `fc.sound`.
- **FR-22 New elements.** A newly found element has a border in the dock and on the workspace, dashed when the AI thought it up. It stays, also after a reload, until the element is used in a craft or looked at in the dock. Then it shimmers and fades over 3 seconds.
- **Item metadata:** items may carry optional fields `aliases` (alternative names, used for search and display only) and `introduced` (the build that first created the item). Optional fields do not change the save schema. Readers ignore unknown fields.

---

## 8. Non-functional requirements

1. **Determinism:** the same action list produces the same state.
2. **Security (web):** `index.html` sets a Content-Security-Policy meta tag that blocks inline scripts and remote origins. The local server serves only `src/client`, `src/core` (at `/core`), and `src/data` (at `/data`), and sends the same policy as a header. Only `npm run admin` accepts a write (`POST /admin/review` and `/admin/undo`), and it listens on this computer only. The deployed `_headers` file repeats it (ADR 0006).
3. **Performance:** drag feedback under 16 ms per frame with the starter content.
4. **Browsers:** the latest two versions of Chrome and Firefox.

---

## 9. Development conventions

1. **Branches:** `main` is always runnable. Work on `feat/…`, `fix/…`, `chore/…` branches. Merge by PR, unless the owner asks for a direct push.
2. **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
3. **Tests:** every change to `src/core` ships with a test. Run `npm run test:quick` before a push.
4. **Lint and format:** `npm run lint` and `npm run format:check` must pass.
5. **Docs:** when a decision changes, update BUILDSPEC first, then code.

### Scripts (slice)

| Script                 | Does                                          |
| ---------------------- | --------------------------------------------- |
| `npm start`            | Start the static server on `PORT` (default 3000) |
| `npm run admin`        | The same server with the review menu, which writes to the files in `src/data` |
| `npm run items`        | List items and recipes in a short form        |
| `npm run gaps`         | List pairs that probably deserve a recipe     |
| `npm run duplicates`   | Report elements that may be the same thing    |
| `npm run add -- FILE`  | Add a batch of ideas to the review queue      |
| `npm run judge -- A B` | Ask the AI judge what a pair makes            |
| `npm test`             | Same as `npm run test:quick`                  |
| `npm run test:quick`   | Smoke suite (QS tests), run on every push     |
| `npm run test:core`    | Core unit tests                               |
| `npm run test:client`  | Save parsing tests                            |
| `npm run test:server`  | Static server tests                           |
| `npm run test:e2e`     | Browser end-to-end smoke tests                |
| `npm run lint`         | ESLint                                        |
| `npm run format`       | Format every file with Prettier               |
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
| D-2  | Save strategy on desktop: user data folder JSON, or SQLite?                                             | JSON files (as long as it still doesnt drastically reduce performance at 100k items/combinations)                                                                                                                                                                                                                                                                                                              | Phase 2   |
| D-3  | Art style and asset pipeline (sprites, icons, sound)                                                    | Placeholder shapes and emoji.                                                                                                                                                                                                                                                                                                                                                                                  | Phase 3   |
| D-4  | Adopt TypeScript before the content grows?                                                              | JavaScript, with JSDoc types                                                                                                                                                                                                                                                                                                                                                                                   | Phase 3   |
| D-5  | Multiplayer model: host-authoritative server or peer-to-peer?                                           | Deferred                                                                                                                                                                                                                                                                                                                                                                                                       | Phase 6   |
| D-6  | Target keyboard-only play in MVP, or later?                                                             | Keyboard search + mouse drag on workspace.<br />Mouse only play available as well.<br />Essentially hidden drawer, showing short row of recently used items, keyboard always starts searching. Automatically opens drawer and filters as you type. Sorting options available in the drawer/tray. Items have a section for alias/tags that will also be used here to help search. Keyboard only play deferred. | Phase 3   |
| D-7  | Project license                                                                                         | LICENSE is all rights reserved for now; confirm before first public release                                                                                                                                                                                                                                                                                                                                                                    | Phase 6   |
| D-8  | Which AI model and provider judges new combinations?                                                    | Settled by ADR 0013: a list across four providers, from mid-range paid models to free ones                                                                                                                                                                                                                                                                                                            | Phase 4 |
| D-9  | Registry storage for generated items: SQLite or JSON file?                                              | SQLite (atomic unique inserts need a database)                                                                                                                                                                                                                                                                                                                                                                 | Phase 4 |
| D-10 | Desktop and offline: does generation run via an embedded host, a hosted service, or not at all offline? | Authored and cached results only when offline; hosted service when online                                                                                                                                                                                                                                                                                                                                      | Phase 4 |
| D-11 | Is land counted (depth 0, start count 10) or an unlimited source? Earlier it was a source, but the depth-0 list now includes it. | Decided: counted when made from base resources (depth 1). Unlimited only if tagged `source`. | Phase 3 |
| D-12 | Starting count beyond depth 1: formula and floor. | Decided: `max(1, 11 − depth)`, so depth 1 is 10, depth 9 is 2, and depth 10 onward is 1 (the threshold) | Phase 3 |
| D-13 | Is XP shared across the two modes, or kept per mode?                | Decided: per mode                     | Phase 5 |
| D-14 | Should XP per action grow over time, as well as upgrade cost?       | Decided: no. XP depends on depth only. | Phase 5 |
| D-15 | Are the base elements finite or unlimited? | Decided 2026-12-28: everything is unlimited in Normal; depth 0 is unlimited in Hardcore and limits start at 10 at depth 1 (ADR 0007). | Done |

---

*Parked: generative combinations (§12), XP and upgrades (§13). See `docs/later/BUILDSPEC_FULL.md`.*
