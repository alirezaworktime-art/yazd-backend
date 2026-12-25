# Development

Requirements: **Node.js 24+** (`node:sqlite`), git, Chrome for the browser tests.

```
git clone https://github.com/alirezaworktime-art/yazd-backend
git clone https://github.com/alirezaworktime-art/yazd-frontend
git clone https://github.com/alirezaworktime-art/yazd-tablet
cd yazd-backend && npm install
npm run dev          # builds and serves http://127.0.0.1:8787/ on dev-data/dev.db; prints development passwords per role
npm run dev:fresh    # same on an empty database
```
The three repos must sit side by side (the scripts look for `../yazd-frontend` and `../yazd-tablet`).

## Change something
- Page: edit the file under `yazd-frontend/src/` (see its `docs/STRUCTURE.md`), run `node tools/build.mjs` there, restart `npm run dev`, reload. Never edit the generated root pages.
- API: edit the file under `src/server/<feature>/` (see `docs/SERVER-STRUCTURE.md`); a new file goes into `src/server/order.json` at the place it must run. A new action: write the function, add its name to the table of every role that may call it (`STAFF_ACTIONS` … in `core/roles-and-allowed-actions.js`, one literal per role)
  and a `case` in `core/request-dispatch.js` — or, when it has its own access rule, an `if` in `routeFileAction` (`core/file-action-routing.js`).
- Tables: `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE … ADD COLUMN` inside the server (no migration tool); keep it idempotent.
- Text is Persian; numbers to the user in Persian digits (`fa`, `faD`); dates Jalali (`jalali`, `jt`, `jd`).

## Tests
```
npm test                     # build + tests/prosthesis/continue-treatment-stages/continue-treatment-stages.test.mjs, tests/finance/plan-edit-deposit, tests/finance/surgery-part-cash-percent
npm run test:all             # build + the full regression (89 tests, ~10 min, 4 parallel streams) → tests/out/reg-all.out
node scripts/run-test.mjs tests/surgery/fixture-stock-gaps/fixture-stock-gaps.test.mjs   # one test (sets WORKER, the shim and, on Windows, CHROME)
```
All three work from PowerShell, cmd, Git Bash and Linux. `test:all` runs `scripts/reg-all.mjs`, which reads the test list from
`tests/reg-all.sh` — `REG_STREAMS` / `REG_TIMEOUT` (seconds) change streams and per-test timeout; exit code is 0, read the summary line.
On GitHub: Actions → **Full regression** → Run workflow (Linux, manual only; result in the `reg-linux` artifact).

Each test starts the bundle on a fresh temporary database with test passwords (`tests/harness/local-server/start.mjs`, `tests/harness/audit/A.mjs`),
and uses Playwright (`playwright-core`, Chrome at `$CHROME`, `/usr/bin/google-chrome`, or on Windows the installed Chrome/Edge). `tests/harness/audit/server-clock.mjs` lets a test move the clock.
A test of the page's amounts and texts alone needs no browser: `tests/harness/page-in-vm.mjs` runs the page's scripts in a node vm.
Known failing (2026-11-30: Windows 85/89; 2026-11-26, before two tests left and one came: Linux 87/90, Windows 86/90):
- `lab-redelivery-handover/lab-redelivery-handover.test.mjs` (one check), `audit/e2e10-m36.mjs`, and tests that need `$OLD` (an older bundle, not in the repo: `paper-file-credit/paper-file-credit.test.mjs`, `patient-flow-audits/restart-during-paper-file.test.mjs*.mjs`).
- Windows only: `paper-file-second-fixture/paper-file-second-fixture.ui.test.mjs` (phone width). The tests block Google Fonts, so the page falls back to Tahoma, which exists on
  Windows but not on Linux or phones; with Tahoma the archive table is 13 px wider than a 390 px screen. Passes on Linux.

## Release (owner's rules)
`main` → `staging` (GitHub deploys https://alavi-stage.itpelc.ir) → pull request **staging → production**, merged by the owner →
GitHub deploys production (Yazd server alavi.itpelc.ir + the Cloudflare copy). Production works exactly like staging
(`production-deploy.yml` = `staging-deploy.yml` pointed at the Yazd server; `ops/production/run-deploy.sh` + `deploy-prod.sh`
= the staging pair) with the production guardrails:
- `production` is protected in all three repos (ruleset): no direct push, no force push, no delete, pull requests only from
  `staging` (required check "source is staging", `production-guard.yml`, defined by `production` itself). Secrets and
  variables live in the GitHub Environment `production`, usable only from the `production` branch.
- A merge in any repo deploys the `production` branches of all three; the server waits until they stop changing (2 min),
  deploys queue and never cancel each other, and commits already live are not deployed again.
- Build on the server (secrets only there: `/opt/implant/deploy/secrets`); free-space check; online database backup,
  self-contained and `quick_check`ed; worker backup; health, a page marker unique to the build (`---------- prod-<hash> (`),
  md5; data check: every row of the backup (by primary key) must still be there — a lost payment, a lost plan with payments
  or a payment amount changed without an edit stamp rolls back **and blocks** further deploys (`run/BLOCKED`) until the owner looks.
- A missing or suddenly empty database (not a first install) stops the deploy; a database the running server still holds
  open is copied out (`backups/rescue-*.db`), and the service is blocked from starting (systemd drop-in
  `zz-deploy-blocked.conf`) so it cannot create an empty one.
- Keeps the last 10 deploy backups (only the files it made). Cloudflare: saves the running worker, uploads, checks the new
  marker, rolls back and re-checks if bad.
- The Actions log is public: only steps and OK/FAILED; numbers and tool output stay in `/opt/implant/deploy/run/deploy-<id>.private`.
One-time setup and bootstrap: `ops/production/setup-prod.sh` (header). Old way (fallback, still works): `bash claude-code-kit/build-repo.sh <tag>` on the laptop, then `pub-<tag>.sh`.

Ask the owner before every change and every release. Never commit passwords, keys or patient data. After a release: md5 of the
deployed file, version marker on both addresses, service status, error count; keep the previous bundle for rollback.
Back to 2.3.1 or older with the code only (`rollback-code`): delete the internal rows first, `DELETE FROM fin_inv WHERE st='now'` (derived; the older code counts them in reports).
`secrets/local.mjs` (git-ignored) holds the real values; `node scripts/secrets-from-bundle.mjs <iran bundle> <cf bundle> ../yazd-frontend`
recreates it from deployed bundles and checks that the repos rebuild them exactly. `--target cloudflare` builds the Cloudflare copy.

## History
The old per-patch notes (m17 … m61a) are in `trash/docs-history/` until that folder is deleted; the git history keeps them after that.
The code in `src/` and in **yazd-frontend** already contains all of them.
