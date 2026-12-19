---
name: refactorer
description: Refactor the impyar backend (the worker server: src/ → one bundle) without changing behaviour — feature folders instead of one big file, no patch layers (functions re-assigned to wrap earlier ones), no dead or duplicate code — proven by a byte-identical build (structure step) and by replaying the same requests on the old and new server and comparing every response and the final database (layer step), plus the 90 regression tests. Use for any cleanup, restructuring or "remove patches" work in the backend; for the page use the refactorer skill in yazd-frontend.
---

# Refactorer — backend (impyar)

Goal of the owner: readable server code in feature folders, no patch layers, **no change in behaviour**: same response for every request,
same rows written, same order of side effects, same error handling, same database schema. Money amounts must never change;
data must never be lost. Any doubt about money or data → keep the old code.

## Layout (after the refactor)
- `src/server/<feature>/…` (core, auth, plans, finance, surgery, prosthesis, lab, inventory, appointments, archive,
  reports, backup) + `src/server/order.json` (the order the parts are joined in) → `node tools/build-server.mjs` joins them into the
  server part of the bundle; `--check` must say `same`. `scripts/build-bundle.mjs` builds the full bundle as before.
- Tests in `tests/<feature>/`, harness in `tests/harness/`. Old patch history and one-time tools are in `trash/` (unused, to be deleted).
- File names: kebab-case, say what the file does, no ticket ids or run numbers (the order is only in `order.json`).

## Traps (check every merge)
- The server is one module scope: a later block re-assigns `fn = function(){… _fn.apply(this, arguments) …}`. Merging must keep
  `this`, arguments, return values, `await`, early returns (an added part may also run when the base returns early), try/catch
  (what is swallowed stays swallowed) and the order of database writes.
- Route maps (`STAFF_ACTIONS.x = 1`, `arc6Route` and friends) and role checks: never widen access.
- Tables: only `CREATE TABLE IF NOT EXISTS` / `ADD COLUMN` (idempotent); never drop, rename or rewrite data.
- `once(sendId)` / idempotency, `fx4PaySet` undo, events history: keep exactly.

## Safety net
1. **Structure step**: the joined server code must be byte-identical to the old `src/server.js` → the bundle md5 is unchanged.
   Nothing else is needed for a pure move.
2. **Layer step** (`scripts/be-safety/`): record the request stream of the regression tests and of the screenshot run
   (`API_TRACE_DIR`, `scripts/fe-safety/snap.mjs`), replay it in order against the old bundle and the new bundle, each on a copy of
   the same seed database with the same fixed clock and ids; compare every response (normalised ids/timestamps) and dump-compare
   the final databases table by table (row counts, sums of money columns, full rows). Any difference blocks.
3. 89 regression tests on old and new the same day (`node scripts/reg-all.mjs`), same failing set (Windows: e2e10-m36, lab-redelivery-handover.test.mjs,
   paper-file-credit.test.mjs, paper-file-second-fixture.ui.test.mjs; department-outsourcing.ui.test.mjs and stuck-patient-tasks.test.mjs flaky).

## Method
- Branch (e.g. `be2`); nothing reaches main/staging until the owner says so.
- Structure step first (mechanical split by section headers, scored by feature; review by eye; byte-identical).
- Layer step per feature, then cross-feature chains one group at a time; every step = author agent + 3 independent skeptics
  (line by line; scope/order; MONEY + DATA) → fixer (revert on any money/data doubt) → `node --check` → replay compare → commit.
- Full net at the end, fix every difference, report to the owner, docs (SPEC, docs-line, CLAUDE.md, backup).
- Release only with the `deployer` skill.
