# UI direction: chosen

Status: decided · Last updated: 2026-12-23 · Prompt: `docs/design/stitch-prompt.md`

## Decision

Direction **B, clean and modern**, in its **dark-mode** variant. This is the visual direction for the slice's single game screen.

## Constraints from the chosen direction

- Flat tiles with clear edges. No textures.
- Generous whitespace around the workspace. Minimal chrome.
- Cool neutral background, with one bright accent colour. Use the accent only for the signal that matters: first-discovery "New!" and focus rings.
- Dark mode is the default. A light variant is not required for the slice.
- Failed-drop red stays a warning, not an alarm, and always comes with a text cue (BUILDSPEC FR-4, Accessibility in the prompt).
- Reduced motion: the red border is static, with no pulse.

## Still open

- Exact colour values, font, and tile size. Take these from the chosen Stitch screen, then record them here as design tokens before P1.1 styling.
- The Stitch output itself. Paste or attach it, and I'll map it to CSS.
