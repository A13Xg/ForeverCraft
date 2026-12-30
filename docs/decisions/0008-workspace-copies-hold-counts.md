# 0008. Workspace copies hold counts in Hardcore

Status: Proposed
Date: 2026-12-30
Changes: the third consequence of 0007 (workspace items are free copies)

## Context

Ctrl+drag copies a workspace tile, and the copy must use one more from the dock. Under ADR 0007, placing an item was free and only a craft used the count, so a copy had nothing to use up.

## Decision

1. In Hardcore, every copy of a limited item on the workspace holds one of the player's count. The dock shows what is left, and an item with none left cannot be placed or copied.
2. Putting a copy away frees it again.
3. This applies to every way of placing an item, not only Ctrl+drag.
4. The held number is worked out from the workspace. The save still stores the full count.

## Consequences

- A craft costs the same as before. Only the number of copies on the workspace is limited.
- A craft that makes 10 shows 9 in the dock, because one is on the workspace.
- Saves are unchanged (schema 1). An older save can have more copies on the workspace than the player holds. The dock then shows 0, and a craft that needs more than the player holds still fails with "Not enough".
- Normal mode is unaffected.

## Alternatives considered

- **Charge only for Ctrl+drag:** rejected. The copy would be paid for once when made and again when crafted, while the same tile dragged from the dock would be free.
