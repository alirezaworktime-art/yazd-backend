/* recording a payment of a patient: cleaning its fields, checks, resends and the consultation deposit */
function cleanPay(p) { return addPaymentAccountNote(p, cleanPaymentFields(p)); }
function cleanPaymentFields(p) {
  p = p || {}; const kind = ['cash', 'card', 'chq'].includes(p.kind) ? p.kind : '';
  const amount = Math.max(0, Math.min(1e13, parseInt(toEnglishDigits(p.amount).replace(/[^\d]/g, ''), 10) || 0));
  return { kind, part: ['s', 'p'].includes(p.part) ? p.part : '', amount, due: kind === 'chq' && isDay(p.due) ? p.due : '', no: trimToLength(toEnglishDigits(p.no), 40), bank: trimToLength(p.bank, 60), note: trimToLength(p.note, 300), by: trimToLength(p.by, 60), pos: kind === 'card' ? trimToLength(p.pos, 40) : '' };
}
/* a cheque under an id that already holds a cheque with another number, bank or part is a different cheque, not a resend (audit payments/1) */
const PAY_CHQ_OTHER = 'چکی با همین سررسید و مبلغ قبلاً با شماره، بانک یا پارت دیگری ثبت شده است؛ این چک ثبت نشد. چک‌های پرونده را ببینید.';
const isDifferentCheque = (e, p) => p.kind === 'chq' && (String(e.no || '') !== p.no || String(e.bank || '') !== p.bank || String(e.part || '') !== p.part);
/* records a payment. First the checks (the payee of a typed cheque, the amount, the closed cash day, the card-to-card / cheque fields): a refusal returns
   at once. Then the payment itself, and after it «وصول مانده» closes when nothing is left to collect.
   audit2 M2 review: the consultation deposit 'dep-<id36>-f' (enqueueConsultationDeposit, kept in the page's send queue and sent again until recorded) is written only while
   the deposit has no row of its own: a chain row of correctDeposit ('-x…' / '-c…', any state) or a '-f' voided by correctDeposit answers dup (never a second deposit);
   a live «بیعانه» row of another kind (reception's) refuses it (the same money twice); every refusal of it is kept in the patient history (depmiss),
   so the patient file keeps warning. audit2 money R3 (#3): also when its '-f' row was deleted (no correctDeposit): a live manual «بیعانه» row (the accountant's
   re-entry) refuses it instead of re-entering it as '-f-r1'.
   answered: the deposit question was answered «گرفته شده» with the other rows in view (writeDepositAnswer; recorded = the deposit the person saw): the same receipt time and day guards, and
   only a deposit recorded or an answer given since then refuses it. The one from the queue is refused too when the question was answered «گرفته نشده یا قبلاً ثبت شده» for its amount,
   or for the amount the plan has by now (describeDepositState). A separate payment noted «بیعانه», from any form, goes through findRepeatedDeposit (req.depositSeen = the recorded deposit its file showed). */
const PAY_RCV_BACK = 30 * 60e3, PAY_RCV_FWD = 5 * 60e3; /* audit2 money R2-B: the margins of a deposit's receipt time (rcvAt) */
/* why money received on this day (at0 = the time of receipt, '' = now) cannot be recorded by this role: the cash day is closed, the accounting period is locked, a held gap day; '' = it can */
async function getReceiptDayError(db, at0, kind, role) {
  const td = tehranDay(), pday = at0 ? tehranDay(at0) : td;
  if (role !== 'accountant' && await isCashDayClosed(db, pday)) return getClosedCashDayMessage(pday);
  if (!at0 || pday >= td) return '';
  const set = await readAccountingSettings(db); if (set.lockDay && pday <= set.lockDay) return 'روز دریافت بیعانه (' + formatJalaliDateOrText(pday) + ') در دوره‌ی بسته‌شده‌ی حسابداری است؛ بیعانه ثبت نشد. حسابدار بررسی کند.';
  if (role !== 'accountant') { const hd = await cashHold(db, pday, kind === 'cash'); if (hd && hd !== pday) return cashHeldMsg(pday, hd, 'ثبت دریافت'); }
  return '';
}
async function addPayment(db, req, answered) {
  const depF = !!req && req.id != null && (!!answered || String(req.pid || '') === getDepositChainPrefix(req.id) + 'f');
  const miss = async r => { if (depF && r && r.ok === false && !/پیدا نشد/.test(String(r.error || ''))) { try { await prepareFinanceEventInsert(db, String(req.id), 'depmiss', 'بیعانه‌ی مشاوره ثبت نشد', formatToman((req.pay || {}).amount) + ' — ' + String(r.error || ''), (req.pay || {}).by || '', req._r5 || req._role || '').run(); } catch (e) { } } return r; };
  { const e = checkAndRememberChequePayee(req); if (e) return miss({ ok: false, error: e }); }
  /* M7 (amount), M2 (closed cash day: only the accountant, or a resend of a payment that exists) */
  await ensurePaymentMigrations(db);
  { const e = getAmountError(req.pay && req.pay.amount); if (e) return miss({ ok: false, error: e }); }
  const role = req._r5 || req._role || '';
  /* audit2 money R3 (#9): the queued consultation deposit carries the time the money was received (rcvAt); it is recorded on that day, and that day's
     cash-day guards apply (closed day, a held gap day, the locked accounting period). A day in the future (wrong device clock) is refused; it is never
     moved to another day silently. Without rcvAt (an older page): today. */
  let at0 = '';
  const ex = req.pid ? await db.prepare('SELECT st FROM pays WHERE id=?').bind(trimToLength(req.pid, 60)).first() : null;
  /* audit2 money R2-B (round 2): rcvAt is accepted only between the plan's first save on the server (createdAt, minus PAY_RCV_BACK) and now (plus
     PAY_RCV_FWD, a small clock difference); anything else is a wrong device clock: refused (depmiss, a lasting red bar), never recorded on a guessed day.
     A plan with no readable createdAt: only today. A resend of a deposit already recorded skips this (the answer is dup). */
  /* audit2 money R3-B (round 3): rcvAt comes from the device clock; a page that also sends its own clock at send time (sentAt) has rcvAt moved by the
     difference between this server's clock and the device's (Date.now() - sentAt) before the window applies, so a device clock minutes or hours off
     still records a deposit taken now on now (and one taken earlier, then sent, at its true time). Without a readable sentAt: rcvAt as it came. */
  if (depF && req.rcvAt != null && String(req.rcvAt) !== '' && !(ex && ex.st !== 'del')) { let t = Date.parse(String(req.rcvAt)); if (!Number.isFinite(t)) return miss({ ok: false, error: 'زمان دریافت بیعانه درست نیست؛ بیعانه ثبت نشد.' });
    { const s = req.sentAt != null && String(req.sentAt) !== '' ? Date.parse(String(req.sentAt)) : NaN; if (Number.isFinite(s)) t += Date.now() - s; }
    if (t > Date.now() + PAY_RCV_FWD || tehranDay(new Date(t)) > tehranDay()) return miss({ ok: false, error: 'زمان دریافت بیعانه از الان جلوتر است (ساعت دستگاه درست نیست)؛ بیعانه ثبت نشد. حسابدار آن را در «پرداخت‌ها» با روز درست ثبت کند.' });
    const o0 = await db.prepare('SELECT createdAt FROM plans WHERE id=?').bind(String(req.id)).first(), c0 = Date.parse(String((o0 && o0.createdAt) || ''));
    if (o0 && (Number.isFinite(c0) ? t < c0 - PAY_RCV_BACK : tehranDay(new Date(t)) !== tehranDay())) return miss({ ok: false, error: 'زمان دریافت بیعانه (' + formatJalaliDateOrText(tehranDay(new Date(t))) + ') پیش از ثبت این طرح است (ساعت دستگاه درست نیست)؛ بیعانه ثبت نشد. حسابدار آن را در «پرداخت‌ها» با روز درست ثبت کند.' });
    at0 = new Date(Math.min(t, Date.now())).toISOString(); }
  if (!(ex && ex.st !== 'del')) { const e = await getReceiptDayError(db, at0, (req.pay || {}).kind, role); if (e) return miss({ ok: false, error: e }); }
  const q = await mapCardTransferAccount(db, dropCardTransferMark(req.pay));
  const r = await (async req => { /* the payment itself; it works on a copy of the request whose pay is the mapped one */
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const p = cleanPay(req.pay);
  if (!p.kind) return { ok: false, error: 'نوع پرداخت را انتخاب کنید.' };
  if (!p.amount) return { ok: false, error: 'مبلغ را وارد کنید.' };
  if (p.kind === 'chq' && !p.due) return { ok: false, error: 'تاریخ سررسید چک را درست وارد کنید.' }; { const e1 = checkChequeDetails(p); if (e1) return { ok: false, error: e1 }; }
  if (p.pos) { await initCardReaders(db); if (!(await db.prepare(`SELECT id FROM fin_bank WHERE id=? AND kind='pos'`).bind(p.pos).first())) return { ok: false, error: 'کارتخوان انتخاب‌شده پیدا نشد.' }; }
  const now = nowIso(); let id = trimToLength(req.pid, 60) || uuid();
  { const ex0 = await db.prepare('SELECT plan, kind, amount, due, st, no, bank, part, note FROM pays WHERE id=?').bind(id).first(); /* fx3: a payment entered again after it was deleted gets a new id; a different payment under the same id is refused */
    if (answered && !(ex0 && ex0.st !== 'del')) { const s = await getDepositState(db, o, answered.amount); if (s.recorded !== answered.recorded) return { ok: false, error: DEPOSIT_RECORDED_MEANWHILE }; if (s.answer && s.answer.at !== answered.answerAt) return { ok: false, deposit: s, error: getDepositAnsweredMessage(s) }; }
    if (!(ex0 && ex0.st !== 'del')) { const e = await findRepeatedDeposit(db, o, id, p, req.depositSeen); if (e) return e; }
    if (depF && !answered) { /* audit2 M2 review: the consultation deposit from the queue of the page (see above) */
      const PR = await loadPlanPayments(db, o.id), R = splitDepositRows(o.id, PR), ch = R.chain.concat(R.voided).filter(r => r.id !== id), rc = sumPaymentRows(R.separate);
      if (ex0 && ex0.st === 'del' && (ch.length || /^اصلاح بیعانه/.test(String(ex0.note || '')))) return { ok: true, id, dup: true, skipped: 1 };
      if (ex0 && ex0.st !== 'del' && ex0.plan === o.id) return { ok: true, id, dup: true }; /* recorded; a later plan amount is the work of correctDeposit, not a second deposit */
      if (!ex0 && ch.length) return { ok: true, id: ch[0].id, dup: true, skipped: 1 };
      if ((!ex0 || ex0.st === 'del') && rc > 0) return { ok: false, error: 'بیعانه‌ی این بیمار جدا از مشاوره ثبت شده است (' + formatPersianToman(rc) + ')؛ بیعانه‌ی مشاوره خودکار ثبت نشد تا یک پول دو بار شمرده نشود. حسابدار بررسی کند و اگر جداست در «پرداخت‌ها» ثبت کند.' };
      { const s = describeDepositState(o, PR); if (s.answered && s.typed !== p.amount) return { ok: false, error: 'بیعانه‌ی این طرح به ' + formatPersianToman(s.typed) + ' تغییر کرده و برای آن پاسخ «گرفته نشده یا قبلاً ثبت شده» داده شده است؛ بیعانه‌ی ' + formatPersianToman(p.amount) + ' که در صف ارسال مانده بود خودکار ثبت نشد تا یک پول دو بار شمرده نشود. اگر این پول جداست، آن را در «پرداخت‌ها» ثبت کنید.' }; }
      if (describeDepositState(o, PR, p.amount).answered) return { ok: false, error: 'برای این بیعانه پاسخ «گرفته نشده یا قبلاً ثبت شده» داده شده است؛ خودکار ثبت نشد تا یک پول دو بار شمرده نشود. اگر این پول جداست، آن را در «پرداخت‌ها» ثبت کنید.' }; }
    if (ex0 && ex0.st === 'del') { const base = id.slice(0, 56) /* the end of the id tells the card readers of one receipt apart */; id = ''; for (let k = 1; k < 40 && !id; k++) { const c = base + '-r' + k, e = await db.prepare('SELECT plan, kind, amount, due, st, no, bank, part FROM pays WHERE id=?').bind(c).first(); if (!e) id = c; else if (e.st !== 'del') { if (e.plan === o.id && e.kind === p.kind && Number(e.amount) === p.amount && String(e.due || '') === String(p.due || '')) { if (isDifferentCheque(e, p)) return { ok: false, error: PAY_CHQ_OTHER }; return { ok: true, id: c, dup: true }; } return { ok: false, error: 'این پرداخت قبلاً دوباره ثبت شده است؛ صفحه را تازه کنید.' }; } } if (!id) return { ok: false, error: 'شناسه‌ی پرداخت تکراری است.' }; } /* fx4: the same id on every resend */
    else if (ex0 && (ex0.plan !== o.id || ex0.kind !== p.kind || Number(ex0.amount) !== p.amount || String(ex0.due || '') !== String(p.due || ''))) return { ok: false, error: 'این پرداخت قبلاً با مبلغ یا نوع دیگری ثبت شده است؛ صفحه را تازه کنید و دوباره ثبت کنید.' };
    else if (ex0 && isDifferentCheque(ex0, p)) return { ok: false, error: PAY_CHQ_OTHER };
    /* the installment-cheque id changed shape (plan-due-amount, now a key with number and part): the same cheque already in the file under the other shape is a resend, not a second cheque */
    else if (!ex0 && p.kind === 'chq' && /^ic-/.test(id)) { const tw = await db.prepare("SELECT id FROM pays WHERE plan=? AND kind='chq' AND st<>'del' AND id LIKE 'ic-%' AND amount=? AND due=? AND no=? AND COALESCE(bank,'')=? AND COALESCE(part,'')=? ORDER BY at LIMIT 1").bind(o.id, p.amount, p.due, p.no, p.bank, p.part).first(); if (tw) return { ok: true, id: tw.id, dup: true }; } }
  const ins = (await db.batch([bumpQueueVersion(db), ...closedCashOps(db, p.kind === 'cash' ? { [tehranDay(at0 || now)]: p.amount } : {}, 'NOT EXISTS (SELECT 1 FROM pays WHERE id=?)', id), db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, o.id, o.name || '', p.kind, p.part, p.amount, p.due, p.no, p.bank, p.kind === 'chq' ? 'wait' : 'ok', at0 || now, p.by, p.note, now, p.pos)])).pop();
  if (!ins.meta.changes) { const ex = await db.prepare('SELECT plan, kind, no, bank, part FROM pays WHERE id=?').bind(id).first(); if (!ex || ex.plan !== o.id || ex.kind !== p.kind) return { ok: false, error: 'شناسه‌ی پرداخت تکراری است؛ دوباره ثبت کنید.' }; if (isDifferentCheque(ex, p)) return { ok: false, error: PAY_CHQ_OTHER }; return { ok: true, id, dup: true }; }
  return { ok: true, id };
  })(Object.assign({}, req, { pay: q }));
  if (r && r.ok === false) await miss(r);
  /* M3: the card-to-card / cheque columns of a newly written payment; an error there is swallowed */
  if (r && r.ok && !r.dup && r.id) { try { await preparePaymentDetailsUpdate(db, r.id, q).run(); } catch (x) { } }
  try { if (r && r.ok && !r.dup && await settlePaidSurgeryDifference(db, String(req.id), (req.pay || {}).by, role)) r.settled = 1; } catch (e) { console.error('settle paid difference', e && e.message); }
  /* m18 (4): «وصول مانده» closes when nothing is left to collect (cheques in hand count as paid, as everywhere); an error there is swallowed */
  try { if (r && r.ok && req && req.id) { const tk = await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='collect' AND done=0").bind(String(req.id)).all();
    if (tk.results.length) { const o = await getRow(db, req.id), debt = o ? await loadFileDebt(db, o) : 1;
      if (!(debt > 0)) { const now = nowIso(); await db.batch([...tk.results.map(t => db.prepare("UPDATE tasks SET done=1, doneAt=?, note=?, by=? WHERE id=? AND done=0").bind(now, 'مانده پرداخت شد', trimToLength((req.pay || {}).by, 60), t.id)), bumpQueueVersion(db)]); r.collectClosed = tk.results.length; } } } } catch (e) { }
  return r;
}
/* a payment form sent again (same sendId) is answered with the first result; when the kind, amount or cheque / card fields were changed in between, the
   person is told that the first one is recorded and the new one is not */
const getPaymentAlreadySentMessage = a => 'این دریافت قبلاً با مبلغ ' + formatPersianNumber(Number(a) || 0) + ' تومان ثبت شده و تغییر شما ثبت نشد. پرونده را دوباره باز کنید و اگر لازم است همان دریافت را «اصلاح» کنید.';
async function addPaymentOncePerSend(db, req, fn) {
  const q = Object.assign({}, req.pay), p = cleanPay(q), key = [p.kind, p.part, p.amount, p.due, p.no, p.bank, p.pos, trimToLength(q.acct, 60), trimToLength(q.payee, 60), trimToLength(q.ctype, 20), trimToLength(q.day, 10)].concat(q.kind === 'card' && q.acct && cleanTransferNote(q.xnote) || []).join('|');
  const r = await runOncePerSendId(db, req.sendId, async () => { const a = await fn(); return a && a.ok ? Object.assign(a, { sent: key, amt: p.amount }) : a; }, 'payAdd');
  if (r && r.ok && r.sent && r.sent !== key) return { ok: false, error: getPaymentAlreadySentMessage(r.amt) };
  if (r) { delete r.sent; delete r.amt; }
  return r;
}
