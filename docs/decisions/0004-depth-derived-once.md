# 0004. Depth is derived once from the two input items

Status: Proposed
Date: 2026-12-23
Supersedes: none

## Context

Starting counts (BUILDSPEC §13.2) and upgrades (§13.5) depend on an item's depth. If depth could change after creation, a single new recipe could shift the depth of many existing items, which would change their counts and upgrade eligibility under players. Depth must be stable, cheap to compute, and independent of AI output.

## Decision

1. Source items, tagged `source`, are base resources with depth 0.
2. Every other item has depth = max(depth of its two inputs) + 1, using the recipe that first created it. Base + base gives depth 1, and so on up the tree.
3. Depth is set once and never changes. A later recipe that produces an existing item does not change its depth.
4. The judge's output never sets depth.

## Consequences

- Depth is stable. Counts and upgrades do not shift under players.
- Depth reflects the first route used to make an item, not the shortest possible route. This is accepted.
- Authored data gets depth computed at load and checked in CI. Generated items store depth in the registry when they are created.
- The save stores depth only for generated items, alongside their definitions (SAVE_FORMAT.md §5).
- Because depth is derived from inputs, it can be checked independently of the judge.

## Alternatives considered

- **Shortest-route depth, recalculated when new recipes appear:** rejected. One new recipe could cascade through many items and change their counts and upgrade eligibility.
- **Judge-assigned depth:** rejected. It would let AI output decide game rules and would be inconsistent across items.
- **Steps from the base set, counted over all recipes:** rejected. Items with two inputs have no single step count, and the result would depend on which route was taken.
