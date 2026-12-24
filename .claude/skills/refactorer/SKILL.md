---
name: refactorer
description: Refactor the impyar backend (the worker server: src/ → one bundle) without changing behaviour — every statement in the file of its subject, true file names, first lines and comments, every name defined once, no dead or duplicate code — proven by an identical set of statements (moves) or by replaying the same requests on the old and new server and comparing every response and the final database (code changes), plus the regression tests. Use for any cleanup, restructuring or "remove patches" work in the backend; for the page use the refactorer skill in yazd-frontend.
---

# Refactorer — backend (impyar)

Goal of the owner: readable server code in feature folders, **no change in behaviour**: same response for every request,
same rows written, same order of side effects, same error handling, same database schema. Money amounts must never change;
data must never be lost. Any doubt about money or data → keep the old code.

## Layout
- `src/server/<feature>/…`: appointments, archive (paper files, file numbers, patient notes, full delete), auth, core (tables, kv, settings,
  request path, backup), finance, history (patient history, change log, undo), inventory, lab, plans, prosthesis, reports, surgery + `src/server/order.json` (the order the parts are joined in) → `node tools/build-server.mjs` joins them into the
  server part of the bundle; `--check` must say `same`. `scripts/build-bundle.mjs` builds the full bundle as before.
- Tests in `tests/<feature>/`, harness in `tests/harness/`. Old patch history and one-time tools are in `trash/` (unused, to be deleted).
- File names: kebab-case, say what the file does, no ticket ids or run numbers (the order is only in `order.json`). The first line of a file is one
  true sentence about the whole file (at most 110 characters; `node tools/structure-server.mjs` prints it in `docs/SERVER-STRUCTURE.md`).
- Every name is defined once and never re-assigned with a wrapper: `node tools/redef.mjs . --max 0`.
- A route: the function in its feature file, its name in the role tables of `core/roles-and-allowed-actions.js` (one literal per role, nothing is added
  elsewhere), a `case` in `core/request-dispatch.js` or an `if` in `routeFileAction` (`core/file-action-routing.js`).

## Traps (check every merge)
- The server is one module scope: `const` / `let` / `class` must come before the code that uses them while loading; functions may stand anywhere.
  The report tables (`INVENTORY_REPORTS.x = …`, `MANAGEMENT_REPORTS.x = …`) need their file after the one that defines the table.
- Merging or splitting a function must keep `this`, arguments, return values, `await`, early returns, try/catch (what is swallowed stays
  swallowed) and the order of database writes.
- Role tables and role checks: never widen access.
- Tables: only `CREATE TABLE IF NOT EXISTS` / `ADD COLUMN` (idempotent); never drop, rename or rewrite data.
- `once(sendId)` / idempotency, `fx4PaySet` undo, events history: keep exactly.

## Safety net
1. **Moves, renames of files, comments**: the set of top-level statements (comments left out) is identical before and after, and the joined file loads.
2. **Code changes** (`scripts/be-safety/`): record the request stream of the regression tests and of the screenshot run
   (`API_TRACE_DIR`, `scripts/fe-safety/snap.mjs`), replay it in order against the old bundle and the new bundle, each on a copy of
   the same seed database with the same fixed clock and ids; compare every response (normalised ids/timestamps) and dump-compare
   the final databases table by table (row counts, sums of money columns, full rows). Any difference blocks.
3. The regression tests on old and new the same day (`node scripts/reg-all.mjs`), same failing set (Windows: e2e10-m36, lab-redelivery-handover.test.mjs,
   paper-file-credit.test.mjs, paper-file-second-fixture.ui.test.mjs; department-outsourcing.ui.test.mjs and stuck-patient-tasks.test.mjs flaky).

## Method
- Branch (e.g. `be2`); nothing reaches main/staging until the owner says so.
- Moves first, code changes after, one group at a time; every code step = author agent + 3 independent skeptics
  (line by line; scope/order; MONEY + DATA) → fixer (revert on any money/data doubt) → `node --check` → replay compare → commit.
- Full net at the end, fix every difference, report to the owner, docs (SPEC, docs-line, CLAUDE.md, backup).
- Release only with the `deployer` skill.
