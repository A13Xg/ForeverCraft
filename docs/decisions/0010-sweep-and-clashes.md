# 0010. Sweeping for missing recipes, and settling clashes

Status: Proposed
Date: 2026-12-30

## Context

Each new item could combine with every older one, and could also be the result of two older ones. With about 350 items there are over 60,000 pairs, far too many to look at each time. New ideas also run into pairs that already have a recipe, and a pair can only make one item.

## Decision

1. **Every batch is followed by a sweep.** `npm run gaps` lists the free pairs most likely to deserve a recipe. It covers new with old, new with new, and two old items that might make a new one.
2. **It ranks by likeness.** If wolf + forest has a recipe and a fox shares tags with a wolf, fox + forest is suggested. Items that are used in few recipes come first. The script finds pairs. A person, or an AI assistant, decides what they make. `npm run items` shows the existing items and recipes in a short form, so the data files need not be read whole.
3. **`npm run add` takes the ideas.** A recipe for a free pair waits for review. One for a taken pair becomes a clash, in `src/data/review/clashes.json`. A batch that would leave an item with no way to make it is refused whole.
4. **A clash is a choice.** The review menu shows the pair with each possible result, and keeps the one that is picked, or none. Until then the game uses the existing recipe.
5. **Pairs with no good result are noted** in `src/data/review/no-result.json`, so the sweep stops listing them. They come up again as a possible way to make a newer item, and are forgotten when one of their items is removed.
6. **Denials are not recorded.** A denied item or recipe is removed completely and can be suggested again, with the same recipe or another.
7. **Batches mix literal and jokey ideas.** What was approved or denied before does not steer them.
8. **A reviewer can suggest something else.** A word typed under Custom is saved with the pair in `src/data/review/suggestions.json`. It neither approves nor denies: the pair leaves the queue, and the game keeps the recipe it has. `npm run gaps` lists the words first. The next batch answers one with a recipe for the same pair, which replaces the old recipe and any clash, and waits for review. The app does not call an AI itself; the AI assistant that runs the sweep does this step.

## Consequences

- Answering a suggestion can remove the old item. Losing any other item must be accepted in the batch.
- The game never holds two results for one pair. Loading fails if the recipe file does.
- Denying a recipe that has a clashing idea hands the pair to that idea, which then waits for review.
- Better tags give better suggestions. Very broad tags, such as `food`, are weak evidence.
- The review files are in git, so the notes travel with the content.

## Alternatives considered

- **Check every pair:** rejected. The number of pairs grows with the square of the number of items.
- **First idea wins:** rejected. A better idea would be lost without anyone seeing it.
- **Remember denials and block them:** rejected by the owner. A denied item should be able to come back.
