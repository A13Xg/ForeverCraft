# 0007. Normal and Hardcore modes

Status: Accepted; the third consequence (workspace items are free copies) is changed by 0008
Date: 2026-12-28
Supersedes: decision 1 of 0005 (modes), and the names Standard and Realism

## Context

The slice gave the player 10 of each base element and never refilled them, so a game could run dry. That conflicts with the relaxed, nothing-to-lose feel the game aims for (D-15).

## Decision

1. **Normal:** every item is unlimited once found. No counts are shown.
2. **Hardcore:** depth 0 items are unlimited. Limits start at depth 1, with 10 copies.
3. Deeper items follow the formula already decided in D-12: a craft yields `max(1, 11 − depth)` copies, on the first discovery and every time after.
4. The mode is chosen in New game and fixed for that game. Normal is the default.

## Consequences

- Neither mode can run dry, because base elements are always available.
- Depth (ADR 0004) is now computed at load, and loading fails if an item cannot be reached from the sources.
- In Hardcore, workspace items are still free copies and only a craft uses the count. ADR 0005 had placing an item take it from the count. That can be revisited if Hardcore feels too easy.
- XP and upgrades (ADR 0005) stay parked.

## Alternatives considered

- **Finite base elements everywhere:** rejected. The game can end in a dead end.
