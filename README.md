# ForeverCraft

A drag-and-drop crafting game.

Combine Earth, Fire, Water, and Air to find more than 300 other items. In Normal mode everything you find is unlimited. In Hardcore only the four starting elements are. The game runs in the browser and saves there.

## Run it

Needs Node.js 22 or newer. There is nothing to install to play:

```
npm start
```

Then open http://localhost:3000.

## Controls

- Drag an element onto another to combine them. Click one in the dock to place it.
- Start typing, or click the search box, to open the drawer and filter it. Enter places the first match. Escape closes the drawer and clears the filter.
- Double-click a tile to copy it, or hold Ctrl (or Cmd) and drag. In Hardcore the copy uses one more from your dock.
- Right-click a tile to remove it, or drop it on the dock.
- Drag the top edge of the dock to resize it. Press + and -, or use the buttons, to change the element size.

## Test it

```
npm install
npx playwright install --with-deps chromium
npm test
```

## Add content

1. **Find gaps.** `npm run gaps` lists pairs that probably deserve a recipe. Add `-- --newest 20` or `-- --for fox,den` to look at certain items, in both directions: what they could make, and what could make them.
   To see what exists, use `npm run items` instead of opening the data files, which are about nine times longer. It lists every item with its tags. Add `-- --for fox,den` for all the recipes of certain items, or `-- --recipes` for every recipe in the game.
2. **Write a batch.** Put your ideas in a JSON file, for example:

   ```json
   {
     "items": [{ "id": "den", "name": "Den", "emoji": "🕳️", "tags": ["place", "animal"] }],
     "recipes": [{ "inputs": ["forest", "fox"], "output": "den" }],
     "none": [["brick", "fox"]]
   }
   ```

   `none` lists pairs you looked at that should make nothing, so they stop coming up.

3. **Add it.** `npm run add -- batch.json` puts the recipes in the review queue. A pair that already makes something else becomes a choice.
4. **Review.** Run `npm run admin` instead of `npm start`. Open the info window (i), click the logo five times quickly, enter the code `debug`, and press Review. Settle the clashes, then approve or deny the rest. The auto-workflow shows them one at a time. If you want something else, type a word under Custom. Denied and unticked recipes are removed completely, and can be suggested again later.
5. **Look for duplicates.** `npm run duplicates` reports elements that may be the same thing, with their ids and every recipe that would have to be remapped. It changes nothing. `-- --loose` finds more, and `-- --ai` also asks the AI.
6. **Answer suggestions.** `npm run gaps` lists the custom words first. Add a recipe for the same pair to answer one: it replaces the old recipe and comes back for review.

Items are in `src/data/items/starter.json` and recipes in `src/data/recipes/starter.json`. Recipe inputs must be in alphabetical order. The game checks the data when it loads, and `npm run test:core` checks that every item can still be found.

### Let an AI help with the review

In the review menu, press **Helper**. Pick a model and press **Ask**: it uses your keys from `.env`, and shows the tokens it used. Or download or copy a list of recipes, give it to any AI chat (the instructions are inside), paste the answer back, and press **Check**. Both ways show what would happen. Nothing changes until you press **Apply**, and **Undo** takes it all back. The AI may approve what is clearly right and deny obvious nonsense. The rest stays for you, and you can overrule any of its decisions (ADR 0015).

### The AI judge

The judge decides what a pair with no recipe makes. Combine such a pair in the game, and both tiles show "Combining…", "Mixing…", and so on until the answer comes. A new element gets confetti, and a dashed violet outline until it is used or looked at in the dock. It can be played with at once, and waits in the review menu like any other idea. If the judge finds an element that exists already, the pair becomes a new recipe for it.

It needs an API key: copy `.env.example` to `.env` and fill in the key of each provider you use. The file also lists models with their prices. Claude also needs `npm install`. Git ignores `.env`. A variable that is already set wins over the file, so a deployment can use a secret instead. A question is one to three requests, which are paid except with a free model. The game asks at most `JUDGE_DAILY_LIMIT` times a day (200 by default), not counting fallbacks. With a key, `npm start` only listens on this computer, so that nobody else can use your key. Restart it after changing `.env`. Without a key, the game works as before.

The judge also runs from the command line:

```
npm run judge -- fox brick            # ask, and show the answer
npm run judge -- fox brick --save     # also add it to the game, waiting for review
npm run judge -- fox brick --prompt   # show what would be sent, without sending it
```

`JUDGE_FALLBACK` is one list of `provider/model`, in the order they are asked. It can mix `openrouter`, `anthropic`, `openai`, and `gemini`:

```
JUDGE_FALLBACK=["anthropic/claude-sonnet-5-6", "gemini/gemini-helium", "openrouter/z-ai/glm-5.3:free"]
```

`.env.example` holds ready-made orders. Put a `#` before the one in use, and remove it from another:

| Order                       | What it does                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------- |
| Balanced (the default)      | Mid-range paid models, a different provider each time, then cheap ones, then free ones |
| Free only                   | Four free choices on OpenRouter                                                        |
| Cheapest                    | Small paid models, then free ones                                                      |
| Strongest                   | The top model of each provider first                                                   |
| Mostly Claude/OpenAI/Gemini | Six models of one provider, two of others, then free ones                              |
| One key for everything      | All of them through OpenRouter                                                         |

**The default starts with paid models**, at about 1 to 2 cents for a question. Models without a key are skipped, and with only an OpenRouter key that leaves two paid ones before the free ones. Pick "Free only" to pay nothing. When a model is full, down, or slower than `JUDGE_TIMEOUT` seconds (12 by default, and at least 30 for free models), the next one is asked, and you pay the price of the one that answers. Free models can disappear, and may train on what you send.

Keys and models are checked at startup, for free. What is not valid is skipped until you restart. Three lights next to the (i) show the network, the server, and the AI: ● is good, ◐ is a fallback, ▲ is slow, and ✕ is down. A slow or overloaded model is skipped for five minutes, so only one pair waits for it. A model that has used up its quota or credit rests for six hours, or until you restart. When all of them rest, new pairs just do not combine, and the tiles get an amber border for a moment. Point at the AI light to see when it is tried again. The info window names the model that answers, and what was skipped and why.

The judge's rules are in `scripts/judge/rules.md`, and ADR 0012 says how they were tested. `JUDGE_EFFORT` changes how long it thinks (`low` by default), and not every model takes every level.

## Where things are

- `docs/BUILDSPEC.md`: what the game does and how it is built
- `docs/ROADMAP.md`: what is done and what comes next
- `docs/TASKLIST.md`: the active job
- `docs/TESTING.md`: what the tests cover
- `docs/SAVE_FORMAT.md`: what a save holds
- `docs/GLOSSARY.md`: what the words mean
- `docs/decisions/`: why things are the way they are
