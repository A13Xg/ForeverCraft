# 0015. An AI that helps with the review

Status: Proposed
Date: 2027-01-02
Changes: 0009 (no record of denials), for what an AI decides

## Context

More than 1,100 recipes wait for a review. Most are plainly fine, and a few are plainly wrong. A person should only have to look at the rest.

## Decision

1. **Two ways to ask, one way back.** The admin menu exports waiting recipes as JSON, with the instructions inside, for any AI chat. It can also ask one of the models in `JUDGE_FALLBACK` itself. Either way the filled-in list is checked and shown before anything is saved, and one undo takes all of it back.
2. **Approved and denied are words for a person.** What the helper decides is marked "auto", with a reason of a few words. In the data, `reviewed` is `"auto"` and `why` holds the reason. Such a decision is done: nobody has to confirm it, and a person can overrule it.
3. **It denies only obvious nonsense or mistakes,** such as Water + Fire = Lava. Dull or far-fetched is left to a person.
4. **Auto-denied recipes are kept aside** in `auto-denied.json` so that a person can see and restore them. The record does not stop an idea from coming back, and it goes when the pair gets a recipe.
5. **Code has the last word.** These stay with a person whatever the model says: pairs with more than one idea or a suggestion, a denial that would remove an element, a denial without a reason, and an approval past the soft limit.
6. **The soft limit is 100 divided by the depth:** none for the starting elements, 100 recipes at depth 1, 50 at depth 2, 10 at depth 10. It only stops the helper. A person can approve more.
7. **A list is not trusted.** An entry that is missing, double, unknown, not filled in, or that no longer matches the game changes nothing, and is exported again.

8. **The admin picks the model, and only that one is asked.** There is no fallback, so the decisions of one list have one source and no other model costs money. A question holds up to 50 recipes. When one fails or is stopped, the answers before it are kept. These questions do not count for `JUDGE_DAILY_LIMIT`, because each one is started by hand.
9. **What it was unsure about can go through it again,** usually with a stronger model that thinks longer. `REVIEW_MODELS` lists models that are only offered here. The prompt and the question are the same as in the first pass, and nothing tells the model that there was one, so an earlier opinion cannot steer it. `looks` in the data counts the passes, and the recipes with the fewest come first.

## Consequences

- Recipes that the helper left alone show what it said, and are only exported again when the admin picks "Marked unsure".
- Auto-approved recipes no longer wait in the review menu, but are listed in the helper.
- On the day of this decision three elements were past the limit: Fear (18 of 10), Restaurant (12 of 10), and Trophy (11 of 10).
- The depth comes from the first recipe of an element, so the limit can shift a little when that one goes.
- While a model is asked, closing the review menu does not load the game again, because that would lose the answers. It happens the next time that the menu closes.

## Alternatives considered

- **Denying dull recipes too:** taste is for a person, and models do not agree on it.
- **A hard limit:** it would refuse a good idea because of its number.
- **Removing auto-denied recipes at once:** a mistake of the model would go unseen.
