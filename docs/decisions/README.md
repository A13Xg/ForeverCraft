# Decision Log (ADRs)

An Architecture Decision Record (ADR) is a short file that records one significant decision: the situation, what was decided, and what follows from it. The folder is the project's decision log.

## Why this exists

The TASKLIST is emptied when each job closes. The ROADMAP shows status, and the CHANGELOG shows what shipped. Neither explains *why* a choice was made. An ADR keeps that reasoning. Someone reading the code in a year can find out why the AI judge runs on the server, or why saves are encrypted, without digging through old chats.

## What counts as a decision

Write an ADR when a choice:

1. Is hard to reverse, such as a framework, a storage format, or a hosting provider.
2. Affects more than one part of the system, such as the save format.
3. Was debated, or a reasonable person might choose differently.

Do not write one for routine choices, such as naming a variable.

## Rules

1. **One decision per file.** Name the file `NNNN-short-title.md`, numbered in order: `0001-plain-javascript.md`.
2. **ADRs are not rewritten.** If a decision changes, write a new ADR that supersedes the old one. Update the old one's status line to "Superseded by NNNN". Only the status line changes, apart from fixing a link to a file that moved.
3. **Status** is one of: Proposed, Accepted, Superseded by NNNN, Rejected.
4. **Keep each ADR under one page.** If it needs more, the detail belongs in a spec.
5. **Link, don't copy.** Point to BUILDSPEC or SAVE_FORMAT for detail.

## Index

| No.  | Title | Status | Date |
| ---- | ----- | ------ | ---- |
| 0001 | Item storage: JSON for authored content, append-only log for generated items | Proposed | 2026-12-23 |
| 0002 | Item identity and recipe lookup by id | Proposed | 2026-12-23 |
| 0003 | Judge with read-only retrieval tools, and reuse of existing items | Proposed | 2026-12-23 |
| 0004 | Depth is derived once from the two input items | Proposed | 2026-12-23 |
| 0005 | Game modes and XP-funded upgrades | Proposed | 2026-12-23 |
| 0006 | Hosting on Cloudflare (free tier) | Proposed | 2026-12-23 |
| 0007 | Normal and Hardcore modes | Accepted | 2026-12-28 |
| 0008 | Workspace copies hold counts in Hardcore | Proposed | 2026-12-30 |
| 0009 | Reviewing new content in an admin menu | Proposed | 2026-12-30 |
| 0010 | Sweeping for missing recipes, and settling clashes | Proposed | 2026-12-30 |
| 0011 | One structured AI request for each new pair | Proposed | 2026-12-30 |
| 0012 | The judge in the game, and looking again | Proposed | 2026-12-31 |
| 0013 | One fallback list across providers, and a check of the keys | Proposed | 2027-01-01 |
| 0014 | A log of the judge's ideas, and paths back from them | Proposed | 2027-01-02 |
| 0015 | An AI that helps with the review | Proposed | 2027-01-02 |
| 0016 | Effects and sound without files or libraries | Proposed | 2027-01-02 |
| 0017 | A daring tone for the AI | Proposed | 2027-01-02 |
| 0018 | Changing what is approved | Proposed | 2027-01-02 |
| 0019 | Making or replacing a recipe by hand | Proposed | 2027-01-02 |
| 0020 | A report of duplicates | Proposed | 2027-01-02 |

## Planned initial records

These choices are already made in the specs. Each would get a short ADR, numbered from 0021:

1. Plain JavaScript with ES modules, no TypeScript yet (revisit at P3.6).
2. Static client with a zero-dependency local server for the slice, Electron for desktop later, one shared client.
3. Pure `src/core` with no I/O, and AI calls only on the server.
4. AI judge runs on the server, with a `NullJudge` until a provider is chosen.
5. Save format: encrypted envelope inside a JSON wrapper, with the schema number as the compatibility check.
6. Version scheme: MAJOR.MINOR.PATCH plus a save-format letter derived from the schema.
7. Testing: Node test runner plus Playwright, with quick and full suites.
8. Registry storage (open; hosting is ADR 0006).
