---
name: deployer
description: Release impyar (frontend, backend, tablet) safely — main → staging (https://alavi-stage.itpelc.ir) → production (https://alavi.itpelc.ir) through GitHub Actions, with every guard the owner set. Use whenever a change has to reach staging or production, when the owner asks to "deploy", "publish", "release", "merge to staging/production", to run preflight, or to roll back.
---

# Deployer (impyar)

The three repos (`impyar-frontend`, `impyar-backend`, `impyar-tablet`, clones in `C:\Users\Admin\Documents\Projects\impyar\`) are
released together: the server builds the `staging` / `production` branches of all three into one bundle.

## Hard rules (owner)
- Ask the owner before every release step that leaves the laptop (push to main, merge to staging, PR to production): one multiple-choice
  question (dialogs in English, answer in Persian), recommended option first. Production happens ONLY when the owner merges (or tells you to).
- Never type, print or copy a password, key or token; never put one into GitHub. Secrets live only in the GitHub Environments
  `staging` / `production` (each limited to its own branch) and on the servers. If a secret is missing, give the owner the exact
  `gh secret set … --env …` command (the value read from a file) and stop.
- Never log in to a site, never read patient data; live checks are counts only. hani.itpelc.ir is read-only.
- Money amounts must never be lost or change. Any doubt about money → stop and ask.
- Before every push: `node C:\Users\Admin\Desktop\implant-cowork\repos\leak-check.mjs` → must say 0 secret values in every repo.

## Steps
1. **Ready?** Working tree clean; tests for the change pass (`npm test` in impyar-backend; for frontend changes
   `node tools/build.mjs --check` → `same`). For a big change the full safety net first (see the `refactorer` skill).
2. **main**: commit (message ends with the Co-Authored-By line), leak-check, push. Wait for CI: frontend «Pages match src»,
   backend «CI». Red → fix first.
3. **staging**: fast-forward `staging` to `main` in each changed repo (`git push origin origin/main:refs/heads/staging` after
   `git merge-base --is-ancestor origin/staging origin/main`). Every push to `staging` runs «Deploy staging» (newest push wins,
   same commits are not deployed twice). Check the run: `STAGING-DEPLOY-DONE`, `COUNTS SAME`, marker `---------- stg-<sha> (`.
   Then from outside: `https://alavi-stage.itpelc.ir/health` = 200, the marker names the right frontend commit
   (`(repo build frontend <sha>)`), staging log error count 0 (`journalctl -u implant-staging --since …`, counts only).
   Staging is the isolated `implantstg` instance on the Yazd server (fake data, own DB, cannot touch production).
4. **production** (owner's decision): open a PR `staging → production` in the repo(s) that changed (`gh pr create -B production -H staging`).
   The ruleset allows only PRs from `staging` (check «source is staging»), no direct push. Optionally first run
   Actions → «Deploy production» → Run workflow → `preflight` (checks everything, changes nothing). After the owner merges,
   «Deploy production» runs by itself: waits 2 min for other merges, builds on the server, checked DB backup, install,
   health / marker / md5, data check (no payment or plan with payments lost, no amount changed without an edit) → automatic
   rollback + BLOCKED if anything fails; Cloudflare copy only with a token. Verify: run green, `YAZD OK`,
   `https://alavi.itpelc.ir/health` 200, marker `---------- prod-<hash> (`, production log errors 0.
5. **Rollback** (only on the owner's word): Actions → «Deploy production» → Run workflow → `rollback-code` (site + Cloudflare)
   or `rollback-all` (+ database back to just before the last deploy; entries since are kept in a safety copy; type `ROLLBACK`).
   Old fallback: `deploy-m61a.sh` from the laptop.
6. **After**: `claude-code-kit\work\<name>\SPEC.md`, one history line with `node claude-code-kit\work\docs-line.mjs "<key>" "<text>"`,
   update «وضعیت فعلی» / «کارهای باز» in `implant-cowork\CLAUDE.md`, run `claude-code-kit\desktop-backup.ps1` and tell the owner
   the backup path. Write paths with real backslashes (watch shell/JS escaping: `\f`, `\b`, `\w` get eaten).

## Never
Force-push, delete branches/rulesets/environments, change server files outside the deploy scripts, or skip a red check.
Do not stop production services by hand; the deploy scripts do it with backups.
