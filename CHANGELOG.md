# Changelog

## Unreleased

- Credit transfer between two files that were both deleted: with only the giver restored the money is his credit again; with the receiver restored later the transfer applies again when the giver still holds the money, otherwise it stays with the giver. The amount is in exactly one file after every order of deletes and restores, also when a receiver has left the trash after its 30 days (a short record of its transfers stays in the permanent log) and when the deleted receiver had only an open, unpaid refund.
- Amounts forgiven in a settlement or when a treatment stops are kept one by one in the file (`sg.wvLog`) and posted to the ledger account «اختلاف حساب بیماران» against the patient's receivable; the undo of the settlement, the removal of its session and the delete of the file reverse them. Amounts forgiven earlier get no entry; doctor shares are unchanged. A correction that lowers the surgery cost lowers what was forgiven of it in the same share, so forgiven money never becomes credit; a debt forgiven at a stop closes the open settlement too and cannot be forgiven again there.
- Healing whose cost was forgiven and is later returned: no money goes back; forgiven in part, only the part really charged can go back; a healing returned before the forgiveness takes no share of it. Invoice, balance and debt lists follow.
- Settlement with both parts and more cash than the cost: the cost stays and the surplus is the patient's credit in the file, the balance, the credit list and the cash box, also with cheques in the plan. The part that stands on cheques still waiting (`bal.creditW`) is shown as credit and can be refunded or moved once they are cashed.
- A prosthesis stopped by one failed implant stays stopped when only another tooth is implanted; the prosthesis doctor decides with a reason (`prosAct` op `fdec`: go / stay), kept in the history with name and time. When the session the decision rested on is removed, the prosthesis is stopped as before it and the impression it booked is closed. The failed tooth implanted again: as before.

## 2.3.1 — 2026-12-24 — amounts to the toman

- The cash discount (plan, brand chosen later, plan chosen in reception, payment method, discount after surgery, stopped surgery, invoices) and the agreed cash of option 3 are exact, to the toman, for plans agreed from now on. The rule is the mark `pay.exact` stored in the plan's own terms; `finance/plan-amount-rounding.js` holds the one rounding of the server.
- A plan agreed before keeps its amounts and the earlier rounding for all later work on that file. No save adds the mark to an agreed plan or takes it away.
- A page opened before this version: its new plans stay on the earlier rule on both sides; for a plan counted to the toman its totals and surgery amounts are refused with a request to refresh.
- The limits within which the server takes an amount of the page are the same for both kinds of plans; an amount of an older page is refused for a plan counted to the toman. The brand chosen later follows the split of a general discount in toman to the toman.
- A paper file: until a plan is confirmed for it on the site it has at most a draft, so its first plan is counted to the toman, whichever page drafted it.
- Unchanged: monthly cheques (multiples of 100,000, the remainder on the first cheque).
- Tests: 285 files.

## 2.3.0 — 2026-12-24 — healing for every implant patient, counts of uncovery and healing

- Healing by the number of implant units (plan field `imp.ip.hlm`: cost or deposit) with its own service «هیلینگ» beside «هیلینگ امانی»; plans without the field keep their rules and amounts.
- New request `surgCounts`: reception, the surgery assistant and the manager change the uncovery and healing numbers of a recorded session; cost, invoice and balance follow.
- One healing price per file, fixed with its first surgery session and used by sessions, corrections, invoices and returns.
- Re-implanted teeth: healing and uncovery at half, never more units than were charged.
- A page opened before this version is asked to refresh when its amounts are without the new counts.
- Removing the last session after an earlier one was corrected: the prosthesis share and the rounding of the cash discount follow the sessions left; a plan agreed again with other prices or cash terms keeps the recorded prices.
- The settlement of a page opened before this version does not replace the recorded surgery cost of sessions with the new counts; it is asked to refresh.
- Tests: 282 files.

## 2.2.0 — 2026-12-23 — one definition each, readable names, one subject per file (no behaviour change)

- No patch layers left: every function and table of the server and of the page is defined once, in the file of its subject (page: the last 338 re-definitions and the late edits of shared tables merged; nothing left "on purpose"). `tools/redef.mjs <repo> --max 0` checks it.
- Readable English names for functions, constants and tables: 1158 on the server, 1860 on the page. Request names, database fields, stored keys and element ids are unchanged.
- One subject per file: server 159 → 221 files, page scripts 264 → 427 files; new server folder `history/`. Two server files stay large because each is one single function (automatic invoice, saving an invoice).
- Page: after a browser refresh the first screen is drawn complete at once (before, some badges and tiles were missing until the next change), because no part waits for a later layer.
- Gates: every top-level statement compared token by token; screens of all roles, money totals, and all requests of the test suite replayed on the old and the new server.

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
