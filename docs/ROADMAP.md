# ForeverCraft — Roadmap

Last updated: 2026-12-23 · Active deliverable: **P0.1**

This roadmap covers only the **first vertical slice**: a browser page where a player drags items together, sees results, and keeps progress after a reload. Everything else is parked in `docs/later/ROADMAP_FULL.md` and is not planned here until the slice is done.

Each deliverable is one job, planned and tracked in `docs/TASKLIST.md`, then closed with a CHANGELOG entry.

Status values: **Active** · **Planned** · **Done**.

---

## Slice

1. **P0.1 Repository, tooling, and CI** — `package.json`, folder scaffold, `.gitignore`, ESLint and Prettier, CI running the quick suite. Status: Built; CI not yet run on GitHub.
2. **P0.2 Local static server** — `scripts/serve.js` (no dependencies) serves the client, core, and data, sends CSP, and passes its smoke tests. Status: Built.
3. **P0.3 Core engine slice** — item and recipe loading with validation, `combine`, `pairKey`, inventory and crafting rules. Status: Built (13 unit tests).
4. **P0.4 Client shell and local save** — the Stitch dark design, dock from data, `localStorage` adapter in `platform.js`. Status: Built.
5. **P1.1 Drag-and-drop combine** — FR-2 to FR-4, plus keyboard play and the 100-item cap. Status: Built (8 browser tests).
6. **P1.2 Save and reload** — FR-5: dock counts, workspace, and pan position survive a reload, saved as schema 1 JSON. Status: Built.
7. **P1.3 Starter content** — 4 starters (Earth, Fire, Water, Air), 3 results (Dust, Steam, Mud), and 3 recipes, in data. Status: Built.

Exit criteria: `npm start` serves the page, a drag combines two items and a reload keeps the result, `npm test` passes, and CI is green on `main`. Status: all tests pass locally; the push and the CI run are pending GitHub credentials.

Risks: drag-and-drop differs across browsers (test Chromium and Firefox at P1.1), and the save format is hard to change once players have saves. Keep the schema number from the first save.

---

## Parked

Not part of the slice. Specs are in `docs/later/`.

- Desktop app (Electron), installers, and desktop saves.
- Save encryption, export and import, save migration, Save Status panel.
- Connection lights, version check, and info popup.
- AI-generated combinations, registry, judge, rate limits.
- Game modes, depth, XP, upgrades, achievements, quests.
- The twist, art pipeline, keyboard drawer, content expansion.
- Release: hosting on Cloudflare (ADR 0006), license, auto-update, Steam.
