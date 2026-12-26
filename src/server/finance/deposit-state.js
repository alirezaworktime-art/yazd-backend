/* the deposit «بیعانه» typed in a plan: is it recorded, what was answered about it, and the one action that records it or keeps the answer */
/* Everybody who has to know whether the typed deposit is recorded reads this state (the referral to the surgeon, the ordinary confirm, the warning in the patient file, the
   correction of a deposit, the deposit sent from the queue of the page); nobody keeps a rule of its own.
   - recorded: the live rows of the consultation's own chain ('dep-<id36>-f', '-x…', '-c…') and every other live payment noted «بیعانه» (reception's, the accountant's).
     Cheques and credit transfers are never a deposit.
   - others: the other money received; it is shown beside the question and never answers it.
   - open: a typed amount that the recorded rows do not reach, and no stored answer for this exact amount. An agreed plan is no exception.
   - the answer «گرفته نشده یا قبلاً ثبت شده» is kept in the plan (pay.depNo: amount, by, who, at, sheet = the sheet it was given on, and what was recorded then); another amount, a payment voided after it, or less recorded than then opens the question again. */
const getDepositChainPrefix = planId => 'dep-' + String(planId).slice(0, 36) + '-';
/* a row of the consultation deposit's own chain, by its id */
const isConsultationDepositRow = (planId, payId) => { const pre = getDepositChainPrefix(planId), id = String(payId); return id.startsWith(pre) && /^(f|[xc][0-9a-z]{8,})(-r\d+)?$/.test(id.slice(pre.length)); };
/* the payments of a plan (rows of pays): chain = the live rows of the chain, voided = its deleted ones, separate = the live deposits recorded another way, others = other live money */
function splitDepositRows(planId, rows) {
  const money = (rows || []).filter(r => r && r.kind !== 'chq' && r.kind !== 'tr'), own = r => isConsultationDepositRow(planId, r.id), live = money.filter(r => r.st !== 'del');
  return { chain: live.filter(own), voided: money.filter(r => r.st === 'del' && own(r)), separate: live.filter(r => !own(r) && String(r.note || '').includes('بیعانه')), others: live.filter(r => !own(r) && !String(r.note || '').includes('بیعانه')), deleted: money.filter(r => r.st === 'del') };
}
const sumPaymentRows = rows => rows.reduce((t, r) => t + (Number(r.amount) || 0), 0);
/* typed: the amount of a form that is not saved yet; without it, the amount stored in the plan */
function describeDepositState(o, rows, typed) {
  const d = parseJsonOr(o.data, {}) || {}, pay = d.pay || {}, amount = typed === undefined || typed === null ? parseWholeNumber(pay.rcv) : parseWholeNumber(typed), R = splitDepositRows(o.id, rows);
  const chain = sumPaymentRows(R.chain), separate = sumPaymentRows(R.separate), recorded = chain + separate, a = pay.depNo && typeof pay.depNo === 'object' ? pay.depNo : null;
  const answered = !!a && Number(a.amount) === amount && recorded >= (Number(a.recorded) || 0) && !R.deleted.some(r => String(r.upd || '') > String(a.at || '')), missing = Math.max(0, amount - recorded);
  const lost = parseJsonOr(o.lost, {}) || {}, at = Date.parse(String(lost.at || d.ctotAt || ''));
  return { typed: amount, recorded, chain, separate, voided: sumPaymentRows(R.voided), others: sumPaymentRows(R.others), missing, answered: answered ? 1 : 0, answer: answered ? { at: String(a.at || ''), by: String(a.by || ''), who: String(a.who || ''), sheet: String(a.sheet || '') } : null, open: missing > 0 && !answered ? 1 : 0, day: tehranDay(Number.isFinite(at) ? new Date(at) : new Date()) };
}
const loadPlanPayments = async (db, planId) => (await db.prepare('SELECT * FROM pays WHERE plan=? ORDER BY at, id').bind(planId).all()).results || [];
const getDepositState = async (db, o, typed) => describeDepositState(o, await loadPlanPayments(db, o.id), typed);
/* the stored answer stays with its amount through every save of the plan; the page never brings one */
function keepDepositAnswer(old, nd) {
  const a = old && old.pay && old.pay.depNo; if (!nd.pay || typeof nd.pay !== 'object') return;
  if (a && Number(a.amount) === parseWholeNumber(nd.pay.rcv)) nd.pay.depNo = a; else delete nd.pay.depNo;
}

/* a payment noted «بیعانه» that is recorded as a separate deposit, on any form: why it could be the consultation deposit a second time, or ''.
   - the same amount was recorded by the consultation within the last minute (two people at the same moment);
   - seen = the recorded deposit the patient file showed to this person: it has changed since (the file was open from before the consultant's answer) */
async function findRepeatedDeposit(db, o, id, p, seen) {
  if (p.kind === 'chq' || !p.note.includes('بیعانه') || isConsultationDepositRow(o.id, id)) return null;
  const rows = await loadPlanPayments(db, o.id), s = describeDepositState(o, rows), since = new Date(Date.now() - 60e3).toISOString();
  if (seen != null && String(seen) !== '' && Number(seen) !== s.recorded) return { ok: false, deposit: s, error: 'بیعانه‌ی ثبت‌شده‌ی این بیمار از وقتی پرونده را باز کردید تغییر کرده است (پیش‌تر ' + formatPersianToman(seen) + '، حالا ' + formatPersianToman(s.recorded) + ')؛ این دریافت ثبت نشد تا یک پول دو بار شمرده نشود. پرداخت‌های پرونده‌ی تازه را ببینید؛ اگر این پول جداست، دوباره ثبت کنید.' };
  if (splitDepositRows(o.id, rows).chain.some(r => Number(r.amount) === p.amount && String(r.upd || '') > since)) return { ok: false, deposit: s, error: 'همین حالا بیعانه‌ی ' + formatPersianToman(p.amount) + ' این بیمار ثبت شد؛ دوباره ثبت نشد تا یک پول دو بار شمرده نشود. پرونده را تازه کنید؛ اگر این پول جداست، یک دقیقه بعد دوباره ثبت کنید.' };
  return null;
}

/* the time a deposit was received, from the day the person gives (today by default): only from the plan's first save on the server (createdAt, minus PAY_RCV_BACK) to today.
   A past day = 12:00 Tehran, or just inside the lower bound on the plan's first day; today = now. Answer: { rcvAt } or { error } */
function getDepositReceiptTime(o, rcvDay) {
  if (rcvDay == null || String(rcvDay) === '') return {};
  const rd = String(rcvDay), td = tehranDay(), c0 = Date.parse(String(o.createdAt || ''));
  if (!isDay(rd)) return { error: 'تاریخ دریافت بیعانه درست نیست.' };
  if (rd > td) return { error: 'تاریخ دریافت بیعانه (' + formatJalaliDateOrText(rd) + ') از امروز جلوتر است؛ بیعانه ثبت نشد.' };
  const lo = Number.isFinite(c0) ? tehranDay(new Date(c0 - PAY_RCV_BACK)) : td;
  if (rd < lo) return { error: 'تاریخ دریافت بیعانه (' + formatJalaliDateOrText(rd) + ') پیش از ثبت این طرح (' + formatJalaliDateOrText(lo) + ') است؛ بیعانه ثبت نشد. تاریخ درست را بنویسید.' };
  return rd < td ? { rcvAt: new Date(Math.max(Date.parse(rd + 'T08:30:00.000Z'), Number.isFinite(c0) ? c0 - PAY_RCV_BACK + 1000 : 0)).toISOString() } : {};
}
/* the answer to the deposit question, checked before anything is written.
   a = { taken: '1' | '0', amount, recorded, others (the amounts the person saw), seenAnswer (the time of the stored answer the person saw), sheet (the sheet the answer comes from), rcvDay, pay }; typed: the amount of a form that is not saved yet. Answer: { error }, { none: 1 } (nothing left to answer) or { write } for writeDepositAnswer */
async function checkDepositAnswer(db, o, a, role, typed) {
  const s = await getDepositState(db, o, typed), taken = String((a && a.taken) || ''), no = error => ({ error, state: s });
  /* recorded meanwhile (or by the first try, whose reply was lost): whoever says «گرفته نشده» is told once; with the new amounts in view the same answer goes on */
  if (!s.missing && s.typed && taken === '0' && (Number(a.recorded) || 0) !== s.recorded) return no('بیعانه‌ی ' + formatPersianToman(s.recorded) + ' در «پرداخت‌ها» ثبت است و همان می‌ماند؛ اگر گرفته نشده، حسابدار آن را در «پرداخت‌ها» باطل کند.');
  if (!s.missing || (s.answered && taken !== '1')) return { none: 1, state: s };
  /* somebody else answered «گرفته نشده یا قبلاً ثبت شده» since this person's question was opened: told once. The answer of the same sheet (its reply was lost) can be changed */
  if (s.answer && String(a.seenAnswer || '') !== s.answer.at && !(a.sheet && String(a.sheet) === s.answer.sheet)) return no(getDepositAnsweredMessage(s));
  if (taken !== '1' && taken !== '0') return no('بیعانه‌ی ' + formatPersianToman(s.typed) + ' در طرح نوشته شده ولی ثبت نیست؛ بگویید گرفته شده است یا نه. اگر این پرسش را نمی‌بینید، صفحه را تازه کنید.');
  if (Number(a.amount) !== s.typed) return no('مبلغ بیعانه‌ی این طرح ' + formatPersianToman(s.typed) + ' است، نه ' + formatPersianToman(Number(a.amount) || 0) + '؛ چیزی ثبت نشد. دوباره پاسخ بدهید.');
  if ((Number(a.recorded) || 0) !== s.recorded || (Number(a.others) || 0) !== s.others) return no('پرداخت‌های این پرونده با آنچه دیدید یکی نیست (بیعانه‌ی ثبت‌شده ' + formatPersianToman(s.recorded) + '، سایر دریافتی‌ها ' + formatPersianToman(s.others) + ')؛ بیعانه ثبت نشد. دوباره پاسخ بدهید.');
  if (taken === '0') return { write: { taken, by: a.by, amount: s.typed, recorded: s.recorded, sheet: trimToLength(a.sheet, 60) }, state: s };
  const pay = Object.assign({}, a.pay && typeof a.pay === 'object' ? a.pay : {}, { by: a.by || (a.pay || {}).by, amount: s.missing, part: 's', note: s.recorded ? 'بیعانه (تکمیلی)' : 'بیعانه' }), t = getDepositReceiptTime(o, a.rcvDay); if (t.error) return no(t.error);
  await ensurePaymentMigrations(db);
  if (!['cash', 'card'].includes(pay.kind)) return no('روش دریافت بیعانه را انتخاب کنید.');
  { const e = getAmountError(pay.amount) || await getReceiptDayError(db, t.rcvAt, pay.kind, role); if (e) return no(e); }
  if (pay.kind === 'card' && pay.pos) { await initCardReaders(db); if (!(await db.prepare(`SELECT id FROM fin_bank WHERE id=? AND kind='pos'`).bind(String(pay.pos)).first())) return no('کارتخوان انتخاب‌شده پیدا نشد.'); }
  return { write: { taken, amount: s.typed, recorded: s.recorded, answerAt: s.answer ? s.answer.at : '', rcvAt: t.rcvAt, pay }, state: s };
}
/* writes a checked answer: the missing part of the deposit as one row of the chain, or «گرفته نشده یا قبلاً ثبت شده» in the plan. The id of the row depends only on the
   rows that are there, so two people who answer together write one row. A deposit recorded since the answer was checked (reception's payment sheet at the same moment) refuses it */
const DEPOSIT_RECORDED_MEANWHILE = 'همین حالا بیعانه‌ی این بیمار در «پرداخت‌ها» تغییر کرد؛ پاسخ شما ثبت نشد تا یک پول دو بار شمرده نشود. مبلغ‌ها را دوباره ببینید.';
const getDepositAnsweredMessage = s => 'برای بیعانه‌ی ' + formatPersianToman(s.typed) + ' این بیمار، ' + (s.answer.by || 'یک همکار') + (s.answer.who && s.answer.who !== s.answer.by ? ' (' + s.answer.who + ')' : '') + ' در ' + formatJalaliMoment(s.answer.at) + ' پاسخ داده است: «گرفته نشده یا قبلاً ثبت شده». بیعانه ثبت نشد تا یک پول دو بار شمرده نشود؛ اگر این پول جداست، دوباره پاسخ بدهید یا آن را در «پرداخت‌ها» ثبت کنید.';
async function writeDepositAnswer(db, id, w, role, who) {
  const by = trimToLength((w.pay || {}).by || w.by, 40) || '', event = (title, detail) => prepareFinanceEventInsert(db, id, 'dep1', title, detail, by, role);
  if (w.taken === '0') {
    if ((await getDepositState(db, { id }, w.amount)).recorded !== w.recorded) return { ok: false, error: DEPOSIT_RECORDED_MEANWHILE };
    const at = nowIso(); await db.batch([db.prepare(`UPDATE plans SET data=json_set(data,'$.pay.depNo',json(?)) WHERE id=? AND json_valid(data)`).bind(JSON.stringify({ amount: w.amount, by, who: trimToLength(who, 60) || '', at, recorded: w.recorded, sheet: w.sheet || '' }), id), bumpQueueVersion(db)]);
    try { await event('پاسخ پرسش بیعانه', formatToman(w.amount) + ' — گرفته نشده یا قبلاً ثبت شده است').run(); } catch (e) { }
    return { ok: true, taken: '0' };
  }
  const rows = await loadPlanPayments(db, id), n = rows.filter(r => isConsultationDepositRow(id, r.id)).length;
  const r = await addPayment(db, { id, pid: getDepositChainPrefix(id) + (n ? 'x' + String(n).padStart(8, '0') : 'f'), rcvAt: w.rcvAt, pay: w.pay, _role: role }, { amount: w.amount, recorded: w.recorded, answerAt: w.answerAt });
  if (!r || !r.ok) return r || { ok: false, error: 'ثبت بیعانه ناموفق بود.' };
  FIN_SYNC_AT = 0; VOUCHER_SYNC_FINGERPRINT = ''; await bumpQueueVersion(db).run();
  try { if (!r.dup) await event('بیعانه اصلاح شد', formatToman(w.amount - w.pay.amount) + ' → ' + formatToman(w.amount) + ' — بیعانه‌ی ثبت‌نشده‌ی مشاوره ثبت شد').run(); } catch (e) { }
  return { ok: true, taken: '1', from: w.amount - w.pay.amount, to: w.amount, added: r.dup ? 0 : w.pay.amount, id: r.id, fill: 1 };
}
/* the question answered on its own (a plan that needs no new confirm, or the ordinary confirm of an agreed plan: req.typed = the deposit in the consultant's form, saved right after) */
async function answerDepositQuestion(db, req, role) {
  if (role !== 'consultant' && !(role === 'staff' && req.forReferral)) return { ok: false, error: 'پاسخ پرسش بیعانه با مشاور است (پذیرش فقط هنگام ارجاع به جراح).' };
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const c = await checkDepositAnswer(db, o, Object.assign({ taken: '1' }, req), role, role === 'consultant' && !req.forReferral ? req.typed : null); /* a page from before the question has no «taken»: it only recorded */
  if (c.error) return { ok: false, error: c.error, deposit: c.state };
  if (c.none) return { ok: true, same: 1, from: c.state.recorded, to: c.state.recorded };
  return writeDepositAnswer(db, o.id, c.write, role, (req._user || {}).name);
}
