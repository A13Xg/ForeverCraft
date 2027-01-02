# ForeverCraft — Glossary

Version: 1 (starter) · Last updated: 2026-12-30

This file gives each term one meaning, so the docs, code, and reviews use the same words. It is a reference, not a plan. When a term's meaning changes, update this file first.

## Items and recipes

- **Item:** something a player can hold and combine. Identified by its id.
- **Id:** the immutable identifier of an item, for example `rock-and-roll`. All lookups use ids.
- **Name:** the display text of an item. Names are not unique and are never used for lookup.
- **Alias:** an alternative name for an item. Used for search and display only.
- **Tag:** a category label on an item, for example `material` or `instrument`. Used for search, filters, and judge context. Tags never create recipes.
- **Recipe:** a rule that two item ids produce one item id. One recipe per pair.
- **Pair key:** the two item ids, sorted and joined with `+`. The lookup key for recipes.
- **Output:** the single item a recipe produces. A recipe always makes exactly one item.
- **Sweep:** looking for free pairs that deserve a recipe, with `npm run gaps`.
- **Clash:** a pair with a recipe and at least one other idea for its result. Settled by picking one.
- **Suggestion:** a word a reviewer types for what a pair should make instead. Answered in the next batch.
- **Batch:** a file of new items and recipes, added to the review with `npm run add`.
- **Auto-approved, auto-denied:** decided by the review helper, not by a person (ADR 0015). The decision stands unless a person overrules it.
- **No-result pair:** a pair someone looked at and found nothing for, so the sweep skips it. Not a record of denials.
- **Authored:** created by hand, or in a reviewed batch, and stored in git under `src/data/`.
- **Generated:** created at runtime by the judge and stored in the registry.
- **Registry:** the server store of generated items and judge decisions.
- **Promotion:** moving a reviewed generated item or recipe into authored data through a pull request.
- **Canonical (retired):** an earlier idea that aliases would resolve to one shared item. Rejected in ADR 0002. Do not use the word for lookup.

## Judge

- **Judge:** the AI step that decides the result of a pair that has no recipe.
- **Look again:** the code finds a listed item that shares a name with the judge's new item, and asks the judge to choose (ADR 0012).
- **Reuse:** the judge returns an existing item as the result. Stored as a recipe, not as a new item.
- **Rejection:** the judge decides the pair makes nothing. It is saved as a no-result pair, so the two do not combine (ADR 0012).
- **No result:** a pair with no recipe and no judge answer, for example when generation is off. Not an error.
- **Confidence:** the judge's rating of its own answer: `high`, `medium`, or `low`.
- **Review queue:** stored results waiting for a person to check. Includes every reuse, every low-confidence item, and rejections marked for review.
- **Seam:** a point in the code where a later feature plugs in without changing what surrounds it, such as the resolve-step list.
- **NullJudge:** the stand-in judge that always rejects. Used until an AI provider is chosen.
- **First Discovery:** the label on the first player to create an item. Kept in the registry, not the save.

## Saves and versions

- **Save:** the player's game state, stored as a `.fc` file or in browser storage.
- **Save name:** the `DDMMM-HHMM` name given to a save when it is first created.
- **Export time:** the `DDMMM-HHMM` local time of an export, added to file names.
- **Schema:** the integer save-format version. It alone decides whether a save can be read.
- **Build letter:** the letter after the version number, for example the `a` in `1.2.34a`. Derived from the schema.
- **Migration:** converting a save from an older schema to the current one.
- **Backup:** a copy of a save taken before migration, named `backup_<saveName>_<exportTime>.fcbackup`.
- **Connection lights:** the three status lights in FR-7. L1 is network, L2 is server (and later its database), and L3 is the AI judge.

## Modes and progression

- **Source:** a base resource tagged `source`. Unlimited in both modes, with no count.
- **Depth:** a frozen number for each item. Base resources are 0. Any other item is the greater of its two inputs' depths, plus 1, using its first recipe that does not lead back to it.
- **Base yield:** the copies a craft yields in Hardcore, and the starting count on first discovery. Authored items get `max(1, 11 − depth)`. AI-generated items get 1.
- **Count:** the copies a player holds of an item in Hardcore mode.
- **Bonus copy:** an upgrade effect that adds one copy to every craft it applies to. The recipe still makes one item type.
- **Threshold:** depth 10. Items at or above it have a base yield of 1.
- **Single-yield craft:** a craft whose base yield is 1. Covers every item at or above the threshold, and every AI-generated item.
- **Normal mode:** every discovered item is unlimited, with no counts. Older docs call it Standard.
- **Hardcore mode:** depth 0 is unlimited. Everything else is counted, and crafting consumes it. Older docs call it Realism.
- **XP:** the currency earned for crafts and discoveries, and spent on upgrades. Scaled from one unit, U = 10.
- **Upgrade:** a purchase, paid for in XP, that changes later crafts. Each mode has its own tree.

## Project process

- **Deliverable:** one roadmap item, a single feature or framework. Each one becomes one job.
- **Job:** the work for one deliverable, tracked in `docs/TASKLIST.md` until it closes.
- **Active job:** the one job currently in `docs/TASKLIST.md`.
- **Gate:** the verification checklist at the end of a job (TASKLIST G1 to G6).
- **ADR:** a short record of one significant decision, in `docs/decisions/`.
- **Quick suite and full suite:** the smoke tests and the depth tests (TESTING.md).
