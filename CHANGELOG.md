# Changelog

## 2.0.0 — 2026-12-18 — patch removal (no behaviour change)

- Patch layers (re-defined / wrapped functions) folded into single definitions; comment-only files removed (their text is in docs/PATCH-HISTORY.md).
- Backend: 122 → 0 re-definitions. Frontend: 448 → 338; the 67 chains left on purpose are listed with their reasons and files in docs/PATCH-REMOVAL-REPORT.md (owner decision: a separate, smaller round).
- Frontend: load-time side effects of the scripts after the first one run after the last script, in the same order (`__onReady`, core/ready.js); the first script and boot are unchanged.
- Gates: golden (all roles, desktop/phone, reload) identical in both directions apart from measured tool noise; money check SAME; full backend replay with no response or DB difference beyond reference-vs-reference noise.
- Versions before this entry were released by commit (prod-<hash>); this is the first numbered version.
