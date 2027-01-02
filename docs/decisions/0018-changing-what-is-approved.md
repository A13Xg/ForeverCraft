# 0018. Changing what is approved

Status: Proposed
Date: 2027-01-02
Changes: 0009 (an approval was final)

## Context

Most recipes are approved now, many of them by the review helper. Mistakes among them could only be fixed by hand in the data files. But players have these elements, and other recipes are built on them.

## Decision

1. **The admin menu has a second list with everything that is approved,** with a search by name, other name, and ingredient. It offers the same changes as the review: remove recipes, suggest another result, and change the icon.
2. **Each removal or suggestion first says what it does to players,** worked out from the data: which recipes break, and which elements players lose. It then needs a second click.
3. **The keys for approve and deny do nothing in this list,** so that one key cannot change what players have.
4. **Any element can get another icon,** also while it waits for review. `src/data/emoji.json` holds the emoji with their Unicode names for the search, and any other emoji can be pasted.
5. **Admin mode has a striped frame,** with a button to leave it, so that nobody is in it without noticing.

## Consequences

- A save that mentions a removed element loses only that element. The id of an element never changes here, so a new icon is safe.
- Undo works as in the review, until the server stops.
- A removed pair is free again, so the AI can be asked about it.
- The names cover emoji of one character. Flags and combined ones, such as professions, are found by pasting them.

## Alternatives considered

- **Sending approved recipes back to the review queue:** they would still be in the game, and the queue would lose its meaning.
- **An emoji library:** a dependency for a list of names.
