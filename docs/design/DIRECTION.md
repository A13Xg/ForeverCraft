# UI direction: chosen

Status: decided · Last updated: 2026-12-28 · Prompt: `docs/design/stitch-prompt.md`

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

- Built from the Stitch export (`docs/design/stitch_element_crafting_sandbox_ui.zip`). Tokens are in `src/client/css/tokens.css`; the three fonts are self-hosted in `src/client/css/fonts/`.
- Not carried over from the prototype: the state-preview toolbar, the light variant, and the Smoke and Ash recipes. Lava, Rain, and Brick were added on 2026-12-28.
- Added beyond the export: search and sort in the dock, the Discoveries dialog, workspace buttons, the empty-workspace hint, and the end-state banner. They reuse the same tokens.
- The export's `components/` folder is referenced in its design note but was not in the zip. Components were built from the screen HTML instead.
