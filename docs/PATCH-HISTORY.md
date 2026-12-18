# Patch history

Header comments of server files that held only comments after the patch layers were folded (refactor-patches, 2026-12-18). They were removed from src/server/order.json and the tree; the text is kept here unchanged.

## finance/068-payadd-amount-check-m7-closed-cash.js

```js
/* ---- payAdd: amount check (M7), closed cash day (M2), card-to-card / cheque fields (M3) ---- */
/* these checks and the card-to-card / cheque columns are the M7 / M2 / M3 part of the single payAdd definition (finance/006) */
```

## finance/069-r12-b3-an-earlier-dated-payment.js

```js
/* ---- R12 + B3: an earlier-dated payment of a normal patient is cash/POS money of that day (not 3103); a closed day is the accountant's ---- */
/* arc6PastPay: the R12 + B3 part (earlier-dated payment of a normal patient, closed day, amount check) is merged into archive/063-arc6 */
```

## finance/070-m1-b1-the-implied-earlier-payment.js

```js
/* ---- M1 + B1: the implied earlier payment of a paper file is fixed from the payments made before the file was entered;
   payments made later lower the debt (a settled file then shows a credit) ---- */
/* arc6Sync (B1 version) replaced by m41b; the final version is in archive/063-arc6 */
/* arc6Save: the amount check (digits only) runs first in the function itself (archive/124) */
```

## finance/072-settledone-amounts-m7-closed-day-m2.js

```js

```

## finance/073-w2-a-refund-is-paid-only.js

```js
/* ---- W2: a refund is paid only from money the patient still has with the clinic; closed day (M2) ---- */
/* refundPay: both W2 checks are inside the single definition (prosthesis/042) */
/* the refund amount check (digits only) is the first line of fx4Refund (finance/053) */
```

## finance/074-w2-deleting-bouncing-a-payment-that.js

```js

```

## finance/078-m7-for-the-cash-box-and.js

```js
/* ---- M7 for the cash box and expenses; B4: «سایر کلینیک‌ها» cheque status must be one of the three ---- */
/* cashClose, expAdd: the M7 amount check is the first line of each single definition (prosthesis/042) */
```

## plans/080-ux6-consultant-has-no-cash-box.js

```js
/* ---- ux6 (owner, 2026-11-04): consultant has no cash box (cashDay: manager + accountant, cashClose: accountant — the manager's rights unchanged);
   the plan doctor no longer sends to surgery (toSurgery out of DOC_ACTIONS); client-side removals are in the page (marker «ux6:»). ---- */
```

## lab/084-the-clinic-side-labnew-prossess-with.js

```js
/* ---- the clinic side: labNew / prosSess with an order ---- */
/* labNew: this layer is folded into its single definition (auth/009) */
/* prosSess: this layer is folded into its single definition (prosthesis/033) */
```

## lab/086-billing-goes-to-the-center-when.js

```js
/* ---- billing goes to the center when the doctor name matches a doctor under a center ---- */
/* merged into l5AcctOf (lab/035) */
```

## lab/087-lab-steps-start-status-files-the.js

```js
/* ---- lab steps, start, status, files: the person and the step go to «نظارت» ---- */

/* labStart (box from the list, «نظارت» start / box events): merged into its definition (lab/027) */
/* labSet: this layer is folded into its single definition (auth/009) */
/* labFile (name with extension, fileUp / fileDel events): merged into its definition (lab/148) */
```

## lab/093-lab5-ops.js

```js
/* ---- lab5 ops ---- */
```

## finance/097-pl9-reception-sees-who-still-owes.js

```js
/* queue0: this pl9 layer is folded into queue0 (core/000), layer 2 */
```

## core/102-pf1-speed-for-10-000-files.js

```js
/* ---- pf1 (owner, 2026-11-06): speed for 10,000 files without changing results —
   (1) the file-number check uses its index (SQLite does not pick the partial JSON index by itself: 220 ms → 0 ms);
   (2) the manager dashboard gets compact data: payments summed per day, only waiting cheques that are late (plus one total),
   only open lab orders, plan rows as arrays with a string table; appointments / tasks (unused by the dashboard) are dropped.
   The client rebuilds the old shape, so the dashboard code and its numbers stay exactly the same. ---- */
/* (2) the compact dashboard data now lives in the single stats() in reports/013-manager-dashboard.js */
```

## archive/113-arc15-notes-up-to-1000-characters.js

```js
/* ---- arc15 (owner, 2026-11-09): «مراحل پروتز» notes up to 1000 characters (other lines keep 200) ---- */
/* merged into a13X (archive/110-arc13) */
```

## archive/114-arc16-re-implant-sessions-imp-ri.js

```js
/* ---- arc16 (owner, 2026-11-09): re-implant sessions (imp.ri 1/2) keep the typed tariff (per implant, default 0); only a «مجدد» prosthesis step is free ---- */
```

## prosthesis/126-m10-reception-sees-what-is-left.js

```js
/* queue0: this m10 layer is folded into queue0 (core/000), layer 4 */
```

## surgery/140-m31-of-a-surgery-session-session.js

```js
/* ---- m31 (owner, 2026-11-16, before the surgery part goes live): «سایر درمان‌ها» of a surgery session — session.oth = [{ t: name, amt: toman }] (max 20 rows); the page adds the
   amounts to the «actual» cost of the surgery. («فیل اولیه» needs no server change: it is the existing implant reason rs:'fail'.) ---- */
/* this is the m31 part of the single surgSave definition (surgery/024) */
```

## archive/142-m34-paper-files-lines-keep-grp.js

```js
/* ---- m34 (owner, 2026-11-16): paper files — «پایه ایمپلنت» lines keep grp (the tabs «جدید / کاشت مجدد اول / دوم» of one session) ---- */
/* merged into a13X (archive/110-arc13) */
```

## finance/145-m35-the-manager-edits-every-tariff.js

```js
/* ---- m35: the manager edits every tariff — the accounting services and doctor tariffs too (finCatSave; other accounting writes stay with the accountant) ---- */
```

## appointments/147-m38-a-surgery-appointment-marked-while.js

```js
/* ---------- m38 (owner, 2026-11-17): a surgery appointment marked «نیامد» / «لغو» while its patient still waits in the surgery cartable (referred, no
   session recorded) takes the patient back to booking, exactly like «امروز جراحی نشد». Only for the appointment(s) that this referral itself closed. ---------- */
/* merged into apptSet0 (appointments/010) */
```

## surgery/152-m42e-surgery-day-audit-item-3.js

```js
/* ---------- m42e (surgery-day audit, item 3; 2026-11-17): the time of a surgery session came from the tablet clock, so a tablet with a wrong date put
   the session, its invoice and its accounting voucher on a wrong day. A session time in the future (more than 10 minutes) or older than 7 days is
   replaced by the server time; the tablet's value is kept in «clk». Sessions waiting in the tablet's offline queue (hours, a few days) keep their time. ---------- */
/* this is the m42e part of the single surgSave definition (surgery/024) */
```

## surgery/158-m45b-discharge-has-no-60-day.js

```js
/* ---------- m45b (owner, 2026-11-17): discharge has no 60-day limit any more (four places above were changed in place); pr2InDis keeps day 60 so
   prosthesis rows of a never-discharged patient still appear after two months. ---------- */

/* m46a: page only — the referral uses the existing toSurgery action and its checks */

/* m46b: page only */
```

## surgery/159-m46c-of-a-surgery-session-beside.js

```js
/* ---------- m46c (owner, 2026-11-17): «سایر خدمات» of a surgery session — beside name and amount (session.oth, m31) every row can carry teeth, a count
   and the doctor who did it: session.othx = [{ teeth, n, doc }], row i of othx belongs to row i of oth. ---------- */
/* this is the m46c part of the single surgSave definition (surgery/024) */
```

## prosthesis/160-m47a-prosthesis-session-opens-the-work.js

```js
/* ---------- m47a (owner, 2026-11-17): prosthesis session — «ارسال کار برای لابراتوار» opens the work order with no mandatory field.
   The page marks such an order with order.m47 = 1. For that order: the sheet fields (implant / type / material), the teeth and the base-pontic map are not required,
   a missing «ساخت برای» becomes the first step that fits the patient's route, missing teeth come from the teeth of the session, a missing date = 10 days (labNew).
   Route rules (f7cForErr: paused, All-on-X temporary first, impression first) stay. Other order paths (reception, the lab's own order) are unchanged. ---------- */
/* l8OrdErr for an m47 order: merged into its definition (lab/082) */
/* f7cOrderErr for an m47 order: merged into its definition (fix7c, 066) */
/* prosSess: this layer is folded into its single definition (prosthesis/033) */
/* labNew: this layer is folded into its single definition (auth/009) */
```

## finance/161-m48a-page-only-money-separators-general.js

```js
/* ---------- m48a (owner, 2026-11-18): page only — money separators, general-dentist consult flag, larger «درمان‌های انتخاب نشده», comments in the PDFs, «نتیجه‌ی مشاوره» asked again after an error. No server change. ---------- */
```

## reports/162-m49a-manager-report-each-row-carries.js

```js
/* ---------- m49a (owner, 2026-11-18): manager report «ایمپلنت‌های مصرفی» — each row carries the file id and the kind of the fixture
   (rs: new = placed, redo = re-implant, fail = early failure), read from the surgery session of that tooth (plans.surg; paper files have sessions too).
   The second fixture placed in the same session after an early failure counts as placed. ---------- */
/* this is the m49a part of the single m1Rep definition (surgery/125) */
```

## surgery/165-m50c-page-only-moved-to-the.js

```js
/* ---------- m50c (owner, 2026-11-18): page only — «فیل اولیه» moved to the end of the treatment row of the surgery sheet. No server change. ---------- */
```

## surgery/166-m50d-page-only-surgery-day-defaults.js

```js
/* ---------- m50d (owner, 2026-11-18): page only — surgery day defaults («آخرین جلسه» ticked, «چک بی‌حسی» unticked). No server change. ---------- */
```

## surgery/167-m50e-page-only-the-implant-window.js

```js
/* ---------- m50e (owner, 2026-11-18): page only — the implant window of the surgery day keeps the last brand picked. No server change. ---------- */
```

## surgery/171-m53b-tidy-up-of-m53a-after.js

```js
/* ---------- m53b (owner, 2026-11-18): tidy-up of m53a after the second audit:
   the «nodis» task also closes by itself 60 days after the last surgery day (when no cost difference is open) — nobody discharges that late;
   «pweek» (call one week after delivery) closes when it is 30 days overdue, like «numb» and «week». ---------- */
/* its tick part is now inside the single m53Tick definition in surgery/172-m54a-second-audit-implant-audits-2026.js */
```

## finance/173-m54b-patients-whose-surgery-cost-difference.js

```js
/* queue0: this m54b layer is folded into queue0 (core/000), layer 9 */
```

## surgery/174-m54c-the-extra-fields-of-m54a.js

```js
/* ---------- m54c (owner, 2026-11-18): the extra fields of m54a are not needed: m54Pat «set» and m54Surg are refused, and «get» gives only the
   closed state of the file (kv m54p: / m54s: are no longer read or written). Closing a file (m54Close) stays. ---------- */
```

## plans/175-m55a-page-only-the-plan-price.js

```js
/* ---------- m55a: page only (the plan price is computed in the page) ---------- */
```

## core/177-m58a-no-server-change.js

```js
/* ---------- m58a: no server change ---------- */
```

## lab/178-m58b-the-lab-order-from-the.js

```js
/* ---------- m58b (owner, 2026-11-20): the lab order from the prosthesis card («سفارش لابراتوار») has no mandatory field.
   The page marks it with order.m58 = 1 (action labNew only). It is handled like the m47a work order (order.m47): no sheet fields, teeth or
   base-pontic map are required; an empty «ساخت برای» becomes the first step that fits the patient's route; empty teeth = the base-pontic map;
   a missing date = 10 days (labNew). Route rules (f7cForErr) stay for a chosen «ساخت برای». ---------- */
/* labNew: this layer is folded into its single definition (auth/009) */
```

## core/179-m59a-no-server-change.js

```js
/* ---------- m59a: no server change ---------- */
```

## core/180-m60a-no-server-change.js

```js
/* ---------- m60a: no server change ---------- */
```
