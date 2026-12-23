# ForeverCraft — Testing Strategy

Version: 1 (draft) · Last updated: 2026-12-23 · Related: BUILDSPEC §8–10, SAVE_FORMAT.md §12, TASKLIST gate

Two suites. The **quick** suite is a smoke test: it proves the build starts and the core paths work. The **full** suite covers depth: edge cases, concurrency, migrations, and both targets. Neither suite is meant to be exhaustive.

Tools:

1. **Node's built-in test runner** (`node --test`) for unit and integration tests. No extra dependency.
2. **Playwright** for browser and Electron end-to-end tests. It can drive both the Chromium-based browser and Electron.
3. **@axe-core/playwright** for automated accessibility checks.
4. **In-memory SQLite** (`:memory:`) for registry tests, so tests need no server or disk.
5. **Fixtures** in `test/fixtures/`: sample saves for every schema, sample item and recipe sets, and prompt-injection strings.

---

## 1. Quick suite (`npm run test:quick`)

Runs on every push. Target: under 5 minutes on CI.

1. **QS-1 Lint and format.** `npm run lint` and `npm run format:check` pass.
2. **QS-2 Core unit tests.** All of `test/core/` runs. Covers `combine` (order-independent), `pairKey`, inventory immutability, and seeded RNG determinism.
3. **QS-3 Save round trip.** Encode then decode a fixture save. The result equals the input. Flipping one byte of the ciphertext fails.
4. **QS-4 Host boots.** The server starts, `GET /` returns 200 with the CSP header, and `GET /api/health` returns 200 with a version.
5. **QS-5 Combine over HTTP.** `POST /api/combine` with a known pair returns the authored result. An unknown pair returns `{ result: null }`.
6. **QS-6 Browser smoke.** Chromium loads the page, the starting inventory renders, one valid drag produces its result, and one invalid drag snaps back.
7. **QS-7 Desktop smoke.** The Electron app launches, loads the same page, and shows the starting inventory. `window.ipcRenderer` is undefined.

Pass rule: all seven pass. Any failure blocks the push.

---

## 2. Full suite (`npm run test:full`)

Runs on pull requests to `main`, nightly on `main`, and before every release. Target: under 25 minutes on CI, with the browser and desktop tests running in parallel.

### 2.1 Core and data

1. **QF-1 Combine properties.** For random pairs from the item set, `combine(a, b)` equals `combine(b, a)`. A recipe with an unknown id throws at load.
2. **QF-2 Data validation.** Duplicate ids, missing fields, unknown tags, and recipes that reference missing items each fail with a clear error. Valid data loads.
3. **QF-3 RNG.** The same seed gives the same first 1,000 values. Different seeds give different sequences.

### 2.2 Save format

4. **QF-4 Fixture migration.** Each checked-in sample save loads and migrates to the current schema. The migrated result matches the expected fixture.
5. **QF-5 Envelope rules.** Wrong magic, a truncated input, an oversize input (over 2 MB), and a non-UTF-8 payload are each rejected with the right message.
6. **QF-6 Newer schema refused.** A save with a higher schema is refused with the update-required message, and nothing is written.
7. **QF-7 Optional fields.** A save with extra unknown keys, and items with `aliases` or `introduced`, loads without a migration.
8. **QF-8 Envelope fuzz.** 1,000 random mutations of a valid envelope either decode or fail cleanly. None throws an uncaught error or hangs.
9. **QF-9 Write safety.** A simulated quota failure leaves `fc.save` and `fc.save.bak` intact. A failed read-back aborts the write.
10. **QF-10 Backup naming.** Backup and export file names match `^(backup_)?[0-9]{2}[A-Z]{3}-[0-9]{4}_[0-9]{2}[A-Z]{3}-[0-9]{4}\.fc(backup)?$`, using the names from the fixtures.

### 2.3 Server and resolution

11. **QF-11 Host security.** CSP blocks inline scripts. Requests for paths outside the static folders return 404. Bodies over the size limit are rejected with 413.
12. **QF-12 Concurrency.** Twenty parallel requests for one new pair trigger exactly one judge call and return the same stored item.
13. **QF-13 Rejections cached.** A rejected pair is never judged twice.
14. **QF-14 Failures not cached.** A judge timeout returns no result and writes nothing to the registry. A retry can succeed.
15. **QF-15 Budget and rate limits.** The per-player limit and the daily cap stop judge calls. Lookups still work after the cap is reached.
16. **QF-16 Prompt-injection inputs.** Item names containing instructions, markup, or oversized text are rejected or sanitised by the validator. The judge input treats names as data (checked by inspecting the built prompt).
17. **QF-17 AI status.** Three failures within 60 seconds mark L3 red. One success returns it to green. A configured fallback marks L3 yellow.
18. **QF-18 Version comparison.** `0.10.00` is greater than `0.9.99`. `1.2.34a` against `1.2.35b` reports the same numeric state but a different save letter, which routes to a save conflict, not an update alert.

### 2.4 Browser end-to-end (Chromium, Firefox, WebKit)

19. **QF-19 Crafting flow.** A valid drag consumes inputs and adds the output. An invalid drag shows the red border and snaps back. A rate-limited drag shows the yellow border.
20. **QF-20 Keyboard drawer.** Typing opens the drawer and filters items. Enter adds the selected item to the workspace. Escape closes it. Mouse-only play still works.
21. **QF-21 Reload.** Workspace positions, inventory, preferences, and streak survive a reload.
22. **QF-22 Export and import.** Export produces a file with the right name pattern. Importing it into a fresh profile restores the same state.
23. **QF-23 Migration prompt.** Loading an older fixture shows the alert, offers a backup download, and goes into the game only after Migrate.
24. **QF-24 Newer save.** Loading a newer fixture shows the update-required alert and does not change the stored save.
25. **QF-25 Connection lights.** With the server stopped, L1 and L2 turn red within 20 seconds and the (i) popup shows the state. Restarting turns them back to green.
26. **QF-26 Info popup.** The popup shows client, server, and latest versions. It opens and closes with keyboard only.
27. **QF-27 Accessibility.** An axe scan of the main screen and the popup reports no serious or critical violations. With reduced motion set, the update icon does not pulse.

### 2.5 Desktop end-to-end (Electron, Ubuntu; Windows and macOS on release candidates)

28. **QF-28 Security settings.** `contextIsolation` is true, `nodeIntegration` is false, `sandbox` is true. `openExternal` rejects URLs not on the allow-list.
29. **QF-29 Desktop save.** Save and load go through the user data folder, and the file name matches the naming rule.
30. **QF-30 Update alert.** With a mocked `/api/version` reporting a newer build, the download icon with the blue dot appears. It stays until the mock reports the same version.
31. **QF-31 Migration on first launch.** Launching with an older save shows the backup prompt, writes the backup on confirm, and migrates.
32. **QF-32 Cross-target.** A save exported from the browser build imports into the desktop build, and the reverse. Both produce the same state.

### 2.6 Performance and load

33. **QF-33 Drag frame budget.** With 500 stacks on the workspace, the median frame time during a drag stays under 16 ms in Chromium.
34. **QF-34 Resolver load.** 50 requests per second for cached pairs keep p95 latency under 200 ms on the test host. Load tests for generation come later, with Phase 4.

---

### 2.7 Judge and identity

35. **QF-35 Same name, separate recipes.** Two items named "Rock" keep separate recipes. `rock + fire` gives lava, and `rock + guitar` gives Rock&Roll.
36. **QF-36 Reuse is stored.** A reused result is stored as a recipe with `reused_item: true`. A repeated request for the same pair makes no judge call.
37. **QF-37 Retrieval limits.** `get_recipes_for` never returns more than its limit, always reports the total number of matches, and ranks partner-tag matches first.
38. **QF-38 Tool budget.** A judge request that makes a fourth tool call is refused and returns no result.
39. **QF-39 Low confidence.** A judge decision at low confidence creates a flagged new item and never reuses an existing one.

---

## 3. When each suite runs

| Event                          | Quick | Full        |
| ------------------------------ | ----- | ----------- |
| Every push                     | Yes   | No          |
| Pull request to `main`         | Yes   | Yes (Ubuntu, Chromium, Electron) |
| Nightly on `main`              | Yes   | Yes, all browsers and desktop platforms |
| Before closing a deliverable   | Yes   | Yes, at least the tests touched by the deliverable |
| Release candidate              | Yes   | Yes, all platforms          |

TASKLIST gate mapping: G2 means quick passes. Full passes for the deliverable's tests before the job closes.

---

## 4. Rules

1. **A feature is not done until its tests exist.** A new deliverable adds its tests to the full suite and adds a quick check only if it's a core path.
2. **No skipped tests on `main`.** A skip needs a linked issue and an expiry date no more than 14 days away.
3. **Flaky tests** are quarantined within one day and fixed or removed within 7 days. A quarantined test still runs and reports, but doesn't block.
4. **Fixtures are checked in.** A new schema adds a fixture in the same change as the migration.
5. **Each test checks one behaviour** and names it in plain words, so a failure reads as a sentence.
6. **Test data never contains real player data**, and never real API keys.

---

## 5. Deliberately not included

1. Pixel-by-pixel visual regression. Too costly for the value at this size.
2. Mutation testing and property-based fuzzing beyond the envelope parser.
3. Load tests for AI generation until Phase 4 is live.
4. Manual parity checklists. QF-19 to QF-32 cover them.

---

## 6. Scripts (to add in P0.1 or P0.2)

| Script                | Runs                                    |
| --------------------- | --------------------------------------- |
| `npm run test:quick`  | QS-1 to QS-7                            |
| `npm run test:full`   | QF-1 to QF-34                           |
| `npm run test:core`   | Unit tests only, for fast local loops   |
| `npm run test:e2e`    | Browser and Electron end-to-end only    |

---

## 7. Runner logic

Every test name starts with its ID, for example `QS-3 save round trip` or `QF-35 same name, separate recipes`. Suites select tests by that prefix, not by file location. Node tests and Playwright tests use the same prefixes.

Package scripts (added in P0.1 or P0.2):

```json
"scripts": {
  "test:quick": "node --test --test-name-pattern=\"^QS-\" && playwright test --grep \"^QS-\"",
  "test:full": "node --test && playwright test",
  "test:core": "node --test \"test/core/**/*.test.js\"",
  "test:e2e": "playwright test"
}
```

Rules:

1. `test:quick` stops at the first failing command, so a failing unit test never hides a failing browser test.
2. Quick selects only QS tests. Playwright's projects (Chromium, Firefox, WebKit, Electron) are configured in `playwright.config.js`, and `test:full` runs all of them.
3. A test that needs a fixture names it in its ID line, so a missing fixture fails with a clear message.
4. Node version: Node 22 LTS is the minimum for the project. Globs in `node --test` work on it.
