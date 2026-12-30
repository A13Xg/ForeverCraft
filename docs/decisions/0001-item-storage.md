# 0001. Item storage: JSON for authored content, append-only log for generated items

Status: Proposed
Date: 2026-12-23
Supersedes: none

## Context

The item library grows in two ways. Authored batches are written by hand and reviewed in pull requests. Generated items are created at runtime by the AI judge (BUILDSPEC §12) and must be shared by every player.

Requirements:

1. Authored content must be reviewable and diffable in git.
2. Runtime writes must be safe if two requests create the same pair at once (BUILDSPEC §12.2).
3. No database infrastructure unless it is clearly needed.

## Decision

1. **Authored items and recipes** stay in git as JSON, split by category (`src/data/items/<category>.json`, `src/data/recipes/<category>.json`). They are validated at startup, then held in memory with an index by id and by pair key.
2. **Generated items and judge results** are stored in an append-only JSON Lines file, `data/registry.jsonl`, which is not committed. One line per decision, accepted or rejected (see `docs/later/samples/registry.sample.jsonl`). At startup the server reads the file and builds the same in-memory index. Only one server process writes to the file.
3. **Promotion:** a script lists generated items that have been reviewed and writes them into the authored JSON as a pull request. Promoted items keep their original `introduced` value.
4. **A database is introduced only when a trigger is met:**
   1. More than one server instance must write to the registry.
   2. The host has no writable persistent disk. This is the trigger most likely to apply: Cloudflare Workers, the planned host (ADR 0006), has no such disk. It links to D-9.
   3. The registry passes about one million records, or startup takes more than a few seconds. These thresholds are estimates to measure in P4.1.

Format notes: authored files use plain JSON for readable diffs. The log uses JSON Lines so each write is one appended line, and a torn final line can be discarded at startup.

## Consequences

Easier:

- Authored content is reviewed like code, with the same history and blame.
- No database to run, back up, or upgrade while the game is small.
- The data-access code sits behind one repository interface, so moving to SQLite later changes one module.

Harder:

- The single-writer rule must be enforced. Running two servers against one log breaks it.
- Startup time grows with the log. Snapshots can be added later if needed.
- Hosting the registry on Cloudflare means using D1 rather than a file (ADR 0006). This is the trigger for a database.
- Authored files can conflict in git when several people add items to one category. Splitting by category limits this, and a CI check enforces unique ids across all files.

## Alternatives considered

- **SQLite from the start:** safe concurrent writes and queries, but adds a binary file and a dependency for a library that does not yet need either. Rejected for now, kept as the planned upgrade path.
- **One large JSON file for everything:** every change rewrites the whole file, and merges conflict constantly. Rejected.
- **A hosted database (for example Postgres or D1):** removes the single-writer limit but adds cost, a service to run, and lock-in. Rejected unless a trigger above is met.
- **JSON Lines for authored content:** diffs well but is harder to read as a whole and to edit by hand. Rejected for authored data, kept for the log.
