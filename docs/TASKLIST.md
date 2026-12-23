# ForeverCraft — Task List

Active job: **P0.1 Repository, tooling, and CI** · Last updated: 2026-12-23

Status key: `[ ]` todo · `[~]` in progress · `[x]` done · `(blocked: …)` waiting on something.

This file holds only the active job. It is emptied at close-out (see Close-out below).
Drafts for later deliverables live in `docs/jobs/P0-backlog.md`.

---

## Job

- Roadmap item: P0.1 (see ROADMAP.md)
- Goal: a clean, linted, CI-checked repository that later jobs can build on.
- Exit criteria: `npm install` works on a clean clone, lint and format pass, and CI runs them on push and pull request.

## Tasks

- [x] **P0-01 Init project and package.json**
  - Create `package.json` with `"type": "module"`, `engines.node >= 22`, and the scripts listed in BUILDSPEC §9.
  - Acceptance: `npm install` succeeds on a clean clone.

- [x] **P0-02 Create folder scaffold**
  - Create the folders in BUILDSPEC §4, with `.gitkeep` where a folder is empty.
  - Acceptance: the tree matches BUILDSPEC §4 exactly.

- [x] **P0-03 .gitignore**
  - Ignore `node_modules/`, `dist/`, `out/`, `.DS_Store`, `*.log`, `.env`, and local save files, and the runtime `data/` folder.
  - Acceptance: `git status` is clean after `npm install`.

- [x] **P0-04 ESLint (flat config) and Prettier**
  - `eslint.config.js` with a `no-restricted-imports` rule that enforces the layer rules in BUILDSPEC §3.
  - `.prettierrc` with one style.
  - Acceptance: `npm run lint` and `npm run format:check` pass on the scaffold.

- [ ] **P0-05 CI workflow**
  - GitHub Actions: on push and pull request, run install, lint, and format check on Ubuntu with Node 22.
  - Acceptance: a green run on `main` after merge.
  - The test step is added in P0.2, when tests exist.

## Verification gate

- [ ] **G1** Every task above is `[x]` (P0-05 open: CI not yet run on GitHub).
- [x] **G2** `npm install`, `npm run lint`, and `npm run format:check` pass on a clean clone.
- [ ] **G3** CI is green on the pull request.
- [ ] **G4** Acceptance criteria above are met.
- [ ] **G5** BUILDSPEC and other docs are updated for any structural change.
- [ ] **G6** A CHANGELOG entry is drafted under Unreleased.

## Close-out

1. Move any new decisions into `docs/decisions/` as ADRs.
2. Write the CHANGELOG entry: a summary and the commit hashes for the job.
3. Set P0.1 to Done in ROADMAP.md and make the next deliverable Active.
4. Replace this file's content with the next job's goal, tasks, and gate, moved from `docs/jobs/` or written fresh.
5. Clear the log below.

## Log

- 2026-12-23: Job P0.1 activated. Phase 0 backlog moved to `docs/jobs/P0-backlog.md`.
- 2026-12-23: P0-01 to P0-04 done on `chore/p0-1-tooling`. G2 verified on a clean clone (npm ci, lint, format:check). Pushing to origin blocked by missing GitHub credentials.
