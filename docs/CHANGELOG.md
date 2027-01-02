# Changelog

All notable changes to ForeverCraft. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Versioning follows BUILDSPEC §9 (`MAJOR.MINOR.PATCH`, zero-padded PATCH).

Each entry is written when a roadmap deliverable closes. It lists the deliverable ID, a summary, the commit hashes for the job, and the save format: unchanged, or changed to a new letter with the migration that was added.

## [Unreleased]

### Added

- Planning documents: BUILDSPEC, ROADMAP, TASKLIST, SAVE_FORMAT, research survey, and open questions.
- Repository tooling: `package.json`, ESLint layer rules, Prettier, `.gitignore`, and CI (P0.1).
- Static server with CSP, using `node:http` only (P0.2).
- Pure core: item and recipe validation, pair keys, dock inventory, and crafting (P0.3).
- Slice screen built from the Stitch "Clean & Modern" dark design: dock with counts, pannable workspace with a 100-item cap, drag and drop, keyboard play, failure and discovery feedback, reduced motion (P0.4, P1.1).
- Save and reload through `localStorage`, schema 1 (P1.2).
- Starter content: Earth, Fire, Water, Air; Dust, Steam, Mud (P1.3).
- Ten more items and twelve more recipes, for 17 and 15 in total (P1.4).
- Dock search and sort, Discoveries dialog, click to place, put away, Clear, Recentre, New game, and completion banner (P1.5).
- Normal and Hardcore modes, chosen in New game (P1.6, ADR 0007). Base elements are now unlimited.
- Tests: 68 core, 4 save, 13 server, and 44 browser tests, which run through a proxy path.
- Content batch 3: 156 more items and 322 more recipes, for 173 and 337 in total.
- The dock is a drawer that opens when you type or click the search box. Escape closes it and clears the filter.
- Content batch 4: 179 more items and 585 more recipes, for 352 and 922 in total.
- `npm run judge` asks an AI what a pair with no recipe makes, by a fixed set of rules, and can add the answer for review (ADR 0011). It can ask Claude, OpenAI, Gemini, or OpenRouter, and `.env.example` lists models to choose from. By default it starts with mid-range paid models and ends with free ones, and `.env.example` has other orders to swap in. `JUDGE_FALLBACK` is one list of models, also across providers, and the next one is asked when one is full, down, or slow (ADR 0013).
- Keys and models are checked at startup, and what is not valid is skipped until the next start.
- Connection lights for the network, the server, and the AI, with details in the info window.
- The judge is no longer pushed to find something: an existing element wins unless a new one fits clearly better, and a pair that makes nothing is saved as not combining. Code sends back an idea that the judge itself rated weak.
- A pop-up for each element, with a description and the recipes found for it. Press the (i) on a tile, or a card in Discoveries.
- A review helper in the admin menu: ask a model, or export recipes for any AI chat, then check the answers and apply them. Its decisions are marked auto-approved and auto-denied, with a reason (ADR 0015).
- Every idea the judge had for a pair is kept in `src/data/review/ideas.jsonl`, next to the one it picked (ADR 0014).
- A slow or overloaded model is skipped for five minutes, and paid models get 12 seconds to answer.
- A model at its limit rests for six hours. When all of them rest, nothing is sent, new pairs do not combine, and only the AI light says why.
- The game asks the AI about pairs with no recipe. New elements are playable at once, wait for review, and keep a dashed violet outline (ADR 0012).
- While the AI works, both items pulse. When it cannot answer, they only get an amber border for a moment.
- Confetti on a discovery, and more of it on the first ever one.
- New rules for the judge: three ideas, a lookup, and four tests. A new element that is already there under another name becomes a new recipe for it.
- `npm run items` lists items and recipes in a short form, to read instead of the data files.
- `npm run gaps` finds pairs that probably deserve a recipe, and `npm run add` puts a batch of ideas in the review queue (ADR 0010).
- Every emoji is drawn in color, also where the text font has a plain symbol for it.
- The review menu is a list of plain rows, and the field for a custom suggestion opens when asked for.
- The review menu settles clashes: when a pair has more than one idea, one result is picked.
- The review menu takes a custom suggestion for what a pair should make. The next sweep answers it with a new recipe.
- First sweep: 17 more items, 443 more recipes, and 25 clashes, literal and jokey.
- An admin menu to approve or deny new recipes, with undo and an auto-workflow that shows one element at a time (`npm run admin`, ADR 0009).
- The dock tray shows three rows of elements, scrolls down instead of sideways, resizes by dragging its top edge, and has + and - for the element size.
- An info window with the controls. Five quick clicks on its logo and the access code show the admin menu.
- Right-click removes a workspace tile, and double-click copies it.
- Ctrl+drag copies a workspace tile. In Hardcore, copies on the workspace now hold counts (ADR 0008).
- Feedback: sparks on a craft, a pop on placing, a shake on failure, a lift while dragging, and a fade when put away. All of it is off under reduced motion.
- LICENSE: all rights reserved.

### Fixed

- A malformed address no longer stops the local server. It returns 404.
- Deleting a tile during a drag no longer acts on it when the drag ends.
- `npm run gaps` refuses a bad `--limit` or `--newest`.
- A moderate advisory in a development dependency (`minimatch`).
- The game loads with styling behind an editor's port proxy when the address has no trailing slash.
- Selecting a tile with the keyboard no longer drops focus, so arrow keys work.
- A tile dragged onto the dock is put away. It used to stay on the workspace, hidden behind the dock.
- A save that mentions an item the game no longer has keeps everything else. It used to start a new game.
- An unusable save is kept under `fc.save.rejected`. It used to be overwritten.

Save format: unchanged (schema 1), with a new optional `mode` field.
