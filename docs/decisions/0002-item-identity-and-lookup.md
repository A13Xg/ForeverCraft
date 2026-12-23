# 0002. Item identity and recipe lookup by id

Status: Proposed
Date: 2026-12-23
Supersedes: none

## Context

Names are not unique. "Rock" can be a stone or a genre, and players expect `rock + fire` to give lava while `rock + guitar` gives Rock&Roll. Stone is a separate item and should not inherit either result. Aliases were considered as shared identity, which would copy one item's results onto another and make these cases impossible.

## Decision

1. An item's identity is its immutable `id`. Names, aliases, and emoji are display and search text only.
2. A recipe is keyed by the sorted pair of item ids. A pair has at most one result across authored data and the registry.
3. Results never transfer between items because their names match or are similar, and aliases never change a result.
4. Lookup order is authored data, then the registry, then the judge (BUILDSPEC §12.1).

## Consequences

- Items with the same name coexist without conflict.
- A name search can return several items. The drawer shows tags so the player can tell them apart.
- Every pair the judge answers is stored separately, so the number of stored recipes grows with the pairs players actually try.
- The judge must reason about each pair. Name similarity is never evidence on its own.
- Follow-up: the judge tools in ADR 0003 and the tests in TESTING.md QF-35 to QF-39.

## Alternatives considered

- **Canonical aliasing** (an alias resolves to a canonical item before lookup): rejected. One name can mean two things, so `rock + guitar` would wrongly become `stone + guitar`.
- **Merging items with the same name:** rejected for the same reason.
- **Storing every possible pair:** rejected. Most pairs are never tried, and the table would be enormous.
