/* correcting a recorded payment with a reason (reception, the accountant, the manager) */
/* ---------- payment corrections (owner, 2026-12-20)
   (1) correctPayment: reception, the accountant or the manager corrects a recorded payment of the patient (amount, day, cash / card reader / card-to-card /
       cheque and its fields, part, note) with a reason. The row keeps its id (cheque status, refunds and the accounting voucher follow it); the version
       before, who, when and why go to pay_hist and the patient history. A payment of a closed accounting period or of a closed cash day: only the manager
       (the stored expected cash of that closed day moves by the same amount, the next closed days follow by cashCarry / syncVouchers). A payment that backs a
       refund cannot drop below it. A share of a joint payment is corrected with the whole payment, in both files (correctJointPayment, finance/joint-payment-edit.js);
       a credit transfer and a paper-file payment are not corrected here.
   (2) pay_hist also keeps every status change (وصول / برگشت / «باطل» = st 'del', the row stays) with the row as it was, so the note typed with the
       change never loses the earlier one.
   (3) creditMove: «انتقال بستانکاری» — part of a file's credit (at most its credit) goes to another file as two linked rows of kind 'tr' (−amount in the
       file it leaves, +amount in the file it reaches, same pays.grp 'cm-<id>'), today. It is not new money: the cash box, the day's receipts and the
       receipt reports leave kind 'tr' out; the accounting moves it between the two patients' receivable (one voucher, syncVouchers). op 'undo' voids both
       rows (st 'del') with the reason, unless the receiving file's refunds rely on it. moveMoney is also used by the joint-payment re-split. ---------- */
const PAYFIX_ROLES = { staff: 1, accountant: 1, manager: 1 };
/* the parts of a note written by the server itself (card-to-card account, cheque kind, payee): the correction form shows and sends only the typed part */
const getTypedPartOfNote = n => String(n || '').split(' · ').filter(x => !/^(کارت‌به‌کارت به حساب |در وجه )/.test(x) && !Object.values(CHEQUE_TYPE_LABELS).includes(x)).join(' · ');
const getClosedCashCorrectionMessage = d => 'صندوق روز ' + formatJalaliDateOrText(d) + ' بسته شده است (نقد آن روز شمرده شده)؛ اصلاح پرداخت آن روز فقط با مدیر است.';

/* (1) correction */
/* the typed fields of a corrected payment after every check: { p: the clean payment, f: its account fields } or { error } */
async function cleanCorrectedPayment(db, pay) {
  { const e = checkAndRememberChequePayee({ pay }); if (e) return { error: e }; }
  const q = await mapCardTransferAccount(db, dropCardTransferMark(pay)), p = cleanPay(q);
  if (!p.kind) return { error: 'نوع پرداخت را انتخاب کنید.' };
  if (!p.amount) return { error: 'مبلغ را وارد کنید.' };
  if (p.kind === 'chq' && !p.due) return { error: 'تاریخ سررسید چک را درست وارد کنید.' };
  { const e = checkChequeDetails(p); if (e) return { error: e }; }
  if (p.pos) { await initCardReaders(db); if (!(await db.prepare(`SELECT id FROM fin_bank WHERE id=? AND kind='pos'`).bind(p.pos).first())) return { error: 'کارتخوان انتخاب‌شده پیدا نشد.' }; }
  return { p, f: { acct: q._xfer || '', meth: q._xfer ? 'xfer' : '', xnote: q.xnote || '', payee: p.kind === 'chq' && CHEQUE_PAYEES.includes(q.payee) ? q.payee : '', ctype: p.kind === 'chq' && CHEQUE_TYPE_LABELS[q.ctype] ? q.ctype : '' } };
}
/* a closed accounting period or a closed cash day (the day itself, or a later close that counted this cash day): only the manager. days = [[day, is it cash]] before and after */
async function getCorrectionDayError(db, role, days) {
  if (role === 'manager') return '';
  const set = await readAccountingSettings(db); if (set.lockDay && days.some(([d]) => d <= set.lockDay)) return 'این پرداخت در دوره‌ی بسته‌شده‌ی حسابداری است؛ اصلاح آن فقط با مدیر است.';
  for (const [d, c] of days) { const hd = await cashHold(db, d, c); if (hd) return getClosedCashCorrectionMessage(hd); }
  return '';
}
/* what changed, for the history of the patient */
function describePaymentChanges(old, nw) {
  const K = { cash: 'نقد', card: 'کارت', chq: 'چک' }, ch = [];
  if (old.amount !== nw.amount) ch.push('مبلغ ' + formatPersianNumber(old.amount) + ' ← ' + formatPersianNumber(nw.amount));
  if (old.day !== nw.day) ch.push('تاریخ ' + formatJalaliDateOrText(old.day) + ' ← ' + formatJalaliDateOrText(nw.day));
  if (old.kind !== nw.kind || String(old.pos) !== String(nw.pos) || String(old.acct) !== String(nw.acct)) ch.push('روش ' + (K[old.kind] || old.kind) + ' ← ' + (K[nw.kind] || nw.kind));
  if (nw.kind === 'chq' && (old.due !== nw.due || old.no !== nw.no || old.bank !== nw.bank || old.payee !== nw.payee || old.ctype !== nw.ctype)) ch.push('مشخصات چک');
  if (old.part !== nw.part) ch.push('بابت');
  if (getTypedPartOfNote(old.note) !== getTypedPartOfNote(nw.note)) ch.push('توضیح');
  if (String(old.xnote || '') !== String(nw.xnote || '')) ch.push('توضیحات کارت‌به‌کارت');
  return ch;
}
async function correctPayment(db, req, role) {
  if (!PAYFIX_ROLES[role]) return { ok: false, error: 'اصلاح پرداخت با پذیرش، حسابدار یا مدیر است.' };
  await ensurePaymentMigrations(db); await initPaymentHistory(db);
  if (req.op === 'joint') return readJointPayment(db, trimToLength(req.pid, 80));
  const row = await db.prepare('SELECT * FROM pays WHERE id=?').bind(trimToLength(req.pid, 80)).first();
  if (!row) return { ok: false, error: 'این پرداخت پیدا نشد.' };
  if (row.st === 'del') return { ok: false, error: 'این پرداخت باطل شده است و اصلاح نمی‌شود.' };
  if (row.kind === 'tr') return { ok: false, error: 'انتقال بستانکاری اصلاح نمی‌شود؛ آن را برگردانید و دوباره ثبت کنید.' };
  if (!['cash', 'card', 'chq'].includes(row.kind)) return { ok: false, error: 'پرداخت پرونده‌ی کاغذی از ویرایش همان پرونده‌ی کاغذی اصلاح می‌شود.' };
  if (row.grp || /^jt-/.test(String(row.id))) return req.joint && typeof req.joint === 'object' ? correctJointPayment(db, req, row, role) : { ok: false, error: 'این سهمی از پرداخت مشترک دو پرونده است و جدا اصلاح نمی‌شود؛ صفحه را تازه کنید و با «اصلاح» کل پرداخت را در هر دو پرونده درست کنید. چیزی تغییر نکرد.' };
  const why = trimToLength(req.reason, 300); if (why.length < 3) return { ok: false, error: 'دلیل اصلاح را بنویسید.' };
  const pay0 = Object.assign({}, req.pay && typeof req.pay === 'object' ? req.pay : {}); pay0.note = getTypedPartOfNote(pay0.note); if (pay0.xnote === undefined) pay0.xnote = row.xnote; /* a page from before the field keeps it */
  { const e = getAmountError(pay0.amount); if (e) return { ok: false, error: e }; }
  const c = await cleanCorrectedPayment(db, pay0); if (c.error) return { ok: false, error: c.error };
  const p = c.p, { acct, meth, payee, ctype, xnote } = c.f;
  const td = tehranDay(), d0 = tehranDay(row.at), day = req.day == null || req.day === '' ? d0 : String(req.day);
  if (!isDay(day)) return { ok: false, error: 'تاریخ پرداخت درست نیست.' };
  if (day > td) return { ok: false, error: 'تاریخ پرداخت از امروز جلوتر است.' };
  const st = p.kind === row.kind ? row.st : p.kind === 'chq' ? 'wait' : 'ok';
  const old = snapshotPayment(row), nw = { day, kind: p.kind, part: p.part, amount: p.amount, due: p.due, no: p.no, bank: p.bank, pos: p.pos, acct, meth, payee, ctype, xnote, note: p.note, st };
  if (PAYMENT_HISTORY_FIELDS.concat(['day']).every(k => String(old[k] == null ? '' : old[k]) === String(nw[k] == null ? '' : nw[k]))) return { ok: true, same: 1 };
  { const e = await getCorrectionDayError(db, role, [[d0, row.kind === 'cash'], [day, p.kind === 'cash']]); if (e) return { ok: false, error: e }; }
  /* a payment that backs a refund of this file cannot drop below it */
  const okOld = row.st === 'ok' ? Number(row.amount) || 0 : 0, okNew = st === 'ok' ? p.amount : 0;
  if (okNew < okOld) {
    const { rf, short } = await refundCover(db, row.plan, okOld - okNew);
    if (short) return { ok: false, error: 'استرداد ثبت‌شده‌ی این بیمار (' + formatPersianNumber(rf) + ' تومان) به این پرداخت تکیه دارد؛ با این اصلاح دریافتی‌ها از آن کمتر می‌شود. اول استرداد را بررسی کنید. چیزی تغییر نکرد.' };
  }
  const at = day === d0 ? row.at : new Date(Date.parse(row.at) + (Date.parse(day + 'T12:00:00Z') - Date.parse(d0 + 'T12:00:00Z'))).toISOString(), now = nowIso(), by = getPaymentRecorderName(req);
  /* a cashed / bounced cheque keeps the day it was cashed / bounced; only a corrected amount or payee writes that voucher again, on the same day */
  const done = row.kind === 'chq' && p.kind === 'chq' && ['ok', 'bounce'].includes(row.st), cday = done ? getChequeStatusDay(row) : '', cver = (Number(row.cver) || 0) + (done && (old.amount !== nw.amount || String(old.payee) !== nw.payee) ? 1 : 0);
  const ticked = isSameTransfer(row, p.amount, acct); /* another amount, account or method has to be looked up in the account again */
  const u = await db.prepare(`UPDATE pays SET kind=?, part=?, amount=?, due=?, no=?, bank=?, at=?, note=?, pos=?, meth=?, acct=?, payee=?, ctype=?, xnote=?, xok=CASE WHEN ? THEN xok ELSE '' END, xokby=CASE WHEN ? THEN xokby ELSE '' END, st=?, upd=?, cday=?, cver=?, ed=COALESCE(ed,0)+1 WHERE id=? AND st<>'del' AND COALESCE(upd,'')=?`)
    .bind(p.kind, p.part, p.amount, p.due, p.no, p.bank, at, p.note, p.pos, meth, acct, payee, ctype, xnote, ticked ? 1 : 0, ticked ? 1 : 0, st, now, cday, cver, row.id, row.upd || '').run();
  if (!u.meta.changes) return { ok: false, error: 'این پرداخت هم‌زمان تغییر کرد؛ پرونده را دوباره باز کنید.' };
  const ops = [preparePaymentHistoryInsert(db, row, 'edit', why, by, role, old, nw), prepareFinanceEventInsert(db, row.plan, 'payEdit', 'اصلاح پرداخت' + paymentPartTitle(nw.part), describePaymentChanges(old, nw).concat(row.xok && !ticked ? [TRANSFER_CHECK_CLEARED] : []).join(' · ') + ' — دلیل: ' + why, by, role), bumpQueueVersion(db)];
  /* a closed cash day the manager corrected: its expected cash moves by the cash that moved on it (its count stays), so its «کسری / اضافه» is right */
  const sh = {}; if (row.kind === 'cash' && row.st !== 'del') sh[d0] = (sh[d0] || 0) - (Number(row.amount) || 0); if (p.kind === 'cash') sh[day] = (sh[day] || 0) + p.amount;
  ops.push(...closedCashOps(db, sh));
  await db.batch(ops);
  for (const d of Object.keys(sh)) { try { await cashCarry(db, d); } catch (e) { } }
  try { if (String(row.plan).startsWith('arc-')) await syncPaperFileBalance(db, row.plan); } catch (e) { }
  FIN_SYNC_AT = 0;
  return { ok: true, plan: row.plan, old, pay: nw };
}
