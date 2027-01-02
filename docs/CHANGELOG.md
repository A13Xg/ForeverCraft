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
- Tests: 89 core, 5 save, 15 server, and 58 browser tests, which run through a proxy path.
- Content batch 3: 156 more items and 322 more recipes, for 173 and 337 in total.
- The dock is a drawer that opens when you type or click the search box. Escape closes it and clears the filter.
- Content batch 4: 179 more items and 585 more recipes, for 352 and 922 in total.
- `npm run judge` asks an AI what a pair with no recipe makes, by a fixed set of rules, and can add the answer for review (ADR 0011). It can ask Claude, OpenAI, Gemini, or OpenRouter, and `.env.example` lists models to choose from. By default it starts with mid-range paid models and ends with free ones, and `.env.example` has other orders to swap in. `JUDGE_FALLBACK` is one list of models, also across providers, and the next one is asked when one is full, down, or slow (ADR 0013).
- Keys and models are checked at startup, and what is not valid is skipped until the next start.
- Connection lights for the network, the server, and the AI, with details in the info window.
- The judge is no longer pushed to find something: an existing element wins unless a new one fits clearly better, and a pair that makes nothing is saved as not combining. Code sends back an idea that the judge itself rated weak, and asks once more when it answers `nothing` in spite of a good idea.
- A pop-up for each element, with a description and the recipes found for it. Press the (i) on a tile, or a card in Discoveries.
- A review helper in the admin menu: ask a model, or export recipes for any AI chat, then check the answers and apply them. A log shows each question, the time it takes, and every decision. Its decisions are marked auto-approved and auto-denied, with a reason (ADR 0015).
- "New recipe" and "Replace" in the admin menu: type two items and a result, and see a plan that creates and connects what is missing before you approve it (ADR 0019).
- A missing ingredient can get a connection recipe: a pop-up over the recipe in progress, which takes only elements that are in the game.
- Typing an item in the admin menu lists up to ten matching elements, and picking one uses exactly that one.
- `npm run duplicates` reports elements that may be the same thing, such as Foot and Feet, and everything that would have to be remapped. It changes nothing (ADR 0020).
- The decisions of the review helper can be changed before they are applied, and acknowledged afterwards, one by one or all at once.
- A list of the suggestions that wait for a sweep.
- The icon of an element can be changed in the review menu, with a search by name.
- Approved recipes can be searched, removed, or given a suggestion in the admin menu, after a warning about the recipes that break and the elements that players lose (ADR 0018).
- Admin mode has a striped frame around the game, and a button at the top to leave it.
- Recipes that the helper marked unsure can go through it again with a stronger model and deeper thinking. `REVIEW_MODELS` lists the models for it.
- The judge and the helper are more daring: without an obvious link they look for a joke, a pop culture reference, or a dark twist, and a touchy subject is no reason to refuse (ADR 0017).
- Every idea the judge had for a pair is kept in `src/data/review/ideas.jsonl`, next to the one it picked (ADR 0014). Answers in the admin menu shows them, with a filter and a search.
- A slow or overloaded model is skipped for five minutes, and paid models get 12 seconds to answer.
- A model at its limit rests for six hours. When all of them rest, nothing is sent, new pairs do not combine, and only the AI light says why.
- The game asks the AI about pairs with no recipe. New elements are playable at once, wait for review, and have a dashed violet border while they are new (ADR 0012).
- A bar at the top for each pair the AI is working on. It follows the real stages (submitted, sent, thinking, answering, checking), and opens to show the model and the time. Models now stream their answers.
- While the AI works, both items pulse. When it cannot answer, they only get an amber border for a moment.
- New effects for every action: tiles lean while dragged, kick up dust where they land, tremble and give off motes in their own colours while the AI thinks, rush together, and step out of smoke with light and confetti when they are new. A light then carries the discovery to the dock. What does not combine is knocked away, and removed tiles go up in smoke (ADR 0016).
- A new element keeps a border until it is used or looked at in the dock, and then the border shimmers and fades. Saves have a new optional field for it, `fresh`.
- Sound effects, made while playing without any audio files. Each element has its own note. The speaker button turns them off, and the info window has the volume.
- The middle mouse button opens the pop-up from anywhere on a tile. The (i) on a tile is smaller.
- Windows open and close smoothly, and the dock fits on a phone.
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
- Feedback on a craft, on placing, on failure, while dragging, and when put away. All of its motion is off under reduced motion.
- LICENSE: all rights reserved.

### Fixed

- The review menu and its count include what the AI made since the page loaded.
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
