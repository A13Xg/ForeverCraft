# 0019. Making or replacing a recipe by hand

Status: Proposed
Date: 2027-01-02
Changes: 0010 (only a sweep could add recipes)

## Context

The review helper often says what is missing, such as cocoa in Coconut + Honey = Chocolate. The admin could only approve, deny, or leave a word for the next sweep. A better recipe may also need an element that does not exist, and that one has to be made from something too.

## Decision

1. **A pop-up takes Item 1 + Item 2 = Result by name.** It opens empty from "New recipe", or filled in from "Replace" at any recipe. When the helper named a better recipe, that one is filled in.
2. **A name that is in the game is used, also when it is another name of it.** Anything else is created.
3. **The AI describes each new element and finds pairs of existing elements that make each new ingredient.** Code only keeps pairs that are free, can be made, and do not use the result itself. It asks once more when none is left.
4. **The plan is shown before anything is saved:** what is new, how it is made, and what is replaced, breaks, or is lost. The icon and the pair can be changed there. Then the admin approves or aborts.
5. **The admin can choose the pair for a new ingredient first, as a connection recipe.** It has a pop-up of its own over the recipe in progress, takes only elements that are in the game, and refuses a pair that is taken. It becomes part of the same plan, and the AI is then not asked how to make that ingredient.
6. **Typing lists at most ten matching elements.** Picking one uses its id, so no similar name can be meant by mistake.
7. **Everything in a plan is saved at once, as approved,** and one undo takes it back. A plan where something could not be made is refused.
8. **Without an AI the plan is blank,** and the admin picks the icon and the pair.

What the helper decided can also be changed before it is applied, which counts as the decision of a person. Afterwards it can be acknowledged, which sets `seen` in the data and moves it to a folded list.

## Consequences

- The typed recipe takes its pair over from another result. The pairs for new ingredients never do.
- A new ingredient is always made from two existing elements, so a plan never grows into a chain.
- When the pair makes something else by the time of approval, because the AI answered a player, the plan is refused and has to be made again.
- Plans get a minute, and keep their own record of slow models, so they never put the judge of the players to rest.
- These questions do not count for `JUDGE_DAILY_LIMIT`, because each one is started by hand.
- Suggestions stay for what should wait for a sweep, and have a list to look at.

## Alternatives considered

- **Creating what the helper says is missing by itself:** its reasons are a few words, and often wrong.
- **Sending the new recipes to the review queue:** the admin has just looked at them.
