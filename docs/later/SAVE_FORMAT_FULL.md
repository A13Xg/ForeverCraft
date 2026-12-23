# ForeverCraft — Save Format

Version: 1 (draft) · Last updated: 2026-12-23 · Parent: BUILDSPEC §3 (platform abstraction)

## 1. Goals and non-goals

1. The save is **obfuscated and moderately encrypted**. Opening the file in a text editor shows nothing useful. Editing it requires finding and reusing the key from the shipped client.
2. The goal is average resistance to reverse engineering of the save file only. It is **not** a security boundary.
3. The save is **self-contained**. It carries every item definition it references, so it loads on any server and offline.
4. Saves are **portable**. The same file can be exported, imported, and moved between browser and desktop builds.
5. The format is **versioned**, so future changes can migrate old saves.

Non-goals:

1. Resisting a determined attacker who reads the client code. The key ships in the client, so anyone with the bundle can decrypt any save.
2. Preventing players from editing their own inventory. Editing is allowed. Authoritative data (First Discovery, registry) lives on the server and is not in the save.
3. Anti-cheat for achievements or streaks. These are self-reported.

## 2. Where saves live

| Target  | Primary storage                                   | Export / import                         |
| ------- | ------------------------------------------------- | --------------------------------------- |
| Web     | `localStorage` key `fc.save`                      | Download `<saveName>_<exportTime>.fc` file; import via file picker or paste |
| Desktop | `.fc` file via IPC in the user data folder        | Native save/open dialog, same `.fc` file |

Only one slot in Phase 1. Multiple slots are a later addition and do not change the envelope.

Backup key: `fc.save.bak` holds the previous good save (see §8). Migration backups are named `backup_<saveName>_<exportTime>.fcbackup` (see §7) and are kept until the player deletes them.

## 3. Envelope

A save file is text. The payload is binary before encoding.

```
offset  size  field
0       4     magic: ASCII "FCS1"  (identifies format and version)
4       16    salt   (random per save, used for key derivation)
20      12    iv     (random per save, AES-GCM nonce)
32      n     ciphertext + 16-byte GCM tag
```

The whole byte string is encoded as **base64url without padding**, so the file is one line and can be pasted.

### File container and naming

The save file is a small JSON document wrapping the envelope:

```json
{ "app": "ForeverCraft", "data": "FCS1…base64url…" }
```

The `data` value is the envelope from above, so the contents remain obfuscated and encrypted. The JSON wrapper lets the file be inspected and validated without decrypting it.

Names:

1. **`saveName`** is the save's name, set when the save is first created, in the format `DDMMM-HHMM` using local time and an uppercase three-letter month. Example: `22DEC-1430`. It is stored in the payload as `name`.
2. **Export time:** `<DDMMM-HHMM>` is the current local time at export, in the same format as `saveName`. It changes on every export.
3. **Save file:** `<saveName>_<exportTime>.fc`, for example `22DEC-1430_23DEC-0915.fc`. The name starts with the save name, so exports of one save sort together.
4. **Migration backup:** `backup_<saveName>_<exportTime>.fcbackup`, for example `backup_22DEC-1430_23DEC-0915.fcbackup`. Its contents are the save as it was before migration, in the same container.
5. **Collisions:** the export does not check for name clashes. If the operating system or browser finds a clash, it resolves it with its own rule.
6. The `.fc` extension is a name only. The file is still read through the envelope and schema checks.

The magic `FCS1` is the only cleartext. It changes only if the envelope or cipher changes, never when the payload schema changes. Payload schema is inside the encrypted payload (see §7).

## 4. Cryptography

| Parameter     | Value                                                    |
| ------------- | -------------------------------------------------------- |
| Cipher        | AES-256-GCM via `crypto.subtle` (available in browsers, Electron, and Node 22+) |
| KDF           | PBKDF2-SHA256, 100,000 iterations, salt from the envelope |
| Key material  | A constant embedded in the client build, split across two modules and stored with light encoding (XOR with a fixed byte string). This is obfuscation, not secrecy. |
| Salt / IV     | 16 and 12 bytes from `crypto.getRandomValues`, fresh per export |
| Integrity     | GCM tag. A modified file fails to decrypt. An attacker with the key can still re-encrypt. |

Why PBKDF2 and not a raw key: it costs an attacker a little per guess and is built into `crypto.subtle`. Keep the iteration count in one constant so it can change.

Key versioning: a new key or cipher means a new magic (`FCS2`). Old saves stay readable as long as the old key stays in the client.

## 5. Payload (schema 1)

The payload is UTF-8 JSON. Unknown keys are ignored on load, so older clients can read newer saves when only additive fields were added.

```json
{
  "schema": 1,
  "name": "22DEC-1430",
  "game": "1.2.34",
  "created": "2026-12-23T10:00:00Z",
  "saved": "2026-12-23T10:42:10Z",
  "player": { "id": "5f0c2d3e-8a1b-4c7e-9d2f-0a1b2c3d4e5f" },
  "defs": {
    "wood":   { "name": "Wood",   "emoji": "🪵", "tags": ["material"], "origin": "authored" },
    "gen-7a": { "name": "Lantern", "emoji": "🏮", "tags": ["tool"], "origin": "generated", "aliases": ["Lamp"], "introduced": "1.2.34" }
  },
  "inventory": { "wood": 4, "gen-7a": 1 },
  "workspace": {
    "items": [
      { "uid": "i1", "item": "wood", "x": 120.5, "y": 88.0, "z": 1 },
      { "uid": "i2", "item": "gen-7a", "x": 240.0, "y": 90.0, "z": 2 }
    ],
    "view": { "x": 0, "y": 0, "zoom": 1.0 }
  },
  "progress": {
    "achievements": ["first-craft", "first-discovery"],
    "quests": { "tutorial-1": { "state": "done" }, "lanterns": { "state": "active", "step": 2 } },
    "streak": { "current": 3, "best": 5, "last_date": "2026-12-23" },
    "stats": { "combines": 42, "lookups": 30, "first_discoveries": 1 }
  },
  "prefs": {
    "theme": "dark",
    "reducedMotion": false,
    "textSize": "normal",
    "sound": { "music": 0.6, "sfx": 0.8 },
    "showConnection": true
  }
}
```

Field notes:

1. **`defs`** holds a definition for every item id referenced in `inventory`, `workspace.items`, or `progress`. Authored items may be omitted from `defs` only if the loader can resolve them locally. Including them is safe and recommended for Phase 1.
2. **`inventory`** holds counts. **`workspace.items`** holds placed instances. A `uid` is unique within one save and is used for undo and drag identity.
3. **Positions** are in workspace units, not screen pixels, so layout survives window resizes. `z` is stacking order.
4. **`progress.streak.last_date`** is the player's local calendar date (`YYYY-MM-DD`). A streak counts consecutive local dates.
5. **`prefs`** holds only settings the player chose. Defaults come from code.
6. **`stats`** are self-reported counters. The authoritative First Discovery record stays in the server registry.
7. **`game`** is the build that last wrote the save. It is for support and display only. Compatibility is decided by `schema`.
8. **Optional item fields:** `aliases` (alternative names) and `introduced` (the build that first created the item). Adding optional fields does not change `schema`.

## 6. Load-time validation

Reject the whole save (with a plain-language message) if any of these fail:

1. Magic is not a known value.
2. Decryption or tag check fails.
3. `schema` is greater than the highest version the client supports. The message tells the player to update the game.
4. Payload is not valid UTF-8 JSON.
5. Size exceeds 2 MB before decryption (reject early).
6. Any counts are not non-negative integers.
7. `workspace.items` exceeds 5,000 entries.
8. An item id does not match `^[a-z0-9][a-z0-9-]{0,63}$`.
9. A referenced item id has no definition in `defs` and is not an authored id.

Clamp, do not reject:

1. Coordinates outside the workspace bounds are clamped to the nearest edge.
2. `zoom` is clamped to the allowed range.
3. Strings longer than their limit are truncated.
4. Unknown preference values fall back to defaults.

## 7. Versioning and migrations

1. **Schema is the source of truth.** The `schema` integer inside the encrypted payload decides compatibility. It is checked on every load and every import.
2. **Build letter is a label.** The save-format letter in the build label (BUILDSPEC §9) is derived from `schema`: 1 to 26 are `a` to `z`, 27 is `Aa`, 28 is `Ab`, up to 52 is `Az`, then `Ba`, and so on. It never resets.
3. **When schema changes.** Only when saves must be rewritten to be read correctly. Additive changes, such as optional fields with defaults, do not change `schema`. Readers ignore unknown keys and fill missing optional keys with defaults.
4. **Migration chain.** Migrations are pure functions `migrate_n_to_n+1(payload) → payload` in `src/core/save/migrate.js`. Loading runs them in order from the save's schema up to the current one.
5. **Loading rules:**
   1. Save schema equals the build's: load.
   2. Save schema is lower: migrate. The player is asked to back up first, and play is blocked until migration finishes (FR-9).
   3. Save schema is higher: refuse with an "update required" message. Nothing is changed.
6. **Backup before migration.** On web, the original save is offered as a `backup_<saveName>_<exportTime>.fcbackup` download, and a copy is kept in browser storage under that same name. On desktop, the backup is written to the user data folder under that name. Backups are never deleted automatically.
7. **Tests.** Every released schema has a sample save in `test/fixtures/saves/`. Migration tests load each sample and check the result against the current schema.

## 8. Write safety

Autosave runs on change, debounced to about one second, and on `pagehide` or `beforeunload`.

Each write:

1. Encrypt the new payload.
2. Decrypt the encrypted string again and compare the result to the payload. A mismatch aborts the write.
3. Copy the current `fc.save` to `fc.save.bak`.
4. Write the new string to `fc.save`.

If step 4 fails (for example, quota exceeded), the previous save is still in place and the Save Status panel shows an error.

## 9. Storage check and Save Status panel

A visible self-test, available from a Save Status panel in the settings menu. It runs these checks and shows pass or fail for each:

1. **Storage available.** Write and read back a sentinel value in `localStorage`. Fails in private modes or when storage is disabled.
2. **Storage quota.** Write a 1 MB test string and remove it. Fails on quota errors.
3. **Crypto available.** Encrypt and decrypt a test payload with `crypto.subtle`.
4. **Round trip.** Export the current game state to a `.fc` file and import it back. The imported state must equal the exported state.
5. **Last save.** Shows the time and size of the last successful autosave.
6. **Backup present.** Shows whether `fc.save.bak` exists.

Each check has a stable ID (SS-1 to SS-6) so tests and docs can refer to it.

Mark status in text, not colour alone, to match the accessibility rule in BUILDSPEC FR-7.

## 10. Item ids and conflicts on import

1. Item ids are copied as-is when the id is free locally.
2. If a generated id in the save already exists locally with a **different** name or origin, the import assigns a new local id and records the mapping in a `remap` table for that session.
3. Authored ids always refer to authored items. A save cannot override an authored definition. Such a `defs` entry is ignored and logged.
4. Importing a save never creates server registry entries. The registry is updated only by live play through the resolver.

## 11. Known limits

1. A player can edit inventory, achievements, streaks, or stats by changing the decrypted payload. Accepted.
2. A determined reverse engineer can extract the key from the client. Accepted, per the goal in §1.
3. A player can share a save file. This is accepted. Save sharing does not grant First Discovery credit, because that is server-side.
4. `localStorage` is origin-bound and about 5 MB. A large save may hit quota. The Save Status panel will show it.

## 12. Test plan

1. **Round trip.** Random payloads encode and decode to equal objects.
2. **Tamper.** Flipping any byte of the ciphertext fails the GCM tag check.
3. **Envelope.** Wrong magic, truncated input, and oversize input are rejected with the correct message.
4. **Validation.** Each rule in §6 has a failing fixture and a passing fixture.
5. **Migration.** Each checked-in fixture from every released schema loads and migrates to the current schema.
6. **Write safety.** Simulated quota failure leaves `fc.save` and `fc.save.bak` intact.
7. **Cross-target.** A save exported from the web build imports into the Electron build and vice versa (Playwright, see the testing strategy).
8. **Status panel.** SS-1 to SS-6 pass in the test environment and report failure when storage is disabled.
