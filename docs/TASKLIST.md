# ForeverCraft — Task List

Active job: **P1.7 Close the slice** · Last updated: 2026-12-28

Status key: `[ ]` todo · `[~]` in progress · `[x]` done · `(blocked: …)` waiting on something.

This file holds only the active job. It is emptied at close-out (see Close-out below).

---

## Job

- Roadmap item: P1.7 (see ROADMAP.md)
- Goal: P0.1 to P1.6 are built but were never pushed or checked by CI. Prove them, then close them together.
- Exit criteria: CI is green on `main` and the game works in Firefox.

## Tasks

- [ ] **P0-05 CI workflow** (blocked: needs a push with GitHub credentials)
  - `.github/workflows/ci.yml` runs the quick suite, including browser tests.
  - Acceptance: a green run on `main`.
- [ ] **P1-04 Firefox check**
  - Add a Firefox project to `playwright.config.js` and to CI, and fix what fails.
  - Acceptance: QS-5 passes in Chromium and Firefox.
- [x] **P1-05 Decide D-15: finite or unlimited base elements**
  - Decided and built: ADR 0007.
- [ ] **P1-06 Playtest**
  - Two or three people play to 17 / 17 without help, in both modes. Note where they get stuck.
- [ ] **P1-07 Confirm the ADRs**
  - ADRs 0001 to 0006 are all still Proposed. Accept or change 0001, 0002, and 0006, which the slice already relies on.

## Verification gate

- [ ] **G1** Every task above is `[x]`.
- [ ] **G2** `npm install` and `npm run test:quick` pass on a clean clone.
- [ ] **G3** CI is green.
- [ ] **G4** Acceptance criteria above are met.
- [ ] **G5** BUILDSPEC and other docs are updated for any structural change.
- [ ] **G6** A CHANGELOG entry is drafted under Unreleased.

## Close-out

1. Move any new decisions into `docs/decisions/` as ADRs.
2. Write the CHANGELOG entry: a summary and the commit hashes for the job.
3. Set P0.1 to P1.7 to Done in ROADMAP.md and make the next deliverable Active.
4. Replace this file's content with the next job's goal, tasks, and gate.
5. Clear the log below.

## Log

- 2026-12-23: P0.1 to P1.3 built on `main`. Push blocked by missing GitHub credentials.
- 2026-12-28: P1.4 to P1.6 built. D-15 decided. All local tests pass.
