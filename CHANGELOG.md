# Changelog

## 2.13.0 — 2026-12-29 — implant brands, sizes and groups in the settings

- «گروه و برند ایمپلنت» in the settings, for the consultant and the manager: a brand with its system, diameters, lengths and healing sizes, in one of the five groups, in «مستقل» or in a group the clinic adds with its own tariff. What is no longer offered stays named and priced where it was used; a group is never deleted.
- Plan form: the added groups with a tariff stand beside the five, and the exact brand of the group can be chosen; both are shown in the plan, its PDF and on the surgery day. The amount follows the group only.
- Surgery day: a fixture of an added group is charged by the tariff of its own group, kept with the session; without a tariff the session is not saved.
- Accounting: every added group has its own surgery service; the doctor's share is 0 with the warning «سهم پزشک تعیین نشده» until the manager writes it.
- An agreed plan and a recorded session keep their amounts when a brand, a group or a tariff is changed later. A settings page left open from before no longer overwrites the list of brands.

## 2.12.0 — 2026-12-29 — discount, instalments and receipts at reception

- Reception's settlement sheet: «اقساط (نقد + چک)» for the surgery part (monthly cheques, one cheque, or 70% in cash), laid out as the consultant's terms, whose exact words stand above it. With 70% in cash the rest of the surgery part and the prosthesis part are named apart.
- A discount of the surgery part given by reception from the clinic's income, the doctors' shares, or both by the same percent. File, invoice, ledger and doctors' reports follow together, over every surgery day; the consultant's general discount can be shared the same way.
- Card-to-card receipts have a note, and accounting has a list with the tick «به حساب نشست»; another amount, method or account takes the tick off.
- The receipts sheet has one «اصلاح» that opens every receipt; the changes are saved together or not at all.
- Accounting: re-cementing and the uncovery of a re-implant cost nothing; «EXPLANT» is shown for the service of taking an implant out, and half-tariff rows are offered only where they were used.
- Repairs: a general discount no longer lowers services outside the plan, the doctors' report shares it as the invoice does, and correcting a session keeps the doctors of the other cards.

## 2.11.1 — 2026-12-29 — earlier invoices hold every uncovery

- Automatic invoices of surgeries up to 2026-12-20 billed one uncovery (or none) for a whole session, while the file charged one for every implant unit. They are raised once, at the first opening of accounting, to what the file charges; the patient's cost, payments and doctor shares do not change. Saving such a session again then changes no amount.

## 2.11.0 — 2026-12-28 — surgery, stock and accounting agree

- Stock: a surgery session takes only fixtures out of the store; everything else is taken out by the storekeeper («خروج کالا»: several items, an optional patient, a warning above the stock, one «برگشت» for each entry). Sessions recorded before give back once what they took.
- Stock: fixtures of a merged or renamed item return to the item that holds the stock, and its use is counted there; a clinic fixture that replaces a failed loan fixture leaves the stock; a brand typed by hand is recorded without the system of the brand shown before it.
- Accounting: one payee for a doctor whichever way the name is spelled; impacted teeth by tooth at the plan's quadrant tariff; a tooth without a price is billed as the file charges it; back to the consultant's plan after the surgery takes the cash discount out of the file, the invoice and the ledger together.
- Accounting: a doctor share far from the share table is saved only after a yes. Invoices recorded with a wrong share or impacted-tooth tariff are corrected once, at the first opening of accounting; the patient's cost and payments do not change.

## 2.10.5 — 2026-12-28 — «70% cash, the rest on the impression day» at reception

- A third way of payment of the surgery part in the settlement sheet, before and after the surgery: 70% in cash, the rest without a cheque on the day of the impression, no cash discount. A cash discount given before is taken off the plan, the recorded surgery cost, the invoice and the ledger; the prosthesis part keeps the consultant's terms; reception can go back.
- The rest stands under the patient's name on the cards as a debt with its day; it is due at the impression, not at the uncovering.

## 2.10.4 — 2026-12-28 — the surgery day opens empty

- The works of the plan stand on the right side of the surgery day by name, and nothing is marked: the assistants mark what was done. A work not marked is not recorded and not charged. Prices and the agreed type of an All on X still come from the plan.
- The review before every save lists the plan's surgical works still unmarked; it does not stop the save. Drafts and corrections of recorded sessions keep their own marks.

## 2.10.3 — 2026-12-28 — several card readers in one receipt, texts that follow the money really received

- «+ کارتخوان دیگر» in the settlement sheet, its deposit, the joint payment of two files and the surgery difference: every amount has its own card reader (or cash, card-to-card) and is recorded as a payment of its own.
- The rest of the surgery part is said by its amount with what was received (cash, cheques), never as the plan's percent; the note of the settlement sheet follows what is typed. No amount or calculation changed.

## 2.10.2 — 2026-12-28 — without the consultant's cash discount at reception, accounting service prices

- Reception can take off the cash discount the consultant gave in the plan when the patient does not pay in cash, and types the cash and the number of cheques; before the surgery it can be given back.
  After the surgery the recorded cost, the automatic invoices and the ledger follow. A surgery sheet opened before the change is counted again.
- Eleven accounting service prices corrected once (left in rial or at the seed value); recorded invoices and prices typed by the manager stay.

## 2.10.1 — 2026-12-28 — the five consultation outcomes, the settlement button on every reception card

- «نتیجه‌ی مشاوره» has its five outcomes again, «سایر» (with a text) last. The sixth one, «پذیرفت؛ ارجاع به جراح», is gone; the referral itself stays where it was: reception's cards, the archive, the follow-ups.
- A patient referred to the surgeon keeps a card at reception («صف من» and «نوبت‌دهی» → «نزد جراح») until the session is recorded.
- «تعیین تکلیف مالی» is on every reception card: also the plan and consultation queue, the archive, the search results, the win-back list and the prosthesis lists.
- Before the final confirmation of the plan the settlement sheet records money but shows no cost, cheque or discount: nothing is agreed yet.
- No stored amount and no calculation is changed.

## 2.10.0 — 2026-12-28 — laboratory: starred work order, separated teeth, stage page, cancelling an order

- Work order of a patient with a file: tooth crown and implant crown in one starred box, apart from each other; one of them is required. An implant order also needs its material (monolithic or porcelain).
- Separated teeth: the groups are chosen by tooth number; each group goes to its own department and through its own stages.
- «دریافت و شروع کار» lists the people of the department; where there are several, one must be chosen. The person chosen at the end of a stage gets that next stage only.
- Stage page: the current stage on top, the path as numbered circles, coloured actions; reception and the supervisor can add, delete or make parallel a stage of an order in the making.
- Cancel of an order without or with an invoice, with a reason, by the supervisor or the manager only, and taking it back. Amounts come from the price list and can be changed. A sent order is returned, not cancelled; a row in an issued invoice is never changed.
- Rollback: `rollback-all` only.

## 2.9.0 — 2026-12-27 — reception sees the surgery money only; prosthesis money is a debt from the impression day

- After the consultation reception sees the surgery part in every accounting place (file header, payments, cards, settlement sheets, PDF, cheque alarm). «علی‌الحساب پارت پروتز» opens the prosthesis part and takes money for it. Nothing is changed in what is stored.
- Prosthesis money is owed from the impression day. Until then the reports list it apart from the debt: the manager's debt is the surgery part, the money still to come for prostheses has its own figure and list.
- EXT IMPLANT tooth added on the surgery day to an agreed plan without a price: charged at the manager's starting price (2,000,000 toman per tooth), once per tooth and day; the price is kept with the session (`exa`), the invoice uses it. Recorded sessions keep their amount.
- Treatment stopped with a forgiven amount: the forgiven amount is kept per part; a later correction of the surgery cost never makes it money to pay out.
- Old paper file with a new plan: the unpaid rest of the paper course has its own name, before and after the surgery.
- Rollback: as for 2.8.0, `rollback-all` only.

## 2.8.0 — 2026-12-27 — twelve urgent changes: surgery part alone, cheques, referral, joint payments

- Treatment plan: EXT IMPLANT without the words «کشیدن و کاشت فوری»; the doctor states its price per tooth, starting at 2,000,000 toman. Confirmed plans keep their amount.
- Surgery day: the healing tick is off from the start; work that is clinic income names the clinic instead of the surgeon.
- Referral to surgery asks a reason only when the patient has paid nothing for the surgery; an open debt is asked at discharge.
- Cheques: kind per cheque (صیادی, دیجیتال, سنتی), bank also typed by hand, amounts of 12 digits fully visible.
- Settlement sheet of reception: surgery part only, with a plain account (cost − received − today − cheques = left); the 5% cash discount counts from the surgery part; no «فقط بیعانه»; receipts can be corrected after the referral too.
- Prosthesis part: its own figure until the impression day, in the sheets, the marks and the reports; «علی‌الحساب پارت پروتز» takes money for it. The sum of both parts is unchanged.
- Joint payment of two files: «اصلاح» changes the whole payment or cheque in both files at once, with reason and history.
- Rollback: as for 2.7.0, `rollback-all` only.

## 2.7.0 — 2026-12-26 — referral after every outcome, healing on the surgery day, free uncovery of a re-implant

- Referral to the surgeon after every consultation outcome, by reception or the consultant: the stored plan is confirmed with the patient's signature, then the payment is asked as always. A plan changed after it was agreed is priced and chosen again; an agreed one is only signed.
- Deposit typed at the consultation: one state (`getDepositState`) tells whether it is recorded; it is asked about while it is open, an answer counts only for the amounts the person saw, and a payment noted «بیعانه» is refused when the file's recorded deposit changed since the form showed it (`depositSeen`).
- Healing: the surgery session decides whether and how it is charged (`hlr`), whatever the plan says; an agreed plan that has it in its total is not charged again. The healing of a surgery not finished yet is owed from the day of its session.
- Re-implant: the uncovery of a re-implanted base costs the patient nothing (`rh` 3), on the invoice, in the counts and in the balance, for a base of an All on X or overdenture jaw too, whatever jaw count the session holds. The doctor's share on the uncovery day stays. Recorded sessions keep their amounts; a page that charges the half is refused (`cnt` 2).
- Rollback: as for 2.6.0, `rollback-all` only.


## 2.6.0 — 2026-12-26 — search, former surgeries, receipts, file numbers in accounting

- Surgery sessions saved from now on: uncovery, healing and pontic of the surgery day are income of the clinic, without a doctor and a share; the share of an uncovery is booked on the uncovery day. Recorded sessions, invoices and shares keep theirs.
- Patient search by file number, name, national id and mobile through one shared matcher. The manager finds by the whole national id or mobile and never receives the numbers.
- Second file of a joint payment or a credit transfer: found by file number too (site, paper, linked, invoice and lab order numbers); a file that cannot be chosen is listed with the reason.
- Works of former sessions and of a linked former file are sent for the surgery form, marked and never counted again. A new file linked to one with an unfinished surgery.
- Account of the surgery part with every receipt of it, for the discharge card of reception; corrections and voids follow the existing rules.
- Accounting lists, prints and reports read the file number from the file when the invoice was written before the number was given. Stored invoices are not changed.
- Rollback: as for 2.5.0, `rollback-all` only.


## 2.5.0 — 2026-12-25 — cash discount to the toman, surgery part, surgery day

- Cash discount of 5% on plans agreed before 2.3.1 and not operated yet: exact to the toman. Once per database, at the start of the server, with one history line per file (`finance/exact-cash-discount-of-earlier-plans.js`, kv `discExact`); recorded surgeries, invoices, payments and cheques keep their amounts. A plan whose stored amounts fit more than one cost waits for the price of a page of this version (action `discGross`), and is taken only when it gives the stored total back. A cash discount given from now on to an earlier plan is exact too (`pay.discExact`).
- What is due before the surgery is today's debt from the day of the surgery on.
- Referral to the surgeon asks no reason when 70% or more of the surgery part is agreed in cash and received; the rest, with the cheque not recorded, is asked for at the first uncovering or impression visit. A surgery without an implant has no such visit: its rest is due when the surgery ends. Prosthesis money does not hide a missing surgery cheque.
- After the surgery the rest of the surgery part, with the difference of the cost, can be paid in cash or by new cheques of that part. A payment that covers the part closes the difference; it is not collected a second time. More crowns than the plan belong to the prosthesis part.
- Invoice: a zygoma, nasal or pterygoid fixture is billed by the kind really placed; a session corrected to or from such a kind is still billed once.
- Closing a healing: at the uncovery the teeth that got a healing are chosen by hand, and the doctor's share is the row «بستن هیلینگ» of the manager's table, once per base, by the number really closed; a failed implant gives none. The patient owes nothing for it at this step. A base that got its healing on the surgery day may be marked after a confirmation. A recorded uncovery can be corrected (action `uncFix`): each tooth keeps its doctor unless told otherwise.
- An uncovering visit marked done after all its healings were recorded in the file moves the treatment to the impression, like one with its teeth. A visit taken back never brings back a healing corrected away since. A correction of the surgery session that takes a closed healing off names the tooth, the day and the doctor, and where the right tooth is recorded.
- «فقط پایه» and overdenture: the patient is charged one uncovery for each cover base and the healing on loan for every base; the money of the healing comes back as credit when it is returned.
- Rollback: after the discount conversion use `rollback-all`; older versions round these plans again.
- Tests: the full regression runs in six parts on six GitHub machines.

## 2.4.0 — 2026-12-25 — closed periods, cash discount after the surgery, reports

- A correction in a closed period counts as billed only what invoices record for that day. Work of the day that no invoice records is posted with the correction, except when a hand invoice of the file, dated that day or later, has a line without a link that could be that work (a service of the day, «متفرقه», or a service no longer in the list): then nothing of the missing work is posted, and the answer names the invoice on every save and asks to have it checked (one event). The services that were missing are kept with the day, so an invoice written for the work as it was (another brand, a tooth taken out since) stops the posting too, on every later save. Once that invoice is voided or linked, the next save posts what is still missing. The same holds when the period is opened again: the accountant's Excel form of the day, or a refused save, never brings such work into the books; the form shows the invoice to check, only the works the books hold already (with the differences posted for them) come into the invoice of the day, and an invoice saved on that day all the same answers that the work may be billed twice (one event). An examination, a gel, the removal of stitches or a prosthesis by hand stops nothing, and a day whose work is all recorded posts its differences as usual.
- The consultant's general discount: when a day with less or no work lets go of a part of it, the other days of the file take it at once, a closed day with a difference of today; an open day with work that may stand on a hand invoice takes the discount only, never that work, with an event. The cash discount left on a day without work is no longer counted as general discount.
- A correction in a closed period no longer says that money is missing when the books, a form linked to the works included, hold exactly the works of now.
- A surgery session recorded on a day of a closed period: the person is told that no invoice was written for it, with an event. A correction of a day the books hold nothing of (recorded after the closing, or its invoice voided before) posts the whole work and share with today's date, never only the difference; a second session missing from the day's invoice comes the same way.
- «سایر خدمات» are billed at the amount typed in their own session: the kept amount of a removed session or of another session of the day no longer goes to them. An amount billed otherwise before comes right when that session is saved again, in a closed period too.
- The tariff of a re-implant changed on its day while the books are closed up to that day: told, and the difference comes with the next correction of the session.
- Cash discount after the surgery beside a general discount that uses a whole invoice up: the part of that invoice's work goes to the other invoices of the file, so the books hold all of it.
- Amounts forgiven with an earlier version in a file with the cash discount: a correction to less work leaves forgiven only what is left of that work, and the settlement stays closed. The answer of a correction that lowers forgiven money says so.
- A cash discount taken off with an earlier version after the closing comes out of the books with the next correction of the session, also one that changes no amount, and the answer names it. The journal shows the voucher type `cdd` in Persian.
- Rollback: after corrections in a closed period use `rollback-all`, or after `rollback-code` delete the rows `fin_inv` with `st='now'` (derived, no money of their own): versions up to 2.3.1 count them in the manager's service report and the invoice list.
- A session of a closed period corrected, with a cash discount and money forgiven: the discount of the corrected work goes into the correction invoice of today and only the rest, if any, into a voucher `cdd`; each difference is in the books once, in any order of the steps, after the period is opened again, saved by hand, or the file is deleted and brought back. The discount is counted first, then the forgiven money falls with the rest of the cost only.
- Cash discount on the surgery part (`m52SurgDisc`) follows the work done. Given before the end of the surgery: the percent of the work done, never more than was given. Given afterwards: counted again when a session is edited, corrected, removed or recorded again, its counts or a re-implant tariff change, the surgery is stopped or continued, or the cost is counted again at the settlement. File, invoices, ledger, balance and debtors agree; doctor shares stay.
- An invoice of a closed accounting period stays; the difference of the discount is posted today (voucher `cdd`), once. Closed through today, or an invoice made by hand: the person is told.
- A closed period opened again: when an invoice of the file is built again, saved or voided, the difference posted before counts, so the discount is in the books once; an invoice of a new day takes no second discount.
- The discount given on the file has one base in the file and the invoices: the surgery services and the «سایر خدمات» of the sessions, also beside the consultant's general discount. A work outside the plan (an examination) on the same invoice is owed whole. A paper file with a new confirmed plan follows the rules too, for its surgery on the site.
- «امروز جراحی نشد» after a session was corrected while the patient waited for the surgeon: the cost difference and the settlement follow that correction.
- A discount recorded before keeps its amount until a session of its file changes.
- Monthly working hours of the accounting settings accept a decimal (176.5, ۱۷۶٫۵) and overtime is counted from exactly that number and from the minutes worked (no rounding to a tenth of an hour); a text is refused.
- A missed appointment («نیامد») opens the task of giving the appointment again, once and due today, also for a patient operated before; it closes with the new appointment or when «نیامد» is taken back, and is open again when an appointment given from the calendar is cancelled. Nothing opens when the patient has another appointment for the same work.
- Reports: a cleared cheque counts in the receipts and profit reports (finance page, management reports, accountant's summary, dashboard) on the day it was cleared; waiting and bounced cheques stay on their due day.
- Cartables: the mark «مغایرت» is sent for every patient with such a cheque, not the first 80 (read together, kept per queue version).
- Laboratory: an order moved to an account that has no price for its work keeps its amount, with a warning (before, the amount became zero), also when its work is changed there; the note goes when the order has a price again.
- Reports: paper files count in the performance report (for their doctor, on the day of the treatment) and as planned implants in planned / used and the approval report; a new plan confirmed on the file later counts once, on its own day.
- Accounting: «سایر خدمات» of a session corrected while they are on the accountant's own invoice: the invoice stays, it carries a lasting warning with the old and the new amount, and the answer of the correction names it. The new amount typed on that invoice is saved as typed.
- Accounting: a surgery session corrected on a day of a closed period: the invoice and the entries of that day stay, the difference (doctor shares and discounts too) is posted as an invoice and voucher of today, each time only what changed since; it comes together again when the period is opened and the day is built again. What the accountant's own invoice holds is still only told. A difference that could not be posted (books closed up to today, or a correction made with an earlier version) comes with the next correction. A form of the accountant for a day opened again is made after the differences came into its invoice; an older form is refused.
- Test: raising the stock of a consigned item by hand does not change the consignment debt.
- Credit transfer between two files that were both deleted: with only the giver restored the money is his credit again; with the receiver restored later the transfer applies again when the giver still holds the money, otherwise it stays with the giver. The amount is in exactly one file after every order of deletes and restores, also when a receiver has left the trash after its 30 days (a short record of its transfers stays in the permanent log) and when the deleted receiver had only an open, unpaid refund.
- Amounts forgiven in a settlement or when a treatment stops are kept one by one in the file (`sg.wvLog`) and posted to the ledger account «اختلاف حساب بیماران» against the patient's receivable; the undo of the settlement, the removal of its session and the delete of the file reverse them. Amounts forgiven earlier get no entry; doctor shares are unchanged. A correction that lowers the surgery cost lowers what was forgiven of it in the same share, so forgiven money never becomes credit; a debt forgiven at a stop closes the open settlement too and cannot be forgiven again there.
- Healing whose cost was forgiven and is later returned: no money goes back; forgiven in part, only the part really charged can go back; a healing returned before the forgiveness takes no share of it. Invoice, balance and debt lists follow.
- Settlement with both parts and more cash than the cost: the cost stays and the surplus is the patient's credit in the file, the balance, the credit list and the cash box, also with cheques in the plan. The part that stands on cheques still waiting (`bal.creditW`) is shown as credit and can be refunded or moved once they are cashed.
- A prosthesis stopped by one failed implant stays stopped when only another tooth is implanted; the prosthesis doctor decides with a reason (`prosAct` op `fdec`: go / stay), kept in the history with name and time. When the session the decision rested on is removed, the prosthesis is stopped as before it and the impression it booked is closed. The failed tooth implanted again: as before.
- Cash discount after the surgery day (`m52SurgDisc`): refused, with the reason, when the plan's own cash discount is already on the surgery part (100% cash with a discount percent), whatever the prosthesis terms are. A file that has it on still shows it and can take it off.
- Brand or plan chosen later, payment terms changed: the stored surgery and prosthesis parts are the ones a confirmation stores; the cash discount is only off the surgery part. The total is the same.
- Removing the last session after an earlier one was corrected or the cost was counted again: amount, prosthesis share and difference are those of the sessions left for every general discount and cash percent. The page's figures are taken only for the sessions and prices as recorded and within what the discounts can explain; a stale, older or impossible figure is refused and nothing is recorded.
- A corrected session that is removed takes its corrections with it: the session before it can be removed too, with the amount and prosthesis share of the sessions left.
- After a changed count or re-implant tariff the prosthesis share, recorded cut to the surgery amount when a general discount exceeds the work done, is the page's again.
- Payment option 3 (70% cash) never counts as 100% cash of the surgery part: the brand or plan chosen later stores no typed cash, and an amount kept there before is not read as one.
- Amounts recorded before are not changed; the corrected calculation is for what is done from now on.
- Tests: 312 files.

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
