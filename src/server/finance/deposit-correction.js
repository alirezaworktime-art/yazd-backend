/* editing a confirmed plan corrects the recorded deposit «بیعانه» (owner, 2026-11-26) */
/* The deposit typed at the consultation becomes a pays row only once (enqueueConsultationDeposit, pid 'dep-<id36>-f'); editing the plan later
   never touched it, so the patient PDF and the debt kept the first amount. correctDeposit(id, amount = the new total deposit):
   - higher: one more row «بیعانه (تکمیلی)» for the difference, today (the first day's cash report stays as it was);
   - lower / 0: the newest deposit rows are voided with the usual guards (closed cash day, locked period, refunds) and a
     corrected row with the remainder keeps the original date; if anything fails, every voided row is put back.
   The debt follows by itself (loadPatientBalance counts pays). Roles: consultant, manager, reception. Written to the patient history.
   only the consultation-deposit chain is counted and changed ('dep-<id36>-f' and correctDeposit's own
   '-x…' / '-c…' rows); reception's «فقط بیعانه» rows ('dep-<id36>-<8 chars>') are other money and are never touched.
   req.prev = the plan's deposit before the edit: if neither the chain nor the whole recorded deposit (a chain together with a separate part) is prev, nothing is
   changed; when the new amount is not reached by what is recorded, the refusal carries the state of the new amount and the page asks the deposit question for it.
   The whole deposit is prev, partly recorded by reception: a raise adds the difference, a decrease comes from the chain only (the separate part is corrected by the accountant).
   A page that sends no prev (a tab from before fa1) and a patient who never had a chain row: prev is the deposit stored in the plan.
   A row re-entered after a delete ('…-f-r1', addPayment fx3) is the chain too. No live chain row but another live «بیعانه» row of this
   patient (reception's): a deposit typed in the plan is refused, it would be the same money a second time.
   req.fill = the deposit question («گرفته شده» or «گرفته نشده یا قبلاً ثبت شده») is answered: answerDepositQuestion (finance/deposit-state.js). */
const getDepositCorrectionNote = (from, to) => 'اصلاح بیعانه: ' + from + ' → ' + to; /* on the rows voided by a decrease */
async function correctDeposit(db, req, role) {
  if (req.fill) return answerDepositQuestion(db, req, role);
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const amt = Number(req.amount); if (!Number.isFinite(amt) || amt < 0 || amt !== Math.floor(amt)) return { ok: false, error: 'مبلغ بیعانه درست نیست.' };
  const by = trimToLength((req.pay || {}).by, 40) || '', pre = getDepositChainPrefix(o.id), all = await loadPlanPayments(db, o.id), S = splitDepositRows(o.id, all), rows = S.chain, chain = sumPaymentRows(rows), separate = sumPaymentRows(S.separate), recorded = chain + separate;
  let prev = null;
  if (req.prev != null) { prev = Number(req.prev); if (!Number.isFinite(prev) || prev < 0 || prev !== Math.floor(prev)) return { ok: false, error: 'مبلغ بیعانه درست نیست.' }; }
  else if (!rows.length && !S.voided.length) prev = describeDepositState(o, []).typed; /* nothing ever on the chain and no prev from the page: the deposit stored in the plan */
  /* the typed deposit is the chain together with the separate part; prev = 0 or prev = the chain alone: the separate deposits are other money */
  const base = prev == null && rows.length ? describeDepositState(o, []).typed : prev, whole = separate > 0 && chain !== base && ((rows.length && recorded === base) || recorded === amt), old = whole ? recorded : chain, d = amt - old, other = whole || rows.length ? 0 : separate;
  /* the consultation part alone is already the new amount beside a separate deposit: nothing to do when it is the first time's own result (pressed again before the plan was saved) or
     the separate deposit is other money; else more is recorded than the new amount, and it is told below */
  const last0 = rows[rows.length - 1], repeated = amt > prev ? !!last0 && Number(last0.amount) === amt - prev : S.voided.some(r => String(r.note || '') === getDepositCorrectionNote(prev, amt));
  if (!d && (!separate || recorded === amt || !prev || repeated)) return { ok: true, same: 1, from: old, to: amt };
  if (prev != null) { /* the deposit was recorded another way: changing rows here would lose or double count money */
    if (old !== prev) return { ok: false, deposit: describeDepositState(o, all, amt), error: 'بیعانه‌ی ثبت‌شده‌ی مشاوره (' + formatPersianToman(chain) + ') با بیعانه‌ی قبلی طرح (' + formatPersianToman(prev) + ') یکی نیست. مبلغ بیعانه را به ' + formatPersianToman(prev) + ' برگردانید و دریافتی را در «پرداخت‌ها» اصلاح کنید.' + (separate ? ' ' + formatPersianToman(separate) + ' بیعانه جدا از مشاوره ثبت شده است.' : '') };
  }
  if (other > 0) return { ok: false, error: 'بیعانه‌ی این بیمار قبلاً جدا از مشاوره ثبت شده است (' + formatPersianToman(other) + ') و دوباره ثبت نمی‌شود. مبلغ بیعانه را ' + (prev != null ? 'به ' + formatPersianToman(prev) + ' ' : '') + 'برگردانید و دریافتی تازه را در «پرداخت‌ها» ثبت کنید.' };
  const done = async (txt, extra) => { FIN_SYNC_AT = 0; VOUCHER_SYNC_FINGERPRINT = ''; await bumpQueueVersion(db).run(); try { await prepareFinanceEventInsert(db, o.id, 'dep1', 'بیعانه اصلاح شد', formatToman(old) + ' → ' + formatToman(amt) + (txt ? ' — ' + txt : ''), by, role).run(); } catch (e) { } return Object.assign({ ok: true, from: old, to: amt }, extra); };
  if (d > 0) {
    const r = await addPayment(db, { id: o.id, pid: pre + 'x' + Date.now().toString(36), pay: Object.assign({}, req.pay || {}, { amount: d, part: 's', note: 'بیعانه (تکمیلی)' }) });
    if (!r || !r.ok) return r || { ok: false, error: 'ثبت بیعانه ناموفق بود.' };
    return done('بیعانه‌ی تکمیلی ' + formatToman(d), { added: d, id: r.id });
  }
  if (-d > chain) return { ok: false, error: formatPersianToman(separate) + ' از بیعانه‌ی این بیمار جدا از مشاوره ثبت شده است و از این‌جا کم نمی‌شود؛ بیعانه را کمتر از آن ننویسید. اگر آن مبلغ درست نیست، حسابدار آن را در «پرداخت‌ها» اصلاح کند.' };
  let need = -d; const voided = [];
  const undo = async () => { for (const v of voided) await db.prepare('UPDATE pays SET st=?, note=?, upd=? WHERE id=?').bind(v.st, v.note, nowIso(), v.id).run(); if (voided.length) { FIN_SYNC_AT = 0; VOUCHER_SYNC_FINGERPRINT = ''; await bumpQueueVersion(db).run(); } };
  for (const r of rows.slice().reverse()) {
    if (need <= 0) break;
    const x = await setLinkedPaymentStatus(db, { pid: r.id, st: 'del', note: getDepositCorrectionNote(old, amt) }, role);
    if (!x || !x.ok) { await undo(); return { ok: false, error: x && x.rfAck ? 'این بیعانه پشتوانه‌ی استرداد ثبت‌شده‌ی بیمار است؛ اول استرداد را بررسی کنید.' : (x && x.error) || 'اصلاح بیعانه ممکن نشد.' }; }
    voided.push(r); need -= Number(r.amount) || 0;
  }
  const rest = -need, last = voided[voided.length - 1]; let nid = '';
  if (rest > 0 && last) {
    const xf = last.kind === 'card' && last.pos && last.meth === 'xfer' && last.acct; /* a card-to-card deposit keeps its method, destination account and note; its amount is another one, so its tick «به حساب نشست» is not kept */
    const r = await addPayment(db, { id: o.id, pid: pre + 'c' + Date.now().toString(36), pay: { kind: last.kind, pos: last.pos || '', acct: last.acct || last.bank || '', bank: last.bank || '', part: last.part || 's', amount: rest, by: last.by || by, note: xf ? trimToLength('کارت‌به‌کارت به حساب ' + last.acct + ' · بیعانه', 300) : 'بیعانه' } });
    if (!r || !r.ok) { await undo(); return r || { ok: false, error: 'ثبت بیعانه‌ی اصلاح‌شده ناموفق بود.' }; }
    nid = r.id; await db.prepare(`UPDATE pays SET at=?${xf ? ", meth='xfer', acct=?, xnote=?" : ''} WHERE id=?`).bind(...[last.at].concat(xf ? [last.acct, last.xnote || ''] : [], [nid])).run(); /* the corrected deposit keeps its original day */
  }
  return done([amt ? '' : 'بیعانه حذف شد', voided.some(r => r.xok) ? TRANSFER_CHECK_CLEARED : ''].filter(Boolean).join(' · '), { voided: voided.length, id: nid });
}
