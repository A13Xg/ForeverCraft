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
5. **Answer suggestions.** `npm run gaps` lists the custom words first. Add a recipe for the same pair to answer one: it replaces the old recipe and comes back for review.

Items are in `src/data/items/starter.json` and recipes in `src/data/recipes/starter.json`. Recipe inputs must be in alphabetical order. The game checks the data when it loads, and `npm run test:core` checks that every item can still be found.

## Where things are

- `docs/BUILDSPEC.md`: what the game does and how it is built
- `docs/ROADMAP.md`: what is done and what comes next
- `docs/TASKLIST.md`: the active job
- `docs/TESTING.md`: what the tests cover
- `docs/SAVE_FORMAT.md`: what a save holds
- `docs/GLOSSARY.md`: what the words mean
- `docs/decisions/`: why things are the way they are
