# Google Stitch prompt: slice UI inspiration

Status: draft · Last updated: 2026-12-23 · Source: BUILDSPEC §7 (FR-1 to FR-7), ROADMAP slice, `docs/later/research/COMBINATION_GAMES_REFERENCE.md`

Paste the block below into Google Stitch as one prompt.

```
Design a web game screen for a drag-and-drop crafting sandbox. Relaxed, playful, and tactile. Players drag elements onto each other to discover new ones. There is no fail state and nothing to lose, so the feel should be calm and curious, not competitive.

PLATFORM
Desktop web browser, 1440×900 first. Keep the layout simple enough to adapt to a narrower window later.

SCREEN: a single game board, nothing else on screen.

1. Workspace (most of the screen)
- A large, pannable canvas that feels effectively unbounded. Show a subtle dot grid or soft texture so the player can sense panning.
- Items sit on it as tiles. Each tile has a large emoji, a short name below, and a small count badge only when the item is in the dock.
- Show a small, quiet counter of items on the board, out of 100 (for example "42 / 100"). It should be informative, not alarming.

2. Dock (bottom edge or a slim side panel)
- A horizontal row or tray of the items the player holds. Each shows its emoji, name, and a count badge (for example "×10").
- Dragging from the dock places a copy on the board. The count does not change. Make this feel like taking a copy, not spending one.
- Add a visible but quiet hint that counts go down only when a craft is made.

3. Interaction states to design explicitly
- Drag in progress: the dragged tile is lifted with a soft shadow and slight scale-up. The potential drop target is highlighted gently.
- Successful craft: the two inputs merge into the output, with a brief sparkle or bloom. A short "New!" label marks a first discovery.
- Failed drop: the target shows a RED border that pulses on and off every 300 ms for 1 second total, and the dragged tile snaps back to its origin. Red is a warning, not an alarm. Do not add any other flashing.
- Reduced-motion variant: the same red border, static, with no pulse and no bounce.

4. Starting state
Four elements on the dock with counts of 10: Earth 🌍, Fire 🔥, Water 💧, Air 💨. Use these emoji as placeholder art. Art style is still open, so keep the tile style clean enough to swap for custom icons later.

5. Sample board state (to show the craft results)
Dust 🌫️ (from Earth + Air), Steam ♨️ (from Fire + Water), Mud 🟫 (from Earth + Water). Show one tile of each on the board.

ACCESSIBILITY
- Never rely on colour alone. The failed-drop state also needs a text or icon cue (for example a small "✕ Can't combine" label near the target).
- Keyboard focus rings must be clearly visible on every tile and the dock.
- Text contrast at least WCAG AA on both light and dark variants.

VISUAL DIRECTION
Produce three distinct directions so I can compare:
A) Warm and tactile: soft paper or stone textures, rounded tiles, earthy palette with a warm accent.
B) Clean and modern: flat tiles, generous whitespace, cool neutral palette, one bright accent colour.
C) Dreamy and playful: soft gradients, gentle glow, slightly whimsical shapes, pastel palette.

Each direction must include a dark-mode variant.

DO NOT SHOW
- Any menus, settings, achievements, quests, hints, timers, leaderboards, account or login UI, or save/export controls. These are not in this version.
- Any text about AI, generation, or servers.
- Ads, store badges, or branding. Use a neutral placeholder logo.

TONE
Friendly, quiet, and curious. Think of a sandbox you can leave open in a background tab. Prefer lots of breathing room around the workspace and minimal chrome.
```

## Notes

- Specs covered: dock counts that change only on a craft, the 100-item workspace cap, the 1-second red flash with 300 ms pulses, the reduced-motion fallback, and the starting elements and results.
- Research covered: the relaxed, low-clutter pace and immediate feedback that players praise, and the first-discovery credit. The prompt names no reference games, to avoid borrowing their look.
- Accessibility: colour is never the only signal (a text cue on failure), and every drag has a keyboard path.
- Once Stitch returns a direction, it can be turned into the client's HTML and CSS.
