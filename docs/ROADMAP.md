# ForeverCraft — Roadmap

Last updated: 2026-12-23 · Active deliverable: **P0.1**

This roadmap covers only the **first vertical slice**: a browser page where a player drags items together, sees results, and keeps progress after a reload. Everything else is parked in `docs/later/ROADMAP_FULL.md` and is not planned here until the slice is done.

Each deliverable is one job, planned and tracked in `docs/TASKLIST.md`, then closed with a CHANGELOG entry.

Status values: **Active** · **Planned** · **Done**.

---

## Slice

1. **P0.1 Repository, tooling, and CI** — `package.json`, folder scaffold, `.gitignore`, ESLint and Prettier, CI running lint and format. Status: **Active**.
2. **P0.2 Local static server** — `scripts/serve.js` (no dependencies) serves the client, the CSP meta tag is in `index.html`, and a smoke test checks it. Status: Planned.
3. **P0.3 Core engine slice** — item and recipe loading with validation, `combine`, `pairKey`, inventory functions. Status: Planned.
4. **P0.4 Client shell and local save** — renders the starting inventory from data, `localStorage` adapter in `platform.js`. Status: Planned.
5. **P1.1 Drag-and-drop combine** — FR-2 to FR-4: place from the dock without using counts, craft on a match (uses one of each input), snap back on no match. Status: Planned.
6. **P1.2 Save and reload** — FR-5: dock counts, workspace, and pan position survive a reload, saved as plain JSON with a schema number. Status: Planned.
7. **P1.3 Starter content** — 4 starters (Earth, Fire, Water, Air), 3 results (Dust, Steam, Mud), and 3 recipes, in data, with the validator passing. Status: Planned.

Exit criteria: `npm start` serves the page, a drag combines two items and a reload keeps the result, `npm test` passes, and CI is green on `main`.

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
