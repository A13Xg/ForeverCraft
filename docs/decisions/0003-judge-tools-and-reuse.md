# 0003. Judge with read-only retrieval tools, and reuse of existing items

Status: Superseded in part by ADR 0011 (decisions 1 to 5)
Date: 2026-12-23
Supersedes: none

## Context

When a pair has no recipe, the judge must decide the result. Without context it would create a new item for every miss, producing near-duplicates such as a second Rock&Roll reached through `rock + wheel`. The judge needs to see existing items and recipes. But popular items can have hundreds of recipes, so unbounded retrieval would be slow and expensive, and would flood the model's context.

## Decision

1. On a miss, the judge may call four read-only tools: `search_items`, `get_item`, `get_recipes_for`, and `recipe_summary` (BUILDSPEC §12.4).
2. Limits per request: at most three tool calls, at most 60 records across all results, at most 20 recipes per `get_recipes_for` call, and at most 10 items per search. A fourth call is refused and returns no result.
3. `get_recipes_for` filters by partner tags when given, otherwise ranks by tag overlap with the item, then by id. It always reports the total number of matches. `recipe_summary` lets the judge choose a filter before fetching a list.
4. The judge may reuse an existing item at medium or high confidence, and it must cite at least one reference recipe. A reused result is stored as a recipe with `reused_item: true` and `similar_to` set to the reference pairs. It does not create an item.
5. At low confidence, the judge creates a new item and flags it for review. Reused results are always flagged for review.
6. Names alone never justify a match. The judge must explain why a match is fair.
7. The judge's output is schema-checked. The tools cannot write.

## Consequences

- Fewer duplicate items. Each reuse is stored, so that pair is never judged again.
- Judge quality depends on the tools. The limits and filters are part of the spec and are tested (TESTING.md QF-35 to QF-39).
- The review queue grows with reused and low-confidence results. Reviewers handle them in bulk, and a wrong reuse can be corrected on one recipe.
- Retrieval is keyword and tag based. Semantic (embedding) search is deferred until the library is large enough to need it.
- The confidence threshold starts at medium and the three-call budget at three. Both are provisional. Raise the threshold to high if reused matches prove poor, and tune both with real data in Phase 4.

## Alternatives considered

- **Judge without tools:** rejected. It cannot see existing items, so it duplicates them.
- **Unlimited tool calls:** rejected. Cost and latency grow without bound.
- **Reuse as a class rule** ("wheel behaves like guitar here"): rejected for now. It needs a class system and rules that are hard to review. Storing reused results as recipes is simpler and fully auditable.
- **Semantic search now:** deferred. It adds an index and a dependency that the current library does not need.
