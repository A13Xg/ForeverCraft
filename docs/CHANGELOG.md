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
- Tests: 16 core, 4 save, 4 server, and 19 browser tests.
- LICENSE: all rights reserved.

### Fixed

- Selecting a tile with the keyboard no longer drops focus, so arrow keys work.
- A tile dragged onto the dock is put away. It used to stay on the workspace, hidden behind the dock.
- A save that mentions an item the game no longer has keeps everything else. It used to start a new game.
- An unusable save is kept under `fc.save.rejected`. It used to be overwritten.

Save format: unchanged (schema 1), with a new optional `mode` field.
