# 0013. One fallback list across providers, and a check of the keys

Status: Proposed
Date: 2027-01-01
Changes: 0011, decisions 7 and 8 (one provider, and no switch to another)

## Context

The judge could only fall back to other models of one provider. When a provider's quota was used up or its key was refused, the game had no AI, even with a working key for another. Nothing told the player why.

## Decision

1. **One list sets the order.** `JUDGE_FALLBACK` is a list of `provider/model`, and it can mix providers. It replaces `JUDGE_PROVIDER` and `JUDGE_MODEL`. The judge stays off, with a message, when only the old settings are there. The default starts with mid-range paid models, a different provider each time, so that trouble at one provider costs one step. Cheap models follow, and free ones come last. `.env.example` has the same order, and others to swap in: free only, cheapest, strongest, mostly one provider, and everything through OpenRouter.
2. **What moves on.** A model that is gone, full, down, or slow is followed by the next in the list. So is a refusal or an answer that stops halfway. A refused key, or no credit, skips the provider's neighbours in the list. A refusal by the safety filter also moves on, so Claude's own fallback setting is not used any more. An answer that breaks the rules goes back with a note instead (ADR 0012).
3. **OpenRouter gets its neighbours together,** up to three in one request, which is its limit. Free and paid models are never in one request, because without credits it would refuse them all.
4. **Each model gets `JUDGE_TIMEOUT` seconds** (12 by default). Free models get at least 30, because they are slow. A model that is too slow, overloaded, or not reachable is then skipped for five minutes, so that only one pair waits for it. When only such models are left, they are asked anyway.
5. **Keys and models are checked at startup.** Every provider has an address for this that is free and uses no quota. A key that is refused, or a model that does not exist, is skipped until the server stops. A key that is refused later on is skipped from then on. A check that fails for another reason, such as a timeout, proves nothing, so the provider stays in. The first question waits for the check, which takes at most five seconds.
6. **Three lights show it** (FR-7): the network, the server, and the AI. Each has its own sign and words next to its colour. The AI light is green for the first choice that has a key, half yellow for a fallback, and red when nobody answers or the day's limit is reached. The info window names the model and what was skipped, and why. It never shows a key, or what a provider said.

7. **A model at its limit rests for six hours.** That is when its quota for the day is used up, or the account has no credit. When all of them rest, nothing is sent, and a pair with no recipe simply does not combine. Only the AI light says why, and from when it is tried again. The first new pair after that is the test, and so is the first one after a restart. Being full for a moment, or a limit for each minute, does not count: that is the five minutes of decision 4. `JUDGE_DAILY_LIMIT` behaves the same way, until midnight UTC.

The network light uses what the browser reports. FR-7 asks for a request to a public address, but the security policy of the page only allows its own server.

## Consequences

- A question costs about 1 to 2 cents with the default order, or up to 4 dollars a day at the default limit of 200. That is an estimate from about 4,600 tokens in and 500 out, without the extra requests of ADR 0012.
- A long list of slow models means a long wait the first time: up to 12 seconds for each, or 30 for free ones.
- A new or repaired key needs a restart.
- `JUDGE_DAILY_LIMIT` counts questions to the list, not each model in it.
- A restricted key that may not read the list of models is kept, because it may still answer.
- New credit, or a quota that is renewed sooner, is only noticed after the six hours or a restart.
- Limits are told from errors by their wording, which providers can change. An unknown 429 counts as a limit.

## Alternatives considered

- **A test question every six hours:** it uses up quota or money when nobody is playing.
- **A list of providers, each with its own list of models:** more settings, and it cannot put one provider's cheap model after another's.
- **Checking with a real question:** it costs money or quota at every start.
