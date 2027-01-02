# ForeverCraft — Roadmap

Last updated: 2027-01-02 · Active deliverable: **P1.7**

This roadmap covers only the **first vertical slice**: a browser page where a player drags items together, sees results, and keeps progress after a reload. Everything else is parked in `docs/later/ROADMAP_FULL.md` and is not planned here until the slice is done.

Each deliverable is one job, planned and tracked in `docs/TASKLIST.md`, then closed with a CHANGELOG entry.

Status values: **Active** · **Planned** · **Done**.

---

## Slice

1. **P0.1 Repository, tooling, and CI** — `package.json`, folder scaffold, `.gitignore`, ESLint and Prettier, CI running the quick suite. Status: Built; CI passes on GitHub.
2. **P0.2 Local static server** — `scripts/serve.js` (no dependencies) serves the client, core, and data, sends CSP, and passes its smoke tests. Status: Built.
3. **P0.3 Core engine slice** — item and recipe loading with validation, `combine`, `pairKey`, inventory and crafting rules. Status: Built.
4. **P0.4 Client shell and local save** — the Stitch dark design, dock from data, `localStorage` adapter in `platform.js`. Status: Built.
5. **P1.1 Drag-and-drop combine** — FR-2 to FR-4, plus keyboard play and the 100-item cap. Status: Built.
6. **P1.2 Save and reload** — FR-5: dock counts, workspace, and pan position survive a reload, saved as schema 1 JSON. Status: Built.
7. **P1.3 Starter content** — 4 starters (Earth, Fire, Water, Air), 3 results (Dust, Steam, Mud), and 3 recipes, in data. Status: Built.

8. **P1.4 Content batch 2** — 10 more items and 12 more recipes (17 and 15 in total), including second routes and a same-item recipe. Status: Built.
9. **P1.5 UI pass** — FR-8 to FR-13: search, sort, Discoveries, put away, new game, end states. Status: Built.
10. **P1.6 Normal and Hardcore modes** — FR-14, depth, and a mode choice in New game (ADR 0007). Status: Built.
11. **P1.7 Close the slice** — test in Firefox, playtest, and confirm the ADRs. The push and CI are done. Status: **Active**.
12. **P1.8 Content batch 3, drawer, and copying** — 173 items and 337 recipes, a dock drawer that opens as you type, Ctrl+drag to copy (ADR 0008), and more feedback. Status: Built.
13. **P1.9 Content batch 4, review menu, and tray sizing** — 352 items and 922 recipes, `npm run admin` to approve or deny them (ADR 0009), a resizable dock with element zoom, right-click to remove, and double-click to copy. Status: Built; the new recipes still need a review.
14. **P1.10 Sweep and clashes** — `npm run gaps` and `npm run add` to grow the content, and a choice in the review menu when a pair has more than one idea (ADR 0010). The first sweep added 17 items, 443 recipes, and 25 clashes. A custom suggestion can ask for another result. Status: Built; the content still needs a review.

Exit criteria: `npm start` serves the page, a drag combines two items and a reload keeps the result, `npm test` passes, and CI is green on `main`. Status: met. P1.7 stays open for its other checks.

Risks: drag-and-drop differs across browsers (only Chromium is tested so far), and the save format is hard to change once players have saves. Keep the schema number from the first save.

---

## Next, in proposed order

Not started. The order is a proposal until the slice is closed.

1. **Benchmark every model in use** — an in-depth, targeted test of each model in `JUDGE_FALLBACK` and `REVIEW_MODELS`, to make sure that not even the last fallback pollutes the data. Every model gets the same fixed set of pairs, on a copy of the data: obvious links, jokes and references, dark ones (ADR 0017), pairs that should make nothing, and traps such as an element that is listed under another name.
   - Measure: bad results that would be saved, pairs wrongly marked as making nothing, duplicates of listed elements, poor emoji and tags, unusable answers, refusals, and speed and cost. For the review helper: wrong approvals and denials.
   - `openrouter/free` picks a random model each time, so it cannot be vouched for. Decide whether it stays.
   - Done when each model has a score against a bar set beforehand, and those below it are out of the default lists or their answers are kept out of the data until a person approves them.
2. **Preview deployment** — Cloudflare Pages (ADR 0006). Needs a small copy step, because `/core` and `/data` live outside `src/client`, and a `_headers` file. It lets other people playtest.
3. **Save export and import** — before asking anyone to invest time in a save.
4. **Paths back from unused ideas** — a command that finds a better pair for the judge's other ideas, with at most one new element in between (ADR 0014). The log is in; the command waits until there are enough ideas in it.
5. **Split the content into category files** (ADR 0001), now that there are more than 300 items.

---

## Parked

Not part of the slice. Specs are in `docs/later/`.

- Desktop app (Electron), installers, and desktop saves.
- Save encryption, export and import, save migration, Save Status panel.
- Version check. The connection lights are in (ADR 0013).
- AI-generated combinations for a hosted game: the registry, and limits for each player. The local game has them (ADR 0011 and 0012).
- XP, upgrades, achievements, quests.
- Art pipeline, the full keyboard drawer.
- Release: hosting on Cloudflare (ADR 0006), license, auto-update, Steam.
