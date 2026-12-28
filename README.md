# ForeverCraft

A drag-and-drop crafting game.

Combine Earth, Fire, Water, and Air to find 13 more items. In Normal mode everything you find is unlimited. In Hardcore only the four starting elements are. The game runs in the browser and saves there.

## Run it

Needs Node.js 22 or newer. There is nothing to install to play:

```
npm start
```

Then open http://localhost:3000.

## Test it

```
npm install
npx playwright install --with-deps chromium
npm test
```

## Add content

Items are in `src/data/items/starter.json` and recipes in `src/data/recipes/starter.json`. Recipe inputs must be in alphabetical order. The game checks the data when it loads, and `npm run test:core` checks that every item can still be found.

## Where things are

- `docs/BUILDSPEC.md`: what the game does and how it is built
- `docs/ROADMAP.md`: what is done and what comes next
- `docs/TASKLIST.md`: the active job
- `docs/decisions/`: why things are the way they are
