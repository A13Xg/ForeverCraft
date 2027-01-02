# 0016. Effects and sound without files or libraries

Status: Proposed
Date: 2027-01-02

## Context

Combining is most of the game, so it should feel good every time. The effects must not slow the game down, hide what is on a tile, or bother players who want less motion. The project has no libraries in the browser and a strict content policy.

## Decision

1. **The game never waits.** The craft is done and saved first. The moving tiles are copies, and the new tile is there from the start but appears when they meet.
2. **Particles are drawn on two canvases:** light behind the tiles, and smoke, sparks, and confetti in front. They take their colours from the emoji involved. There are at most 900 at once, and nothing runs when there are none.
3. **Big moments stay rare.** A known craft is short and small. Smoke, rays, and confetti are for a new element, and most of it for one that nobody had before.
4. **Sound is made with Web Audio** from struck bars, air, and bubbles in one shared room, not from recordings. Each element has a fixed note from a pentatonic scale, so sounds that overlap stay in tune.
5. **Less motion means none of it.** Labels, outlines, and sound remain.

## Consequences

- There is nothing to load and no licence to keep track of.
- The timing of the sounds in `sounds.js` has to match `MEET` in `motion.js`.
- Emoji differ between systems, so the colours do too.

## Alternatives considered

- **An element in the page for each particle:** this was the first version. It gets slow above about a hundred, and cannot draw smoke well.
- **Recorded sounds:** richer, but they need files, licences, and a style of their own.
