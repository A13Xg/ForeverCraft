# 0017. A daring tone for the AI

Status: Proposed
Date: 2027-01-02
Changes: 0011 (what the rules allow)

## Context

The rules for the judge kept every result fit for a children's game, and left out famous names. That made it pass over links that everybody sees, and answer with something pale or with nothing. The twist of this game is that it dares to make them.

## Decision

1. **Obvious links come first. Without a strong one, the judge looks for a joke, a pop culture reference, or a dark twist** before it answers `nothing`.
2. **A touchy subject is never a reason to refuse.** Airplane + Tower = 9/11 Attack is the example in the rules. Disasters, crime, religion, politics, and scandals are all allowed.
3. **The four tests stay.** A shocking idea without a link is as weak as any other, and `nothing` is still a normal answer, so no pair is pushed into a result.
4. **Famous characters, titles, brands, and public figures are allowed** for what they are widely known for.
5. **What stays out:** slurs, contempt for a group of people or for victims, sexually explicit results, made-up claims about real people, and private people.
6. **The review helper uses the same measure,** so that it does not deny what the judge was asked for.

## Consequences

- Names can have a slash, for 9/11 Attack.
- The game is no longer one for all ages. A public version needs an age notice, or a mode without these results.
- Famous names can belong to someone. That needs a check before the game is sold.
- Some models may refuse a dark pair. That counts as no answer, and the next model is asked.
- Pairs that already have an answer keep it.

## Alternatives considered

- **Daring results only in a second pass:** the first answer is the one that a player sees.
- **No limits at all:** contempt is not a twist, and a made-up claim about a real person can do harm.
