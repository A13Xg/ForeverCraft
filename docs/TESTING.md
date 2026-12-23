# ForeverCraft — Testing Strategy (slice)

Version: 2 (slice) · Last updated: 2026-12-23 · Full strategy: `docs/later/TESTING_FULL.md`

The slice has one suite, the **quick** suite. It proves the build starts, the core rules work, and one browser path works. Tests are named with an ID prefix so the suite can select them.

Tools:

1. **Node's built-in test runner** (`node --test`) for unit and integration tests.
2. **Playwright** (Chromium only) for browser smoke tests.

Fixtures live in `test/fixtures/`.

---

## Quick suite (`npm run test:quick`)

Runs on every push and on pull requests. Target: under 3 minutes on CI.

1. **QS-1 Lint and format.** `npm run lint` and `npm run format:check` pass.
2. **QS-2 Core unit tests.** Covers `combine` (order-independent), `pairKey`, a craft uses one of each input and adds the output, a craft with too few counts fails and uses nothing, inventory immutability, unknown pairs return `null` or `unknown`, and invalid data throws at load (duplicate ids, missing reference).
3. **QS-3 Save round trip.** A fixture save loads, saves, and loads again to an equal object. Invalid JSON and an unknown schema each fall back to a new game.
4. **QS-4 Static server boots.** `scripts/serve.js` starts, `GET /` returns 200, a path outside `src/client` and `src/data` returns 404, and `index.html` contains the CSP meta tag.
5. **QS-5 Browser smoke (Chromium).** The page loads, the starting dock renders with counts, placing from the dock leaves the count unchanged, one valid craft produces its result and lowers the input counts by one, one invalid drag snaps back and shows the red flash, and after a reload the inventory and workspace are unchanged.

Pass rule: all five pass. Any failure blocks the push.

## Commands

| Script                | Runs                                 |
| --------------------- | ------------------------------------ |
| `npm run test:core`   | Unit tests in `test/core/`           |
| `npm run test:quick`  | QS-1 to QS-5                         |
| `npm run test:e2e`    | Playwright browser tests (QS-5)      |
| `npm test`            | `test:quick`                         |

Rules:

1. A feature is not done until its tests exist.
2. No skipped tests on `main`.
3. Each test checks one behaviour and names it in plain words, with its ID first, for example `QS-3 save round trip`.
4. Test data never contains real player data.
