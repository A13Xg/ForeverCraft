# ForeverCraft — Testing Strategy (slice)

Version: 2 (slice) · Last updated: 2026-12-30 · Full strategy: `docs/later/TESTING_FULL.md`

The slice has one suite, the **quick** suite. It proves the build starts, the core rules work, and one browser path works. Tests are named with an ID prefix so the suite can select them.

Tools:

1. **Node's built-in test runner** (`node --test`) for unit and integration tests.
2. **Playwright** (Chromium only) for browser smoke tests.

Fixtures live in `test/fixtures/`.

---

## Quick suite (`npm run test:quick`)

Runs on every push and on pull requests. Target: under 3 minutes on CI.

1. **QS-1 Lint and format.** `npm run lint` and `npm run format:check` pass.
2. **QS-2 Core unit tests.** Covers `combine` (order-independent), `pairKey`, a craft uses one of each input and adds the output, a craft with too few counts fails and uses nothing, inventory immutability, unknown pairs return `null` or `unknown`, invalid data throws at load (duplicate ids, missing reference), every item can be reached from the sources, and the Normal and Hardcore count rules hold. Also covers review decisions, clashes, suggestions, batches, and the sweep.
3. **QS-3 Save round trip.** A fixture save loads, saves, and loads again to an equal object. Invalid JSON and an unknown schema each fall back to a new game.
4. **QS-4 Static server boots.** `scripts/serve.js` starts, `GET /` returns 200, a path outside `src/client`, `src/core`, and `src/data` returns 404, as does a malformed one, and `index.html` contains the CSP meta tag. The review endpoint is off by default, and in admin mode it saves, refuses bad requests, and undoes.
5. **QS-5 Browser smoke (Chromium).** The page loads, the starting dock renders, placing from the dock leaves the count unchanged, one valid craft produces its result, a Hardcore craft lowers the counts of limited inputs, one invalid drag snaps back and shows the red flash, and after a reload the inventory and workspace are unchanged. Also covers click to place, put away, search, sort, Discoveries, new game, keyboard play, tray sizing, the admin code, the review menu, clashes, and custom suggestions. The tests run through a stand-in for code-server's port proxy.

Pass rule: all five pass. Any failure blocks the push.

## Commands

| Script                | Runs                                 |
| --------------------- | ------------------------------------ |
| `npm run test:core`   | Unit tests in `test/core/`           |
| `npm run test:client` | Save tests in `test/client/` (QS-3) |
| `npm run test:server` | Server tests in `test/server/` (QS-4) |
| `npm run test:quick`  | QS-1 to QS-5                         |
| `npm run test:e2e`    | Playwright browser tests (QS-5)      |
| `npm test`            | `test:quick`                         |

Rules:

1. A feature is not done until its tests exist.
2. No skipped tests on `main`.
3. Each test checks one behaviour and names it in plain words, with its ID first, for example `QS-3 save round trip`.
4. Test data never contains real player data.
