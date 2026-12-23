# ForeverCraft — Save Format (slice)

Version: 1 (slice) · Last updated: 2026-12-23 · Full spec: `docs/later/SAVE_FORMAT_FULL.md`

## 1. Scope

The slice saves the player's state in the browser only. The save is plain JSON in `localStorage`. The full design (encryption, `.fc` files, export and import, migration, write safety checks) is parked. Its decisions are kept in `docs/later/SAVE_FORMAT_FULL.md`.

## 2. Where the save lives

| Target | Storage                  |
| ------ | ------------------------ |
| Web    | `localStorage` key `fc.save` |

## 3. Payload (schema 1)

```json
{
  "schema": 1,
  "saved": "2026-12-23T10:42:10Z",
  "inventory": { "earth": 9, "fire": 10, "water": 10, "air": 9 },
  "workspace": {
    "items": [
      { "uid": "i1", "item": "earth", "x": 120.5, "y": 88.0 },
      { "uid": "i2", "item": "air", "x": 240.0, "y": 90.0 }
    ]
  }
}
```

Field notes:

1. `schema` is the compatibility check. Only an integer, starting at 1.
2. `inventory` is the dock: item ids mapped to counts. Counts go down only when a craft uses them (BUILDSPEC FR-3).
3. `workspace.items` holds placed items. `uid` is unique within one save. Positions are in workspace units, not pixels.
4. Item ids must match `^[a-z0-9][a-z0-9-]{0,63}$`.

## 4. Load rules

1. No save present: start a new game from the starter data (BUILDSPEC FR-6).
2. `schema` equals 1: load.
3. Any other `schema`, or invalid JSON: start a new game and log a warning. The bad value is left in storage untouched, so it can be inspected. No migration in the slice.
4. An item id with no definition in the starter data: drop that item and log a warning.

## 5. Write rule

Save on every change to inventory or workspace. A failed write is logged and does not block play.

## 6. Test plan (slice)

1. **Round trip (QS-3).** A fixture save loads, saves again, and loads to an equal object.
2. **Bad input.** Invalid JSON and an unknown schema each fall back to a new game (unit tests).
3. Fixture: `test/fixtures/saves/schema-1.json`.
