# Changelog

## 2.1.0 — 2026-12-19 — folders and file names (no behaviour change)

- Every source file renamed to a readable kebab-case name that says what it does (no ticket ids, no run numbers); a few files moved to the feature folder that uses them; the run order stays only in the order list.
- Large files split at top-level section boundaries into files of the same feature (e.g. accounting, win-back, attendance out of the prosthesis file; lab pickers, centers, labels out of the lab cartable).
- Frontend: 501 functions with ticket-style names (l2Open, pr2Flag, fx2DpOpen …) renamed to readable names in every place they are used (code, handler strings, comments, backend tests); proven token-for-token, no old name left.
- Backend tests: folders and files named by what they test (`tests/<feature>/<what>/<name>.test.mjs`, `.ui.test.mjs`); shims and helpers under `tests/harness/`.
- Empty marker style files removed; old patch history, the first source tree and one-time tools moved to `trash/` (unused; delete after a clean production run).
- Gates: built bundle token-identical to 2.0.0 apart from removed comments; quick tests ALL OK.

## 2.0.0 — 2026-12-18 — patch removal (no behaviour change)

- Patch layers (re-defined / wrapped functions) folded into single definitions; comment-only files removed (their text is in docs/PATCH-HISTORY.md).
- Backend: 122 → 0 re-definitions. Frontend: 448 → 338; the 67 chains left on purpose are listed with their reasons and files in docs/PATCH-REMOVAL-REPORT.md (owner decision: a separate, smaller round).
- Frontend: load-time side effects of the scripts after the first one run after the last script, in the same order (`__onReady`, core/ready.js); the first script and boot are unchanged.
- Gates: golden (all roles, desktop/phone, reload) identical in both directions apart from measured tool noise; money check SAME; full backend replay with no response or DB difference beyond reference-vs-reference noise.
- Versions before this entry were released by commit (prod-<hash>); this is the first numbered version.
