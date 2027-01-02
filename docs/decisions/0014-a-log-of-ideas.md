# 0014. A log of the judge's ideas, and paths back from them

Status: Proposed
Date: 2027-01-02

## Context

The judge thinks of up to three ideas for a pair and the game uses one. Computer + Santa makes Cookie, and Santa Tracker, which was just as good, was thrown away. Such an idea could have a better pair of its own, if the game had GPS.

## Decision

1. **Every idea is kept.** When a pair is settled, one line goes to `src/data/review/ideas.jsonl`: the pair, the kind of result and its output, the reason, the model, and each idea with its link, its fit (`strong`, `fair`, or `weak`), and the listed element it is, if any. Code checks that element, because models name ids that do not exist.
2. **The player still gets one result,** and nothing in the game reads the log. Only the Answers window in the admin menu shows it.
3. **Looking back is a command, not part of playing** (planned, not built). It takes the best unused ideas and first looks for a pair of existing elements. Only when none fits may it add elements in between.
4. **At most one element in between, to start.** Compass + Satellite = GPS and then GPS + Santa = Santa Tracker is allowed. A path that needs a second new element is dropped. This can grow when the results are good.
5. **Each step has to make sense on its own,** by the same four tests (ADR 0012). Code refuses loops and pairs that are taken. A path waits for review as one group, and is not playable before that.

## Consequences

- The ideas cost nothing extra, because the judge already gave them.
- The log only grows. It is in git with the other review files, and lines can be deleted freely.
- It says what the judge suggested, not what a reviewer decided. Denying an element leaves no mark here, and does not stop it from being suggested again.
- How well an idea fits is the word of the model that had it, and models do not judge alike. That is why the model is kept.

## Alternatives considered

- **Looking back while playing:** it costs more for each pair, and adds elements that nobody asked for.
- **Asking for one idea only:** comparing ideas is what finds the best one.
- **A list inside the content files:** they are rewritten whole for each pair, and the undo of the review menu would undo the log too.
