/* editing a confirmed plan corrects the recorded deposit «بیعانه» (owner, 2026-11-26) */
/* The deposit typed at the consultation becomes a pays row only once (enqueueConsultationDeposit, pid 'dep-<id36>-f'); editing the plan later
   never touched it, so the patient PDF and the debt kept the first amount. correctDeposit(id, amount = the new total deposit):
   - higher: one more row «بیعانه (تکمیلی)» for the difference, today (the first day's cash report stays as it was);
   - lower / 0: the newest deposit rows are voided with the usual guards (closed cash day, locked period, refunds) and a
     corrected row with the remainder keeps the original date; if anything fails, every voided row is put back.
   The debt follows by itself (loadPatientBalance counts pays). Roles: consultant, manager, reception. Written to the patient history.
   only the consultation-deposit chain is counted and changed ('dep-<id36>-f' and correctDeposit's own
   '-x…' / '-c…' rows); reception's «فقط بیعانه» rows ('dep-<id36>-<8 chars>') are other money and are never touched.
   req.prev = the plan's deposit before the edit: if the chain is neither the new amount nor prev, nothing is changed.
   A page that sends no prev (a tab from before fa1) and a patient who never had a chain row: prev is the deposit stored in the plan.
   A row re-entered after a delete ('…-f-r1', addPayment fx3) is the chain too. No live chain row but another live «بیعانه» row of this
   patient (reception's): a deposit typed in the plan is refused, it would be the same money a second time.
   audit2 #5 (M2): the consultation deposit of the first confirm was never recorded (cash day closed, network): req.fill with the same amount as the plan
   (prev = amount = the deposit stored in the plan) and no chain row ever (live or voided) records it now as the chain's first row 'dep-<id36>-f',
   with the usual addPayment guards (closed cash day …); reception's own «بیعانه» rows still refuse it. audit2 M2 review: fill only for the consultant (and reception
   on the consent sheet of a referral to the surgeon, req.forReferral, where the deposit is asked about) and only while the plan's live non-cheque payments are less than the deposit (else the money may be in the file under another note: the old refusal).
   On that consent sheet the person sees the other payments and answers that this deposit is taken: they do not refuse it, as at the first confirm. */
/* a row of the consultation deposit's own chain, by its id */
const isConsultationDepositRow = (planId, payId) => { const pre = 'dep-' + String(planId).slice(0, 36) + '-', id = String(payId); return id.startsWith(pre) && /^(f|[xc][0-9a-z]{8,})(-r\d+)?$/.test(id.slice(pre.length)); };
async function correctDeposit(db, req, role) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const amt = Number(req.amount); if (!Number.isFinite(amt) || amt < 0 || amt !== Math.floor(amt)) return { ok: false, error: 'مبلغ بیعانه درست نیست.' };
  const pre = 'dep-' + o.id.slice(0, 36) + '-', by = trimToLength((req.pay || {}).by, 40) || '', chain = r => isConsultationDepositRow(o.id, r.id);
  const rows = ((await db.prepare(`SELECT * FROM pays WHERE plan=? AND st<>'del' AND kind<>'chq' AND substr(id,1,?)=? AND note LIKE '%بیعانه%' ORDER BY at, id`).bind(o.id, pre.length, pre).all()).results || []).filter(r => chain(r));
  const old = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0), d = amt - old;
  if (!d) return { ok: true, same: 1, from: old, to: amt };
  let prev = null, other = 0, fill = false;
  if (req.prev != null) { prev = Number(req.prev); if (!Number.isFinite(prev) || prev < 0 || prev !== Math.floor(prev)) return { ok: false, error: 'مبلغ بیعانه درست نیست.' }; }
  if (!rows.length) { /* nothing live on the chain: look at every deposit-id row of this patient, voided ones too */
    const all = (await db.prepare(`SELECT id, st, amount, note FROM pays WHERE plan=? AND kind<>'chq' AND substr(id,1,?)=?`).bind(o.id, pre.length, pre).all()).results || [];
    if (prev == null && !all.some(chain)) { let pd = {}; try { pd = (JSON.parse(o.data || '{}') || {}).pay || {}; } catch (e) { } prev = parseInt(toEnglishDigits(pd.rcv).replace(/[^\d]/g, ''), 10) || 0; }
    else if (req.fill && (role === 'consultant' || (role === 'staff' && req.forReferral)) && prev === amt && amt > 0 && !all.some(chain)) { let pd = {}; try { pd = (JSON.parse(o.data || '{}') || {}).pay || {}; } catch (e) { } fill = (parseInt(toEnglishDigits(pd.rcv).replace(/[^\d]/g, ''), 10) || 0) === amt;
      /* audit2 M2 review: never when the plan's live payments (no cheques) already reach the deposit: it may be in the file under another note */
      /* a credit transfer between files (kind 'tr') is never the consultant's deposit: it does not count here (a transfer in would hide a deposit not yet recorded) */
      if (fill && !req.forReferral) { const pd2 = await db.prepare("SELECT COALESCE(SUM(amount),0) s FROM pays WHERE plan=? AND st<>'del' AND kind NOT IN ('chq','tr')").bind(o.id).first(); if ((Number(pd2 && pd2.s) || 0) >= amt) fill = false; } }
    other = all.filter(r => r.st !== 'del' && !chain(r) && String(r.note || '').includes('بیعانه')).reduce((s, r) => s + (Number(r.amount) || 0), 0);
  }
  if (prev != null && !fill) { /* the deposit was recorded another way: changing rows here would lose or double count money */
    if (old !== prev) return { ok: false, error: 'بیعانه‌ی ثبت‌شده‌ی مشاوره (' + formatToman(old) + ') با بیعانه‌ی قبلی طرح (' + formatToman(prev) + ') یکی نیست. مبلغ بیعانه را به ' + formatToman(prev) + ' برگردانید و دریافتی را در «پرداخت‌ها» اصلاح کنید.' };
  }
  if (other > 0) return { ok: false, error: 'بیعانه‌ی این بیمار قبلاً جدا از مشاوره ثبت شده است (' + formatToman(other) + ') و دوباره ثبت نمی‌شود. مبلغ بیعانه را ' + (prev != null ? 'به ' + formatToman(prev) + ' ' : '') + 'برگردانید و دریافتی تازه را در «پرداخت‌ها» ثبت کنید.' };
  const done = async (txt, extra) => { FIN_SYNC_AT = 0; VOUCHER_SYNC_FINGERPRINT = ''; await bumpQueueVersion(db).run(); try { await prepareFinanceEventInsert(db, o.id, 'dep1', 'بیعانه اصلاح شد', formatToman(old) + ' → ' + formatToman(amt) + (txt ? ' — ' + txt : ''), by, role).run(); } catch (e) { } return Object.assign({ ok: true, from: old, to: amt }, extra); };
  /* audit2 money R2-B (round 2): the fill carries the day the consultant says the money was received (rcvDay, the dialog's date, today by default):
     only from the plan's first save on the server (createdAt, minus PAY_RCV_BACK) to today; a past day goes to addPayment as rcvAt (12:00 Tehran, or just inside addPayment's lower bound on the plan's first day)
     with that day's guards (closed cash day, held gap day, locked period); today (or no rcvDay: an older page) = now. */
  let rcvAt;
  if (fill && req.rcvDay != null && String(req.rcvDay) !== '') { const rd = String(req.rcvDay), td = tehranDay(), c0 = Date.parse(String(o.createdAt || ''));
    if (!isDay(rd)) return { ok: false, error: 'تاریخ دریافت بیعانه درست نیست.' };
    if (rd > td) return { ok: false, error: 'تاریخ دریافت بیعانه (' + formatJalaliDateOrText(rd) + ') از امروز جلوتر است؛ بیعانه ثبت نشد.' };
    const lo = Number.isFinite(c0) ? tehranDay(new Date(c0 - PAY_RCV_BACK)) : td;
    if (rd < lo) return { ok: false, error: 'تاریخ دریافت بیعانه (' + formatJalaliDateOrText(rd) + ') پیش از ثبت این طرح (' + formatJalaliDateOrText(lo) + ') است؛ بیعانه ثبت نشد. تاریخ درست را بنویسید.' };
    if (rd < td) rcvAt = new Date(Math.max(Date.parse(rd + 'T08:30:00.000Z'), Number.isFinite(c0) ? c0 - PAY_RCV_BACK + 1000 : 0)).toISOString(); }
  if (d > 0) {
    const r = await addPayment(db, { id: o.id, pid: pre + (fill ? 'f' : 'x' + Date.now().toString(36)), rcvAt, pay: Object.assign({}, req.pay || {}, { amount: d, part: 's', note: fill ? 'بیعانه' : 'بیعانه (تکمیلی)' }) });
    if (!r || !r.ok) return r || { ok: false, error: 'ثبت بیعانه ناموفق بود.' };
    return done(fill ? 'بیعانه‌ی ثبت‌نشده‌ی مشاوره ثبت شد' : 'بیعانه‌ی تکمیلی ' + formatToman(d), { added: d, id: r.id, fill: fill ? 1 : undefined });
  }
  let need = -d; const voided = [];
  const undo = async () => { for (const v of voided) await db.prepare('UPDATE pays SET st=?, note=?, upd=? WHERE id=?').bind(v.st, v.note, nowIso(), v.id).run(); if (voided.length) { FIN_SYNC_AT = 0; VOUCHER_SYNC_FINGERPRINT = ''; await bumpQueueVersion(db).run(); } };
  for (const r of rows.slice().reverse()) {
    if (need <= 0) break;
    const x = await setLinkedPaymentStatus(db, { pid: r.id, st: 'del', note: 'اصلاح بیعانه: ' + old + ' → ' + amt }, role);
    if (!x || !x.ok) { await undo(); return { ok: false, error: x && x.rfAck ? 'این بیعانه پشتوانه‌ی استرداد ثبت‌شده‌ی بیمار است؛ اول استرداد را بررسی کنید.' : (x && x.error) || 'اصلاح بیعانه ممکن نشد.' }; }
    voided.push(r); need -= Number(r.amount) || 0;
  }
  const rest = -need, last = voided[voided.length - 1]; let nid = '';
  if (rest > 0 && last) {
    const xf = last.kind === 'card' && last.pos && last.meth === 'xfer' && last.acct; /* a card-to-card deposit keeps its method and destination account */
    const r = await addPayment(db, { id: o.id, pid: pre + 'c' + Date.now().toString(36), pay: { kind: last.kind, pos: last.pos || '', acct: last.acct || last.bank || '', bank: last.bank || '', part: last.part || 's', amount: rest, by: last.by || by, note: xf ? trimToLength('کارت‌به‌کارت به حساب ' + last.acct + ' · بیعانه', 300) : 'بیعانه' } });
    if (!r || !r.ok) { await undo(); return r || { ok: false, error: 'ثبت بیعانه‌ی اصلاح‌شده ناموفق بود.' }; }
    nid = r.id; await db.prepare(`UPDATE pays SET at=?${xf ? ", meth='xfer', acct=?" : ''} WHERE id=?`).bind(...[last.at].concat(xf ? [last.acct] : [], [nid])).run(); /* the corrected deposit keeps its original day */
  }
  return done(amt ? '' : 'بیعانه حذف شد', { voided: voided.length, id: nid });
}
