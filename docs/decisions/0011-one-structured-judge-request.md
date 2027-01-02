# 0011. One structured AI request for each new pair

Status: Proposed
Date: 2026-12-30
Supersedes: 0003, decisions 1 to 5
Changed by: 0012 (up to three requests) and 0013 (one list of models across providers)

## Context

When a player combines a pair with no recipe, an AI judge decides the result. ADR 0003 let it look things up with up to three tool calls. Each call is another round trip that sends the context again, and the judge may skip a lookup it needed. The result has to be read by code, so it needs a fixed form.

## Decision

1. **One request, no tools.** Code gathers what the judge needs: the item list with tags, the two items, and up to 40 of the closest known recipes, by the likeness from ADR 0010.
2. **The rules are a file,** `scripts/judge/rules.md`. The rules and the item list come first in every request so they can be cached.
3. **The answer has a fixed format** (structured output): a reason, and one of `existing` with an id, `new` with a name, an emoji, and tags, or `nothing`. The current models refuse a forced tool call, and the format gives the same guarantee.
4. **Code checks what the format cannot.** The id must exist, the name must be short and plain, there must be one emoji and one to three tags already in use. `source` is never allowed, because it makes an item unlimited. A new item with the name of an existing one counts as that item. A result that the judge itself rated weak is sent back, and nothing is saved when it insists.
5. **Answers go through `addBatch`,** like any other idea. They are playable at once, marked `generated`, and wait for review. Approving keeps them, and denying removes them with whatever needed them (ADR 0009).
6. **Known pairs never reach the model.** That includes pairs marked as making nothing.
7. **Four providers, one request.** `JUDGE_PROVIDER` picks Claude (the default), OpenAI, Gemini, or OpenRouter. Claude is asked through its own API. The others share the Chat Completions API, so one small adapter covers them. All get the same rules, question, and answer format, and the format only uses what every one of them supports.
8. **Each provider has its own API key,** from `.env` for now and from a secret once deployed. Keys stay on the server and never reach the client. There is no automatic switch to another provider, so a missing key is an error.
9. **Errors are not answers.** A timeout, a refusal, a cut-off, or an answer that breaks a rule saves nothing, and the pair can be tried again.

## Consequences

- An answer of `nothing` is saved in `no-result.json` and is not shown in the review menu.
- A denied pair is asked again, and may get the same answer.
- Adding an item changes the list, so the next request pays for the cached part again.
- Past a few thousand items the list should be cut to the closest matches.
- The free models were chosen on 2026-12-31. GLM 5.3 and Particle-1 come first because they are the cleverest, but an [independent test](https://www.teamday.ai/blog/best-free-ai-models-openrouter-2026) found them often full. Nemotron 3.5 Super VL is the safety net: it answered 38 of 38 requests correctly there, but scores low on general intelligence (13 on the [Artificial Analysis index](https://artificialanalysis.ai/models/nemotron-3-5-super-vl)). Which one answers changes from question to question. A small trial of four pairs agreed with the order: GLM answered all four with a good idea in 3 to 7 seconds, Particle-1 three, and Nemotron said "nothing" three times and timed out once.
- Free models have daily limits, may train on what is sent, and can disappear. The list in `.env.example` needs a check now and then.
- The server endpoint, the limits, and the waiting state in the game are in ADR 0012. Cloudflare Workers cannot write these files (ADR 0006), so a hosted version needs the registry.

## Alternatives considered

- **Lookup tools (ADR 0003):** more round trips and tokens for information that code can pick.
- **Free text, then parsing:** breaks whenever the wording changes.
- **A separate store for generated items:** a second path for review and pruning, with no benefit while the game runs locally.
