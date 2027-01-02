# 0020. A report of duplicates

Status: Proposed
Date: 2027-01-02

## Context

The AI, sweeps, and people all add elements, so the same thing can get in twice: Foot and Feet, Car and Cars, Fly and Flying. Each has its own recipes, and a player with one cannot use those of the other. Names that look alike can also be different things, such as Glass and Glasses.

## Decision

1. **`npm run duplicates` reports, and never changes a file.** A person decides what is the same.
2. **It lists pairs with the same name, another form of a word, nearly the same spelling, or another name in common.** `--loose` adds one different letter (House and Horse) and a name inside another (Egg and Fried Egg), which are mostly fine. `--ai` also asks the AI for things that mean the same.
3. **For each pair it shows both elements with their ids, and everything to remap if the one with fewer recipes became the other:** each recipe before and after, which of those clash, repeat another, or make one of their own items, the entries in the review files, and elements that nothing would make any more.
4. **It also reports elements that nothing makes, and broken names, icons, and tags.**
5. **The judge looks again when a new element is another form of a word that exists,** so fewer get in.

## Consequences

- The same false pairs come back in every report, because nothing is remembered.
- `ideas.jsonl` is a record of what was said, so it is not part of what has to be remapped.
- Saves hold element ids too. Joining two elements needs a way to remap those, or players lose the one that goes.

## Alternatives considered

- **Joining them in the script:** it touches many recipes and the saves of players at once, so a person should see the report first.
