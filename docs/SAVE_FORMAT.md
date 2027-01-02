# ForeverCraft — Save Format (slice)

Version: 1 (slice) · Last updated: 2026-12-30 · Full spec: `docs/later/SAVE_FORMAT_FULL.md`

## 1. Scope

The slice saves the player's state in the browser only. The save is plain JSON in `localStorage`. The full design (encryption, `.fc` files, export and import, migration, write safety checks) is parked. Its decisions are kept in `docs/later/SAVE_FORMAT_FULL.md`.

## 2. Where the save lives

| Target | Storage                  |
| ------ | ------------------------ |
| Web    | `localStorage` key `fc.save` |

Other keys hold settings, not progress: `fc.ui` (element size and tray heights), `fc.admin` (whether the review menu is unlocked), `fc.sound` (volume), and `fc.progress` (whether the progress panel is open). Losing them does no harm.

## 3. Payload (schema 1)

```json
{
  "schema": 1,
  "mode": "hardcore",
  "saved": "2026-12-23T10:42:10Z",
  "inventory": { "earth": 1, "fire": 1, "water": 1, "air": 1, "mud": 9 },
  "fresh": ["mud"],
  "workspace": {
    "items": [
      { "uid": "i1", "item": "earth", "x": 120.5, "y": 88.0 },
      { "uid": "i2", "item": "air", "x": 240.0, "y": 90.0 }
    ],
    "view": { "x": 0, "y": 0 }
  }
}
```

Field notes:

1. `schema` is the compatibility check. Only an integer, starting at 1.
2. `mode` is `normal` or `hardcore`. Optional; a save without it loads as `normal`.
3. `inventory` is the dock: item ids mapped to counts. The count of an unlimited item is ignored; its key only marks it as discovered.
4. `workspace.items` holds placed items. `uid` is unique within one save. Positions are in workspace units, not pixels.
5. `workspace.view` is the pan position. Optional; defaults to 0, 0.
6. An item is discovered when its id is a key in `inventory`, even at count 0.
7. `fresh` lists the new items that the player has not used or looked at yet. They have a border. Optional; what is not a known id in it is ignored.
8. Item ids must match `^[a-z0-9][a-z0-9-]{0,63}$`.

## 4. Load rules

1. No save present: start a new game from the starter data (BUILDSPEC FR-6).
2. `schema` equals 1: load.
3. Any other `schema`, or invalid JSON: start a new game and log a warning. The bad value is copied to `fc.save.rejected` first, because the next save overwrites `fc.save`. No migration in the slice.
4. An item id with no definition in the starter data: drop that item and log a warning.

## 5. Write rule

Save on every change to inventory or workspace. A failed write is logged, shows a notice on screen, and does not block play.

## 6. Test plan (slice)

1. **Round trip (QS-3).** A fixture save loads, saves again, and loads to an equal object.
2. **Bad input.** Invalid JSON and an unknown schema each fall back to a new game (unit and browser tests).
3. **Unknown items.** They are dropped and the rest of the save is kept.
4. Fixture: `test/fixtures/saves/schema-1.json`.
