# ForeverCraft — Roadmap

Last updated: 2026-12-23 · Active deliverable: **P0.1**

Each roadmap item is one deliverable: a single feature or framework. Each item becomes one job, planned and tracked in `docs/TASKLIST.md`, then closed with a CHANGELOG entry. Phases group related items and are not jobs themselves.

Status values: **Active** (the job in TASKLIST.md) · **Planned** · **Blocked** (waiting on a decision) · **Done**.

Version increments follow BUILDSPEC §9. Closing a deliverable increments the minor version.

---

## Phase 0 — Foundations

Goal: a repo where both targets run from one codebase, with the rules engine started under test.

1. **P0.1 Repository, tooling, and CI** — scaffold, ESLint and Prettier, CI running lint and format. Status: **Active**.
2. **P0.2 Web host** — Express serving the client, CSP headers, host smoke tests. Status: Planned.
3. **P0.3 Core engine slice** — seeded RNG, item and recipe loading with validation, `combine`, inventory functions. Status: Planned.
4. **P0.4 Client shell and platform adapter** — renders the starting inventory, `localStorage` adapter. Status: Planned.
5. **P0.5 Desktop shell** — Electron window, preload bridge, same page as the browser build. Status: Planned.
6. **P0.6 Resolution seam** — pure resolver in core, server pipeline with `NullJudge`, `POST /api/combine`. Status: Planned.
7. **P0.7 Phase close-out docs** — README for both targets, ROADMAP and TASKLIST agree. Status: Planned.

Exit criteria: `npm start` serves the page, `npm run desktop` opens the same page in Electron, `npm test` passes, and CI is green.

---

## Phase 1 — Core crafting loop

Goal: players can drag items together, see results, and keep their progress.

1. **P1.1 Drag-and-drop combine** — FR-2 and FR-3: consume inputs on a match, snap back on no match. Status: Planned.
2. **P1.2 Save and load** — the format in `docs/SAVE_FORMAT.md`, autosave with backup, export and import (FR-5). Status: Planned.
3. **P1.3 Save Status panel** — checks SS-1 to SS-6 from SAVE_FORMAT.md. Status: Planned.
4. **P1.4 Connection status lights** — health and readiness endpoints, and the three lights in FR-7. Status: Planned.
5. **P1.5 Starter content batch** — 10 items and 10 recipes in data, with the validator passing. Status: Planned.
6. **P1.6 Version check and info popup** — the (i) icon, the popup with version and status, the out-of-date download icon, and the `/api/version` endpoint (FR-8). Status: Planned.
7. **P1.7 Save migration flow** — schema check on load and import, the backup-then-migrate prompt, and the newer-save refusal (FR-9, SAVE_FORMAT §7). Status: Planned.
8. **P1.8 Standard mode** — the drawer of discovered items with no limit, and outputs placed on the workspace (BUILDSPEC §13.4). Status: Planned.

Exit criteria: FR-1 to FR-7 are met in the browser target, and the save round-trip test passes.

Risks: drag-and-drop differs across browsers (test Chrome and Firefox early), and the save format is hard to change once players have saves.

---

## Phase 2 — Desktop app

Goal: the standalone game behaves like a desktop program, with local saves.

1. **P2.1 Desktop save storage** — JSON in the user data folder through IPC, per D-2. Status: Planned.
2. **P2.2 Native menu and window state** — New Game, Quit, DevTools in development only, remembered window size. Status: Planned.
3. **P2.3 Cross-target saves** — a save exported from the browser imports into the desktop build, and the reverse. Status: Planned.
4. **P2.4 Desktop verification** — the Playwright suite runs against Windows, macOS, and Ubuntu. Status: Planned.

Exit criteria: FR-6 holds, and a save made in one target loads in the other.

---

## Phase 3 — The twist and content

Goal: what makes ForeverCraft distinct is in the game.

1. **P3.1 Twist design** — decide D-1 and write it into BUILDSPEC §1 and §7. Status: **Blocked** (waiting on the twist).
2. **P3.2 Twist implementation** — in `src/core`, with tests. Status: Blocked (P3.1).
3. **P3.3 Content expansion** — 50+ items and a recipe graph worth exploring. Status: Planned.
4. **P3.4 Art pipeline** — D-3, applied to item icons. Status: Planned.
5. **P3.5 Keyboard search and drawer** — D-6: a keyboard-first item drawer with search, sorting, and tags, alongside mouse play. Status: Planned.
6. **P3.6 TypeScript decision** — D-4. Adopt and migrate, or record that JavaScript stays. Status: Planned.
7. **P3.7 Realism mode** — owned counts, consumption from the inventory and workspace, and return on removal (BUILDSPEC §13.4). Depth and starting counts (§13.1, §13.2). Status: Planned.

Exit criteria: the twist is implemented and tested, and keyboard-only play works end to end.

---

## Phase 4 — Generative combinations

Goal: an unknown pair can produce a new item, which is judged, registered, and shared by every later player. Spec: BUILDSPEC §12.

1. **P4.1 Registry storage** — D-9, with a unique index on the pair key. Status: Planned.
2. **P4.2 Judge integration** — D-8, behind the `NullJudge` interface. Status: Planned.
3. **P4.3 Resolution with cache and rejections** — lookup, registry, judge, and no-result steps, with rejections cached. Status: Planned.
4. **P4.4 Rate limits and budget caps** — per-player limit on new-pair judge calls, and a global daily cap. Status: Planned.
5. **P4.5 Content filter and name validation** — BUILDSPEC §12.4 rules. Status: Planned.
6. **P4.6 AI status and fallback model** — L3 in FR-7: green, yellow when the fallback serves, red when down. Status: Planned.
7. **P4.7 Judge retrieval tools and reuse rules** — `search_items`, `get_item`, `get_recipes_for`, `recipe_summary`, the request limits, and reuse at high confidence (BUILDSPEC §12.4, ADR 0003). Status: Planned.

Exit criteria: BUILDSPEC §12.8 acceptance criteria are met, and the cost per 1,000 new pairs is recorded in CHANGELOG.

Risks: cost, latency, nonsense output, and prompt injection through names (BUILDSPEC §12.7).

---

## Phase 5 — Progression and quality

Goal: the game holds interest for more than an hour.

1. **P5.1 Achievements** — defined in data, stored in the save. Status: Planned.
2. **P5.2 Quests and streaks** — quest state and daily streak from SAVE_FORMAT.md. Status: Planned.
3. **P5.3 Balance pass** — based on playtest notes. Status: Planned.
4. **P5.4 Accessibility pass** — contrast, focus order, reduced motion. Status: Planned.
5. **P5.5 Large-inventory performance** — 500+ stacks stay responsive (BUILDSPEC §8). Status: Planned.
6. **P5.6 XP and upgrades** — XP events, the exponential upgrade cost, and the bonus-copy upgrade in both modes (BUILDSPEC §13.3, §13.5). Status: Planned.
7. **P5.7 Realism upgrade tree** — the count-focused tree, including unlimited depth-0 and depth-1 items. Status: Planned.

Exit criteria: achievements and streaks work, and the accessibility checklist passes.

---

## Phase 6 — Release

Goal: people outside the team can install the game or play it in a browser.

1. **P6.1 Installers** — electron-builder for Windows, macOS, and Linux. Status: Planned.
2. **P6.2 Web deployment** — hosting and HTTPS (see D-10 and the hosting decision). Status: Planned.
3. **P6.3 Auto-update** — or none, decided here. Status: Planned.
4. **P6.4 Steam build** — only if chosen, including Steam's current AI-content disclosure rules. Status: Planned.
5. **P6.5 Online play** — D-5, host-authoritative server. Status: Planned, optional.
6. **P6.6 License** — D-7. Status: **Blocked** (decision needed before first public release).
7. **P6.7 First public version** — tag, CHANGELOG, and release notes. Status: Planned.

Exit criteria: installers and the web build are live, and the license is set.
