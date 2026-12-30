# 0009. Reviewing new content in an admin menu

Status: Proposed
Date: 2026-12-30

## Context

New recipes are added in large batches, marked `"reviewed": false`. They need a fast way to be approved or denied, and the slice has no server beyond the local static one.

## Decision

1. Review state lives on the recipe, as `reviewed`. An item has no state of its own.
2. Denied recipes are removed from the data. So is every item that can no longer be made, with the recipes that used it. The menu warns about those first, and Undo puts them back.
3. Recipes waiting for review are playable.
4. `npm run admin` starts the local server with a review endpoint that writes to the item and recipe files. Nothing records what was denied (ADR 0010). The menu only shows when that endpoint is on. In this mode the server listens on this computer only.
5. `npm start` and a static deployment have no endpoint and no menu.
6. The menu is hidden until the player clicks the logo in the info window five times quickly and enters the code `debug`. The browser remembers it. The code is readable in the client source, so it hides the menu and does not secure it. Rule 4 is what protects the data.

## Consequences

- Denying an item can remove many others that depended on it.
- Undo covers the last 50 decisions while the server runs, and refuses if the files were edited since.
- Depth uses the first recipe that does not lead back to the item, because denying a recipe can leave the remaining ones in a loop.
- A saved game drops items that have been denied when it next loads.

## Alternatives considered

- **Keep decisions in the browser and export them:** rejected. It adds a manual step, and decisions could be lost.
- **Keep denied recipes in the file, marked:** built first, then replaced at the owner's request. The files would fill up with content that is not in the game.
