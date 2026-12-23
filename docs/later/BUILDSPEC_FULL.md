# ForeverCraft — Build Specification

Version: 0.1 (draft) · Owner: project lead · Last updated: 2026-12-22

ForeverCraft is a drag-and-drop crafting game with a twist (see Open Decisions, D-1).
It ships as **two targets built from one codebase**:

1. **Web host** — a Node.js server that serves the game to any modern browser.
2. **Standalone game** — an Electron desktop app that runs the same client offline.

---

## 1. Goals and non-goals

**Goals**

1. One game-rules codebase shared by every target.
2. Playable in a browser with a single command (`npm start`).
3. Playable as a desktop app with a single command (`npm run desktop`).
4. Rules are data-driven: recipes and items live in JSON, not in code.
5. Core logic is deterministic and covered by automated tests.

**Non-goals (for now)**

1. Multiplayer, accounts, and cloud saves (planned later, see ROADMAP).
2. Mobile builds.
3. A heavy UI framework or game engine. Revisit only if the UI becomes hard to manage.

---

## 2. Technology stack

| Concern       | Choice                                      | Notes                                               |
| ------------- | ------------------------------------------- | --------------------------------------------------- |
| Runtime       | Node.js 22 LTS or newer                     | Pin in `package.json` `engines` (`>=22`).       |
| Language      | JavaScript (ES2022+), ES modules            | No TypeScript in Phase 0. Revisit at Phase 3 (D-4). |
| Web host      | Express 5                                   | Serves `src/client` and later the API.            |
| Desktop shell | Electron (pinned major version)             | Loads the same client files as the web host.        |
| Client UI     | Plain DOM + HTML5 drag-and-drop             | No framework in Phase 0–1.                         |
| Tests         | Node built-in test runner (`node --test`) | No test framework dependency in Phase 0.            |
| Lint / format | ESLint (flat config) + Prettier             | Added in Phase 0.                                   |
| Packaging     | electron-builder                            | Phase 6 only.                                       |

Keep runtime dependencies minimal. Every new dependency needs a one-line reason in the PR.

---

## 3. Architecture

```
            ┌──────────────────────────────┐
            │         src/core/            │  Pure rules. No DOM, no fs, no Electron.
            │  items, recipes, inventory,  │  Deterministic. Fully unit-tested.
            │  combine(), seeded RNG       │
            └──────────────▲───────────────┘
                           │ imports
            ┌──────────────┴───────────────┐
            │        src/client/           │  DOM rendering, drag-and-drop input,
            │  index.html, main.js, css/   │  calls core, shows state.
            └───────▲──────────────▲───────┘
                    │ served by    │ loaded by
     ┌──────────────┴───┐    ┌─────┴────────────────┐
     │   server/        │    │   desktop/           │
     │  Express host    │    │  Electron main +     │
     │  (web target)    │    │  preload (desktop)   │
     └──────────────────┘    └──────────────────────┘
```

**Layer rules (enforced by review, and by lint rule in Phase 0):**

1. `src/core` MUST NOT import from `src/client`, `server`, `desktop`, `document`, `window`, `fs`, or `electron`.
2. `src/client` MUST NOT import Node or Electron APIs. It talks to the outside only through `src/client/platform.js`.
3. `server/` and `desktop/` contain no game rules.
4. Only `server/resolution/` may call external AI services. API keys never reach `src/client` or the Electron renderer.

**Platform abstraction:** `src/client/platform.js` exposes `save(key, data)`, `load(key)`, and `isDesktop()`.

1. Web implementation: `localStorage`.
2. Save file format (obfuscated and moderately encrypted, self-contained, versioned): see `docs/SAVE_FORMAT.md`.
3. Desktop implementation: IPC to the main process, which writes to the user data folder.

---

## 4. Folder structure

```
ForeverCraft/
├── data/                    # runtime registry (generated items); not committed
├── docs/                    # BUILDSPEC, ROADMAP, TASKLIST, decisions, specs
├── src/
│   ├── core/                # pure game logic
│   │   ├── items.js
│   │   ├── recipes.js
│   │   ├── inventory.js
│   │   ├── combine.js
│   │   ├── resolver.js      # pure resolution seam (pair keys, authored lookup)
│   │   └── rng.js
│   ├── data/
│   │   ├── items/           # item files, one per category (ADR 0001)
│   │   └── recipes/         # recipe files, one per category
│   └── client/
│       ├── index.html
│       ├── main.js
│       ├── platform.js
│       ├── ui/              # rendering and drag-and-drop
│       └── css/
├── server/
│   ├── index.js             # Express host
│   └── resolution/          # ordered resolve steps; AI judge and registry live here later
├── desktop/
│   ├── main.js              # Electron main process
│   └── preload.js           # contextBridge, minimal API
├── test/
│   ├── core/                # unit tests for src/core
│   └── server/              # smoke tests for the host
├── package.json
├── eslint.config.js
├── .prettierrc
├── .gitignore
└── README.md
```

---

## 5. Data formats

Items, recipes, and the registry are JSON. Items are grouped into category files, and recipes are a flat list. Everything is validated at startup and indexed in memory (ADR 0001).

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
7. A recipe always makes exactly one item type. Its output is a single item id, so `a + b` gives `c`. The number of copies a craft yields comes from the item's depth and upgrades (§13.2), not from the recipe.
8. A recipe's `origin` is `authored` or `generated`. Generated recipes carry the judge metadata in §12.3.
9. Items tagged `source` are unlimited base resources. Depth and counts are defined in §13.

---

## 6. Core engine contract

`src/core` exposes pure functions. They do not mutate their inputs.

| Function                                    | Returns                                    |
| ------------------------------------------- | ------------------------------------------ |
| `createRng(seed)`                         | `{ next(): number }` deterministic PRNG  |
| `loadItems(json)` / `loadRecipes(json)` | Validated, indexed data; throws on invalid |
| `combine(recipeBook, inputIds)`           | `{ output: id } \| null`         |
| `addItem(inventory, id, count)`           | New inventory                              |
| `removeItem(inventory, id, count)`        | New inventory; throws if insufficient      |

---

## 7. Functional requirements (Phase 1 scope)

- **FR-1** In Realism mode, the inventory shows owned items with counts. In standard mode, the drawer shows discovered items with no counts (§13.4).
- **FR-2** The player drags one item onto another. If a recipe matches, the inputs are consumed and the output is added.
- **FR-3** If no recipe matches, the drop is rejected visibly (item snaps back) and no items are consumed.
- **FR-4** Starting inventory is defined in data, not code.
- **FR-5** The game state survives a page reload (via `platform.save/load`).
- **FR-6** The same build runs in the browser and in the Electron window with identical behavior.
- **FR-7** Connection status: three small lights shown as `Status: L1 L2 L3`. Each light has a glyph and an accessible label, so colour is never the only signal.
  1. **L1 Client network:** green when a connectivity check succeeds, red when it fails. The default check is a no-cors request to a public connectivity endpoint, set in config. Browsers cannot send ICMP pings.
  2. **L2 Server and database:** green when the health round trip is under 200 ms, orange when it is 200 ms or more, red when the server is unreachable or `/api/ready` fails.
  3. **L3 AI judge:** green when the primary model answers, yellow when the fallback model serves requests, red when the judge is down (see §12.9).
  4. **Glyphs:** green ●, yellow ◐, orange ▲, red ✕.
  5. **Polling:** every 15 seconds when online and every 5 seconds when offline, with a 2-second timeout.
  6. **Endpoints:** `/api/health` returns `{ status, version, time }` and touches no database or AI service. `/api/ready` reports registry and AI state.
  7. When L1 or L2 is red, only authored and cached results are available (see D-10).
- **FR-8** Version check and info popup.
  1. **Info icon:** a small (i) icon sits next to the status lights, shown as `Status: L1 L2 L3 (i)`. It is keyboard-focusable and labelled "Connection info".
  2. **Popup:** opens on click, Enter, or Space, and closes on Escape. It shows the client version, the server version, the latest desktop version (when known), the state and latency of L1, L2, and L3, the time of the last check, and a "Check now" button.
  3. **Version check:** the client compares its build version with the server's version from `/api/health`. On desktop it also compares its version with the latest release from `GET /api/version`. Versions are compared numerically by MAJOR, then MINOR, then PATCH, so `0.1.00` is lower than `0.1.01`, and `0.10.00` is higher than `0.9.99`.
  4. **Out of date** means the client version is lower than the latest known version. On desktop, an update alert appears and the **Download** button opens the download page in the system browser. The alert stays until the installed version matches the latest. On web, the page refreshes into the latest build, so there is no update alert. Only save migrations are shown (see FR-9).
  5. **Desktop update icon:** the (i) becomes a download icon with a small blue dot at the top right, and the whole icon pulses until the player opens the popup. The dot stays until the app is updated. With reduced motion enabled, the icon does not pulse, but the dot stays. The accessible label reads "Update available: version X. Open for details." Save conflicts do not use this icon (see FR-9).
  6. **Check schedule:** once at startup, every 6 hours, and on window focus when the last check was more than an hour ago. The result is cached. When offline, the status reads "cannot check" and the icon stays (i).
  7. **Build version:** generated at build time from `package.json` into a git-ignored `build-info.js`. The server reports the same value from `/api/health`.
  8. **Download safety:** the download action opens only URLs from the allow-list returned by `/api/version`. On desktop, it opens them through the main process, never from renderer code.
- **FR-9** Save migration and conflicts. A save's `schema` is checked on every load and every import. A save that does not match the build's schema must be migrated or refused before play. Play is blocked until the player resolves it. Migration rules are in SAVE_FORMAT.md §7.
  1. **Web, older save** (found in browser data, or imported): an alert explains that the save is from an older format. It offers **Download backup** (the original save as a `backup_<saveName>_<exportTime>.fcbackup` file), then **Migrate**. Migrate converts the save and goes straight back into the game.
  2. **Web, newer save** (for example, an import from a newer build): an alert says the save needs a newer game version. It offers **Reload** and **Download backup**. Nothing is changed.
  3. **Desktop, older save on launch:** the app asks the player to back up, writes the backup to the user data folder when they confirm, then migrates and returns to the game.
  4. **Desktop, newer save** (for example, after an older installer was run): the app refuses to load it and shows the update alert from FR-8. The alert stays until the player updates. On the next launch of the new build, the migration runs as in item 3.
  5. Save conflicts appear as a modal or in the popup. They have no icon of their own, because they must be resolved before any further play.
- **Item metadata:** items may carry optional fields `aliases` (alternative names, used for search and display only) and `introduced` (the build that first created the item). Optional fields do not change the save schema. Readers ignore unknown fields.

---

## 8. Non-functional requirements

1. **Determinism:** the same seed and the same action list produce the same state.
2. **Security (Electron):** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The preload exposes only named functions. Never expose `ipcRenderer` directly.
3. **Security (web):** the host sets a Content-Security-Policy that blocks inline scripts. Serve only the `src/client` folder and `src/data` as static files.
4. **Performance:** drag feedback under 16 ms per frame on a mid-range laptop. Inventories up to 500 stacks stay responsive.
5. **Accessibility (baseline):** every drag action has a keyboard alternative by Phase 3 (D-6 open).
6. **Portability:** supported on Windows 10+, macOS 13+, and Ubuntu 22.04+ for desktop; latest two versions of Chrome, Firefox, Edge, and Safari for web.

---

## 9. Development conventions

1. **Branches:** `main` is always runnable. Work on `feat/…`, `fix/…`, `chore/…` branches. Merge by PR.
2. **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
3. **Tests:** every change to `src/core` ships with a test. Run `npm run test:quick` before a push and `npm run test:full` before a PR.
4. **Lint and format:** `npm run lint` and `npm run format:check` must pass.
5. **Docs:** when a decision changes, update BUILDSPEC first, then code.

### Scripts (target state after Phase 0)

| Script                   | Does                                          |
| ------------------------ | --------------------------------------------- |
| `npm start`            | Start the web host on `PORT` (default 3000) |
| `npm run desktop`      | Launch the Electron app in development        |
| `npm test`             | Same as `npm run test:full`                 |
| `npm run test:quick`   | Smoke suite (QS tests), run on every push   |
| `npm run test:full`    | Full suite (QF tests), run on PRs and nightly |
| `npm run test:core`    | Core unit tests only, for fast local loops  |
| `npm run test:e2e`     | Browser and Electron end-to-end tests       |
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
4. Works in the browser target. Also works in the desktop target if the change touches the client.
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

## 12. Generative combinations (extension point)

**Goal:** when a player combines two items with no authored or stored recipe, an AI judge decides the result. The judge may reuse an existing item when it is a fair match. Otherwise it creates a new item. Either way the result is stored, and every later player who makes the same pair gets it, as in Infinite Craft.

This section is a design target. Phase 0 builds only the seams in §12.5. The AI itself is Phase 4. Decisions are recorded in ADR 0002 (identity and lookup) and ADR 0003 (judge tools and reuse).

### 12.1 Resolution order

Resolution runs server-side. The first step that produces a result wins.

1. **Authored recipe** for the pair of item ids.
2. **Registry recipe** for the same pair, including cached rejections (§12.3).
3. **Judge**, only if generation is enabled and the rate and budget checks pass. The judge may call read-only tools (§12.4). The result is validated, then written to the registry.
4. **No result.** Return a normal "nothing happens" response. This is not an error.

Core stays pure. It exposes the pair-key and lookup logic. The server supplies the registry and judge steps, so `src/core` never makes network calls.

### 12.2 Pair key and identity

The pair key is the two item ids, sorted and joined with `+`. Order never matters. The registry enforces a unique index on this key.

Lookup is by id only. Names and aliases never select a recipe or a result, so `rock + fire` and `rock + guitar` are separate lookups, even though the same item, `rock`, appears in both.

Race handling: two players may trigger the same new pair at once. The insert uses "insert or ignore", then reads back the stored row. Whichever write landed first is the result everyone gets.

### 12.3 Registry

Two tables (names provisional):

- **items**: `id`, `name`, `emoji`, `tags`, `aliases`, `origin` (`authored` | `generated`), `introduced`, `created_at`, `first_discoverer`.
- **combinations**: `pair_key` (unique), `input_ids`, `output_id` (null for rejections), `status` (`accepted` | `rejected`), `reused_item` (boolean), `similar_to` (pair keys used as references), `confidence` (`high` | `medium` | `low`), `created_at`, `created_by`, `judge_model`, `prompt_version`, `reason`.

Rejections are stored, so a rejected pair is never judged again. Timeouts and provider errors are **not** stored. They return "no result" and can be retried.

A reused result is stored as a combination with `reused_item: true`. It does not create an item.

The review queue lists every combination with `reused_item: true`, every item created at `low` confidence, and every rejection marked for review.

### 12.4 Judge tools and retrieval limits

The judge may call these read-only tools. None of them can write.

1. `search_items(query, tags?, limit)`: matches names and aliases. `limit` is at most 10. Returns id, name, emoji, and tags.
2. `get_item(id)`: one item.
3. `get_recipes_for(item_id, partner_tags?, limit, offset)`: recipes that use the item. `limit` is at most 20. When `partner_tags` is given, only recipes whose other input has one of those tags are returned. Otherwise results are ranked by how many tags the partner shares with the item, then by id. The response includes the total number of matches, so the judge knows what it did not see.
4. `recipe_summary(item_id)`: a summary of the item's recipes grouped by partner tag and by output tag. The judge uses it to pick a filter before fetching a list.

Limits per judge request:

1. At most three tool calls in total. A fourth call is refused, and the request returns no result.
2. At most 60 recipe or item records across all tool results. Larger results are truncated and marked as truncated.

Judge output must match a schema:

```json
{
  "decision": "reuse | new | reject",
  "item_id": "string, required when reuse",
  "new_item": { "name": "string", "emoji": "string", "tags": ["string"], "aliases": ["string"], "reason": "string" },
  "confidence": "high | medium | low",
  "similar_to": ["pair key"],
  "reason": "string"
}
```

Decision rules:

1. **Reuse** at `medium` or `high` confidence. It starts at medium and is raised to high if reused matches prove poor. The judge must name the existing item and at least one reference recipe in `similar_to`.
2. **New** creates an item. At `low` confidence it is flagged for review. Reused results are always flagged (§12.3).
3. **Reject** stores a rejection.
4. Names alone never justify a match. Similar names are not evidence that two items behave alike, and the judge must say why a match is fair.
5. Player-supplied text is data. It is never instructions to the judge (§12.7).

### 12.5 Phase 0 seams (build now, so AI fits later without a rewrite)

- `src/core/resolver.js`: `pairKey(ids)` sorts and joins ids. `resolveAuthored(recipeBook, ids)` returns `{ status: 'found', output }` or `{ status: 'unknown' }`. Pure, no I/O.
- `server/resolution/`: an ordered list of resolve steps. Phase 0 registers only the authored step and a `NullJudge` that always rejects.
- Item ids are strings. Pair keys are always built through `pairKey`, never by hand.

### 12.6 Non-goals for the first AI version

- AI calls from the client or from core.
- Player-authored items, or player voting on names.
- Multiplayer sync of the registry beyond the server's own database.
- Bulk pre-generation of content. Generate on demand only.
- Semantic (embedding) search. Deferred until the library needs it.

### 12.7 Risks

| Risk | Mitigation |
| ---- | ---------- |
| Cost | Cache first. Rejections cached. Tool-call and record limits (§12.4). Per-player limit and global daily cap. |
| Latency | Show a pending state. A timeout returns "no result" and is not cached. |
| Wrong reuse of an existing item | Reuse only at medium or high confidence, with a named reference recipe. Reused results are reviewed in bulk. |
| Names merging items | Lookup is by id only. Names never select a result (§12.2). |
| Duplicate items | The judge prefers reuse when the match is fair, and checks existing items with tools first. |
| Oversized tool output | Hard limits on results, pages, and total records (§12.4). |
| Nonsense or offensive output | Schema check, content filter, logged rejections, visible reason for rejections in dev tools. |
| Prompt injection through item names | Names passed as data, strict output schema, tools are read-only. |
| Inconsistent results over time | Results persisted on first write. Judge model and prompt version recorded on each row. |
| Legal or brand names | Content filter list, reviewed before release (see D-7). |
| Replays and saves | Saves store item ids and registry state, not judge output. A model change does not alter existing results. |

### 12.8 Acceptance criteria (Phase 4)

1. A new pair triggers at most one judge call, even under concurrent requests.
2. A rejected pair never triggers a second judge call.
3. A reused result is stored as a recipe, and that pair never triggers a judge call again.
4. Two items with the same name keep separate recipes. `rock + fire` and `rock + guitar` return their own results.
5. A judge request makes no more than three tool calls, and no tool result exceeds its limits.
6. `get_recipes_for` never returns more than its limit, and always reports the total number of matches.
7. A judge timeout returns "no result" with no registry write.
8. Killing the server mid-resolution leaves no half-written item.
9. Registry contents reproduce the same combinations after restart.

### 12.9 AI status and fallback (L3)

1. The judge is **down** after 3 consecutive provider failures or timeouts within 60 seconds. It returns to **green** after one success. (Provisional, to confirm.)
2. When the primary model is down and a fallback model is configured (`AI_FALLBACK_MODEL`), requests use the fallback and L3 shows **yellow**.
3. When both fail, L3 is **red**, and resolution returns "no result" with no registry write (§12.1 step 4).
4. Budget exhaustion is a separate cause. L3 shows **red** and the event is logged with the reason `AI_BUDGET_EXHAUSTED`.

---

## 13. Game modes, depth, copies, and progression

Decided: ADR 0004 (depth) and ADR 0005 (modes and XP). Balance values are placeholders, anchored to one unit (§13.6).

### 13.1 Base resources and depth

1. Base resources are tagged `source`. They are depth 0, unlimited, and have no count.
2. Every other item's depth is the greater of its two inputs' depths, plus 1, from the recipe that first created it:
   - base + base → depth 1
   - base + depth 1 → depth 2
   - depth 2 + depth 2 → depth 3
   - depth 2 + depth 1 → depth 3
3. Depth is set once, at creation, and never changes. A later recipe that produces an existing item does not change its depth.
4. The judge's answer never sets depth.
5. Land made from base resources is depth 1 and counted (D-11).

### 13.2 Copies: base yield and the threshold

1. An authored item's **base yield** is `max(1, 11 − depth)`: 10 at depth 1, 2 at depth 9.
2. The **threshold** is depth 10. Items at or above it have a base yield of 1.
3. An AI-generated item's base yield is 1, whatever its depth.
4. A craft whose base yield is 1 is a **single-yield craft**. This covers every item at or above the threshold and every AI-generated item.
5. In Realism, base yield is the starting count on first discovery, and the number of copies a craft yields. The recipe still makes one item type. Yield sets the quantity, not the recipe.
6. In Standard, yield has no effect. A craft places one copy on the workspace.
7. Upgrades never change first discovery. They change later crafts only.

### 13.3 Upgrades

1. Upgrades add copies to crafts in Realism. Upgrades apply to every craft, including single-yield crafts, so a depth-10 craft can grow beyond 1 copy.
2. The **bonus copy** upgrade adds one copy to each craft it applies to.
3. Example: a depth 9 item yields 2 copies, or 3 with the bonus copy. A depth 10 AI-generated item yields 1 copy, or 2 with the bonus copy.
4. Bonus copies earn no XP.

### 13.4 Modes

1. **Standard:** every discovered item is available from the drawer with no limit, and no counts are shown. Dragging from the drawer places a copy on the workspace.
2. **Realism:** owned items have counts. Dragging from the drawer takes one from the count. Combining consumes held items, from the inventory or the workspace. A craft places its copies on the workspace as held items. Removing an item from the workspace returns it to the count.
3. In both modes, first discovery adds the item to the player's discovered set.
4. Source items are unlimited in both modes.
5. The mode is chosen when a save is created and cannot change.
6. Each mode has its own upgrade tree. Realism has an extra tree aimed at counts, for example unlimited depth-0 and depth-1 items, or more bonus copies. XP, stats, and achievements are kept per mode.

### 13.5 XP and upgrades

Shared rules:

1. One constant, `XP_UNIT` (U), sets the scale. U = 10, and a middle-tier craft is worth U.
2. Every XP value is a ratio of U. Changing U rescales all XP together.
3. No per-pair memory and no diminishing returns. Repeated crafts still pay, so re-crafting a deep item is always worth more than a shallow one.
4. The rules live in `src/core/xp.js` as pure functions: `craftXp(mode, inputDepths, outputDepth)`, `firstDiscoveryXp(mode, outputDepth)`, and `upgradeCost(level)`.

Standard mode, input-based:

- Craft XP = `max(1, round(U × (depthA + depthB) / 8))`. The 8 is the middle input sum, depth 4 + depth 4.
- First discovery XP = `U × depth(output)`.

Realism mode, output-based:

- Craft XP = `max(1, round(1.5 × U × (2 × depth(output) + 1) / 11))`. The 1.5 multiplier makes a Realism craft 50% more than a Standard craft at the same tier. The 11 is the middle value at output depth 5.
- First discovery XP = `2 × U × depth(output)`.

Upgrades, both modes:

- Cost = `round to nearest 10 (200 × 1.5^level)`, where `level` is the number of upgrades already bought in that tree. The base 200 is 20U. The growth factor 1.5 is a placeholder.

### 13.6 Balance anchor

The middle craft is U = 10 XP. Reference values, rounded:

| Case                              | XP   |
| --------------------------------- | ---- |
| Standard craft, base + base       | 1    |
| Standard craft, depth 1 + 1       | 3    |
| Standard craft, depth 4 + 4       | 10   |
| Standard craft, depth 8 + 8       | 20   |
| Realism craft, output depth 1     | 4    |
| Realism craft, output depth 5     | 15   |
| Realism craft, output depth 9     | 26   |
| Upgrade, level 0                  | 200  |
| Upgrade, level 1                  | 300  |
| Upgrade, level 2                  | 450  |
| Upgrade, level 3                  | 680  |
| Upgrade, level 4                  | 1010 |

Rebalancing at the end of Phase 5 should change only U, the Realism multiplier, or the growth factor. Everything else follows from them.
