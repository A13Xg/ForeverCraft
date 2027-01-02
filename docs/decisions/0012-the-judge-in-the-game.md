# 0012. The judge in the game, and looking again

Status: Proposed
Date: 2026-12-31, decisions 2 to 5, 7, and 8 changed on 2027-01-02
Changes: 0011, decision 1 (one request) and what happens to an answer of `nothing`

## Context

ADR 0011 made a judge that runs from the command line. Players should meet it in the game. Its answers also need to be better: no obscure or senseless results, more original ones, and no second copy of an element that is already there under another name.

## Decision

1. **The game asks the server.** A pair with no recipe goes to `POST /judge`. The answer is saved through `addBatch`, so it is playable at once and waits for review. The server only offers this when it has an AI key, and `GET /judge/status` tells the game. Without it, the pair makes nothing, as before.
2. **The rules work in steps.** The judge thinks of up to three ideas from different directions, looks each one up in the list by meaning, tests them, and says how well each fits. The best fit wins. A tie goes to the listed element, and a new one has to fit clearly better.
3. **A good result passes four tests:** people know it (Known), both elements matter (Both), one short sentence explains it (Quick), and it can be combined again (Playable). If nothing passes, the answer is `nothing`. The rules used to ask for two more ideas first, and said that most pairs have an answer. In play that led to an answer for every pair.
4. **Code looks the answer up again.** Spelling, "the", and plurals are matched in code, and the pair becomes a recipe for the listed element. When only another name matches, as with Magma and Lava, the question goes back with what was found, because the two can also be different things. A name that only joins the inputs, or an answer that breaks a rule, goes back too. So does `nothing` when the judge rated an idea fair or strong, but only once, and it may say `nothing` again. That makes at most three requests.
5. **`nothing` is saved,** in `no-result.json`, so the two are marked as not combining for every player. The sweep still offers such a pair when a newer element could be its result (ADR 0010), and a recipe added for it takes the mark away.
6. **Limits.** One pair is one request, also when two players try it at once. The server stops at `JUDGE_DAILY_LIMIT` requests a day (200 by default), not counting fallbacks. With the judge on, the server only listens on this computer, because every request uses the owner's key.
7. **A slow model is not waited for.** OpenRouter moves on when a model is full or down, but not when it is slow. After `JUDGE_TIMEOUT` the rest of the list is asked (ADR 0013).
8. **The player sees it.** Both items pulse and fade, with a dashed outline and a label that runs through "Combining…", "Mixing…", "Testing…", and more. The words are only for show. A bar at the top, one for each pair, follows the real stages: the models stream their answers, and the server passes each stage on as a line of JSON in the reply to `POST /judge`. When another model is asked, the bar goes on from where it was. An item from the dock is shown beside the tile it was dropped on. Play goes on meanwhile. When there is no answer, both only get an amber border for a moment, without a message, and the pair can be tried again. When it is already known that nobody can answer, that happens at once and nothing is sent. A new element gets confetti and "First ever discovery", and has a dashed violet outline on the workspace and in the dock until it is used or looked at, and always in Discoveries.

## How the rules were tested

Two sizes of Claude model judged the same 32 pairs, once with the old rules and once with the new. Eight pairs were real recipes that had been taken out, and 24 were drawn at random. Another model graded the shuffled answers from 0 to 3 without knowing which rules they came from.

| Model    | Old rules | New rules | "Nothing", old and new |
| -------- | --------- | --------- | ---------------------- |
| Mid-size | 1.91      | 2.72      | 6 and 2                |
| Small    | 1.13      | 1.59      | 24 and 19              |

One grader and 32 pairs show a direction, not an exact size. Two small clarifications were added to the rules after this test. Asking the small model to look again after `nothing` changed none of its 19 answers, so the game does not do that.

## Consequences

- A free model takes about 15 to 25 seconds, and up to 90 when several are slow. When none answers, nothing is saved, and the player can try again.
- The outline in Discoveries stays after an element is approved, because its origin stays `generated`.
- The free OpenRouter quota (50 requests a day in this trial) runs out before the limit in 6. Then the free models rest (ADR 0013).
- The files on disk are still the store. A hosted game needs the registry (ADR 0006), and limits for each player.

## Alternatives considered

- **Lookup tools for the model:** the list is already in the request, and code finds the same names for less.
- **Refusing every name that is close to a listed one:** it would lose good elements, such as Harbor Seal next to Seal.
- **Remembering `nothing` only until the server stops:** this was the first version. It asked, and paid, for the same pair again after every restart.
