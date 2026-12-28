# 0005. Game modes and XP-funded upgrades

Status: Proposed; decision 1 (modes) and the mode names are superseded by 0007
Date: 2026-12-23
Supersedes: none

## Context

The game needs two play styles. Standard mode lets players draw any discovered item without limit. Realism mode limits crafting to items the player actually holds. Progression needs a currency that rewards exploration without rewarding endless repetition of one craft.

## Decision

1. **Two modes,** chosen when a save is created and fixed for that save (BUILDSPEC §13.4).
   - Standard: unlimited drawer, no counts.
   - Realism: counted inventory, with consumption from the inventory and the workspace.
   - Source items are unlimited in both modes.
2. **Each mode has its own upgrade tree.** Realism adds a count-focused tree.
3. **Upgrades are paid for with XP.**
   - Standard mode is input-based: a craft earns `U × (depthA + depthB) / 8`, with a minimum of 1 XP. A first discovery earns `U × depth`.
   - Realism mode is output-based: a craft earns `1.5 × U × (2 × depth(output) + 1) / 11`, with a minimum of 1 XP. A first discovery earns `2 × U × depth`.
   - U = 10 is a single constant. No craft pays zero, and no craft has diminishing returns.
4. **Upgrade cost grows exponentially:** `cost = 200 × 1.5^level`, rounded to the nearest 10, where level is the number already bought in that tree. Both 200 and 1.5 are placeholders until rebalancing.
5. **Bonus copy** is an upgrade effect that adds one extra copy of a craft's output. A recipe still makes exactly one item (BUILDSPEC §5).
6. Upgrades affect future crafts only. First discovery is never changed by an upgrade.
7. **Yield:** in Realism, the copies a craft yields come from the output's depth: `max(1, 11 − depth)` for authored items, 1 for AI-generated. Depth 10 is the threshold, so items there and above, and all AI items, are single-yield crafts. Upgrades add copies to every craft, including single-yield ones. In Standard, yield has no effect. The recipe still makes one item type (BUILDSPEC §13.2).

## Consequences

- Grinding a single pair stops being worthwhile because cost rises faster than the player can earn. No per-pair memory or diminishing-return rules are needed.
- Discovery is the main source of XP, so exploring deeper items pays more.
- The rules are pure functions in `src/core/xp.js`: `craftXp`, `firstDiscoveryXp`, and `upgradeCost`. They use one constant, U.
- Balance depends on the base cost, the growth factor, and the XP amounts. These are placeholders until Phase 5 playtesting.
- Stats and achievements are kept per mode, so runs in the two modes are never compared directly.
- XP is per mode (D-13). XP does not grow over time, so it depends on depth only (D-14).

## Alternatives considered

- **Diminishing XP per repeated pair:** rejected. It needs per-pair memory and extra rules, and it penalises repetition in a way that is hard to explain.
- **Growing XP per action, as well as cost:** deferred. Growing both leaves the ratio unchanged and makes balance harder to reason about. It can be added later if needed (D-14).
- **Modes that can be switched mid-save:** rejected. A player could reset counts or change rules to escape a hard position.
