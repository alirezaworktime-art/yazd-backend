/* correcting a recorded payment with a reason (reception, the accountant, the manager) */
/* ---------- payment corrections (owner, 2026-12-20)
   (1) correctPayment: reception, the accountant or the manager corrects a recorded payment of the patient (amount, day, cash / card reader / card-to-card /
       cheque and its fields, part, note) with a reason. The row keeps its id (cheque status, refunds and the accounting voucher follow it); the version
       before, who, when and why go to pay_hist and the patient history. A payment of a closed accounting period or of a closed cash day: only the manager
       (the stored expected cash of that closed day moves by the same amount, the next closed days follow by cashCarry / syncVouchers). A payment that backs a
       refund cannot drop below it. A share of a joint payment is corrected with the whole payment, in both files (correctJointPayment, finance/joint-payment-edit.js);
       a credit transfer and a paper-file payment are not corrected here.
       Several receipts of one file at once (op 'many', owner, 2026-12-29) go through the same checks and are written in one batch: all of them or none (correctSeveralPayments).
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
  if (req.op === 'many') return correctSeveralPayments(db, req, role);
  const c = await prepareCorrectedPayment(db, req, role); if (!c.write) return c;
  return (await writeCorrectedPayments(db, [c.write])) || c.write.out;
}
/* every receipt that was changed in the receipts sheet, with one reason: req.rows = [{ pid, v, day, pay, joint }] of the file req.id. All are checked first; a refused one is named in
   refused: [{ pid, error }] and then nothing is written. v = the row as the form read it (getPaymentVersion): a form sent again after its answer was lost never corrects twice */
async function correctSeveralPayments(db, req, role) {
  const L = Array.isArray(req.rows) ? req.rows.filter(x => x && typeof x === 'object') : [], pids = L.map(x => trimToLength(x.pid, 80)), bad = [], W = [], recs = {};
  if (!L.length || L.length > 60 || new Set(pids).size !== L.length) return { ok: false, error: 'ردیف‌های اصلاح درست نیست؛ صفحه را تازه کنید. چیزی تغییر نکرد.' };
  for (let i = 0; i < L.length; i++) {
    const x = L[i], pid = pids[i], row = await db.prepare('SELECT * FROM pays WHERE id=?').bind(pid).first();
    const c = row && row.plan !== String(req.id || '') ? { error: 'این پرداخت از این پرونده نیست.' } : await prepareCorrectedPayment(db, { pid, day: x.day, pay: x.pay, joint: x.joint, reason: req.reason, by: req.by, _user: req._user }, role, recs);
    if (c.error) { bad.push({ pid, error: c.error }); continue; }
    if (!c.write) continue;
    if (!c.write.joint && String(x.v || '') !== getPaymentVersion(row)) { bad.push({ pid, error: PAYMENT_CHANGED }); continue; }
    W.push(Object.assign(c.write, { pid }));
  }
  /* two receipts of one joint payment: the part a re-split moved is measured against both of them, so they are corrected one after the other */
  for (const w of W) if (w.joint && w.joint.moved && W.some(y => y !== w && y.joint && y.joint.jid === w.joint.jid)) bad.push({ pid: w.pid, error: 'بخشی از این پرداخت مشترک با «تقسیم دوباره» جابه‌جا شده است؛ دریافتی‌های آن را یکی‌یکی اصلاح و ثبت کنید.' });
  if (bad.length) return { ok: false, error: 'هیچ اصلاحی ثبت نشد؛ ' + (bad.length > 1 ? formatPersianNumber(bad.length) + ' ردیف ایراد دارد.' : bad[0].error), refused: bad };
  if (!W.length) return { ok: true, same: 1, n: 0 };
  return (await writeCorrectedPayments(db, W)) || { ok: true, n: W.length, plans: [...new Set(W.flatMap(w => w.cuts.map(c => c.plan)))] };
}
const PAYMENT_CHANGED = 'این پرداخت هم‌زمان تغییر کرد؛ پرونده را دوباره باز کنید.';
const getPaymentVersion = row => [row.st || '', row.upd || '', Number(row.ed) || 0].join(':');
/* first in the batch: an error (so nothing of the batch is written) unless the row is still the one that was read */
const paymentIsStill = (db, row) => db.prepare("SELECT CASE WHEN EXISTS (SELECT 1 FROM pays WHERE id=? AND COALESCE(st,'')=? AND COALESCE(upd,'')=?) THEN 1 ELSE json(?) END ok").bind(row.id, row.st || '', row.upd || '', 'payment changed');
/* writes prepared corrections in one batch, all or nothing; answers only a refusal. Each one: still (its guard), changed (what to say when the guard stops it), ops, cash = { day: cash in (+) / out (−) },
   cuts = [{ plan, cut, who }] (received money each file loses; summed, so a receipt lowered beside another one raised is judged by both), after (what follows the write), out (the answer of a single one) */
async function writeCorrectedPayments(db, W) {
  /* a payment that backs a refund of its file cannot drop below it */
  const cuts = {}; for (const c of W.flatMap(w => w.cuts)) { const x = cuts[c.plan] = cuts[c.plan] || { cut: 0, who: c.who }; x.cut += c.cut; }
  for (const plan of Object.keys(cuts)) { const x = cuts[plan]; if (!(x.cut > 0)) continue;
    const { rf, short } = await refundCover(db, plan, x.cut); if (!short) continue;
    return { ok: false, error: 'استرداد ثبت‌شده‌ی ' + (x.who ? '«' + x.who + '»' : 'این بیمار') + ' (' + formatPersianNumber(rf) + ' تومان) به این پرداخت تکیه دارد؛ با این اصلاح دریافتی‌ها' + (x.who ? 'ی آن پرونده از استرداد' : ' از آن') + ' کمتر می‌شود. اول استرداد را بررسی کنید. چیزی تغییر نکرد.' }; }
  /* a closed cash day the manager corrected: its expected cash moves by the cash that moved on it (its count stays), so its «کسری / اضافه» is right */
  const cash = {}; for (const w of W) for (const d of Object.keys(w.cash)) cash[d] = (cash[d] || 0) + w.cash[d];
  try { await db.batch([...W.map(w => w.still), ...closedCashOps(db, cash), ...W.flatMap(w => w.ops), bumpQueueVersion(db)]); }
  catch (e) { if (/malformed JSON/i.test(String(e && e.message))) return { ok: false, error: W.length > 1 ? 'یکی از این پرداخت‌ها هم‌زمان تغییر کرد؛ پرونده را دوباره باز کنید. چیزی ثبت نشد.' : W[0].changed }; throw e; }
  FIN_SYNC_AT = 0;
  for (const d of Object.keys(cash)) { try { await cashCarry(db, d); } catch (e) { } }
  for (const w of W) await w.after();
  return null;
}
/* one correction after every check, nothing written yet: { ok: false, error }, { ok: true, same: 1 } or { write } (writeCorrectedPayments).
   recs: the split records already changed by the other corrections of the same batch */
async function prepareCorrectedPayment(db, req, role, recs = {}) {
  const row = await db.prepare('SELECT * FROM pays WHERE id=?').bind(trimToLength(req.pid, 80)).first();
  if (!row) return { ok: false, error: 'این پرداخت پیدا نشد.' };
  if (row.st === 'del') return { ok: false, error: 'این پرداخت باطل شده است و اصلاح نمی‌شود.' };
  if (row.kind === 'tr') return { ok: false, error: 'انتقال بستانکاری اصلاح نمی‌شود؛ آن را برگردانید و دوباره ثبت کنید.' };
  if (!['cash', 'card', 'chq'].includes(row.kind)) return { ok: false, error: 'پرداخت پرونده‌ی کاغذی از ویرایش همان پرونده‌ی کاغذی اصلاح می‌شود.' };
  if (row.grp || /^jt-/.test(String(row.id))) return req.joint && typeof req.joint === 'object' ? prepareCorrectedJointPayment(db, req, row, role, recs) : { ok: false, error: 'این سهمی از پرداخت مشترک دو پرونده است و جدا اصلاح نمی‌شود؛ صفحه را تازه کنید و با «اصلاح» کل پرداخت را در هر دو پرونده درست کنید. چیزی تغییر نکرد.' };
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
  const okOld = row.st === 'ok' ? Number(row.amount) || 0 : 0, okNew = st === 'ok' ? p.amount : 0;
  const at = day === d0 ? row.at : new Date(Date.parse(row.at) + (Date.parse(day + 'T12:00:00Z') - Date.parse(d0 + 'T12:00:00Z'))).toISOString(), now = nowIso(), by = getPaymentRecorderName(req);
  /* a cashed / bounced cheque keeps the day it was cashed / bounced; only a corrected amount or payee writes that voucher again, on the same day */
  const done = row.kind === 'chq' && p.kind === 'chq' && ['ok', 'bounce'].includes(row.st), cday = done ? getChequeStatusDay(row) : '', cver = (Number(row.cver) || 0) + (done && (old.amount !== nw.amount || String(old.payee) !== nw.payee) ? 1 : 0);
  const ticked = isSameTransfer(row, p.amount, acct); /* another amount, account or method has to be looked up in the account again */
  const halves = row.xok && !ticked ? (await listSharesOfTransfer(db, row)).filter(x => x.id !== row.id && x.xok) : []; /* the other part of the same transfer in the bank */
  const ops = [...halves.map(x => db.prepare("UPDATE pays SET xok='', xokby='' WHERE id=?").bind(x.id)), db.prepare(`UPDATE pays SET kind=?, part=?, amount=?, due=?, no=?, bank=?, at=?, note=?, pos=?, meth=?, acct=?, payee=?, ctype=?, xnote=?, xok=CASE WHEN ? THEN xok ELSE '' END, xokby=CASE WHEN ? THEN xokby ELSE '' END, st=?, upd=?, cday=?, cver=?, ed=COALESCE(ed,0)+1 WHERE id=?`)
    .bind(p.kind, p.part, p.amount, p.due, p.no, p.bank, at, p.note, p.pos, meth, acct, payee, ctype, xnote, ticked ? 1 : 0, ticked ? 1 : 0, st, now, cday, cver, row.id),
    preparePaymentHistoryInsert(db, row, 'edit', why, by, role, old, nw), prepareFinanceEventInsert(db, row.plan, 'payEdit', 'اصلاح پرداخت' + paymentPartTitle(nw.part), describePaymentChanges(old, nw).concat(row.xok && !ticked ? [TRANSFER_CHECK_CLEARED] : []).join(' · ') + ' — دلیل: ' + why, by, role)];
  const sh = {}; if (row.kind === 'cash' && row.st !== 'del') sh[d0] = (sh[d0] || 0) - (Number(row.amount) || 0); if (p.kind === 'cash') sh[day] = (sh[day] || 0) + p.amount;
  return { write: { still: paymentIsStill(db, row), changed: PAYMENT_CHANGED, ops, cash: sh, cuts: [{ plan: row.plan, cut: okOld - okNew, who: '' }],
    after: async () => { try { if (String(row.plan).startsWith('arc-')) await syncPaperFileBalance(db, row.plan); } catch (e) { } }, out: { ok: true, plan: row.plan, old, pay: nw } } };
}
