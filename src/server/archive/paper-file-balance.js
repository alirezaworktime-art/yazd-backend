/* payments of a paper file: dated earlier payments, their vouchers and the balance the file states */
const PAPER_VISIT_PAYMENT_METHODS = { cash: 'نقد', card: 'کارت', bank: 'واریز بانکی', chq: 'چک' };
function preparePaperVisitPayments(db, o, visits, who, now) {
  const ops = [db.prepare("UPDATE pays SET st='del', upd=? WHERE plan=? AND kind='arc' AND st<>'del'").bind(now, o.id)];
  (visits || []).forEach(v => { if (!(v.paid > 0)) return;
    ops.push(db.prepare('INSERT INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(uuid(), o.id, o.name || '', 'arc', 's', v.paid, '', v.no || '', PAPER_VISIT_PAYMENT_METHODS[v.method] || '', 'ok', v.day + 'T08:30:00.000Z', who, trimToLength('پرداخت قبلی (' + (PAPER_VISIT_PAYMENT_METHODS[v.method] || '') + ')' + (v.svc ? ' — ' + v.svc : '') + (v.note ? ' — ' + v.note : ''), 300), now, '')); });
  ops.push(bumpQueueVersion(db));
  return ops;
}

/* the earlier payments of a paper file (pays: the ids of those that are cut) are about to leave `less` toman less received. As with every received payment, what a refund of the file or money of
   it moved to another file relies on does not go → the refusal, or '' */
async function getPaperPaymentsCutError(db, plan, less, pays) {
  if (!(less > 0)) return '';
  const c = await refundCover(db, plan, less, pays, 1);
  return c.moved ? getMovedMoneyMessage(c.moved, 'پرداخت‌های این پرونده') : c.rf > 0 && c.short ? 'استرداد ثبت‌شده‌ی این بیمار (' + formatPersianNumber(c.rf) + ' تومان) به پرداخت‌های این پرونده تکیه دارد؛ با این تغییر دریافتی‌ها از آن کمتر می‌شود. اول استرداد را بررسی کنید. چیزی تغییر نکرد.' : '';
}
function cleanPaperPayments(P, td) {
  if (!Array.isArray(P)) return { pays: [] };
  if (P.length > 200) return { err: 'تعداد پرداخت‌ها بیش از حد است.' };
  const out = [], seen = {};
  for (const x of P) {
    if (!x || typeof x !== 'object') return { err: 'پرداخت نامعتبر است.' };
    const amount = parsePaperFileAmount(x.amount); if (!amount) return { err: 'مبلغ هر پرداخت را بنویسید.' };
    const day = isDay(x.day) ? x.day : ''; if (!day) return { err: 'تاریخ هر پرداخت را درست وارد کنید.' };
    if (day >= td) return { err: 'پرداخت‌های این بخش باید قبل از امروز باشند؛ پرداخت امروز را در «مالی بیماران» (صندوق امروز) ثبت کنید.' };
    const meth = PAPER_PAYMENT_METHODS[x.meth] ? x.meth : 'cash';
    if (meth === 'pos' && !trimToLength(x.pos, 40)) return { err: 'کارتخوان پرداخت ' + amount + ' را انتخاب کنید.' };
    if (meth === 'xfer' && !trimToLength(x.acct, 60)) return { err: 'حساب مقصد کارت‌به‌کارت پرداخت ' + amount + ' را انتخاب کنید.' };
    const id = /^[\w-]{6,60}$/.test(String(x.id || '')) ? String(x.id) : ''; if (!id || seen[id]) return { err: 'شناسه‌ی پرداخت نامعتبر است؛ صفحه را تازه کنید.' }; seen[id] = 1;
    out.push({ id, amount, day, meth, pos: meth === 'pos' ? trimToLength(x.pos, 40) : '', bank: meth === 'xfer' ? trimToLength(x.acct, 60) : meth === 'chq' ? trimToLength(x.bank, 60) : '', no: meth === 'chq' ? trimToLength(toTrimmedEnglishDigits(x.no), 40) : '', due: meth === 'chq' && isDay(x.due) ? x.due : '', note: trimToLength(x.note, 300) });
  }
  return { pays: out };
}
const formatPastPaymentNote = p => trimToLength('پرداخت قبلی (' + (PAPER_PAYMENT_METHODS[p.meth] || '') + (p.meth === 'xfer' && p.bank ? ' به حساب ' + p.bank : '') + ')' + (p.note ? ' — ' + p.note : ''), 300);
/* balance of a v6 paper file: implied (unknown) earlier payments when the file says settled / gives the remaining debt */
async function syncPaperFileBalance(db, id) {
  const o = await getRow(db, String(id || '')); if (!o) return; const d = parseJsonOr(o.data, {}) || {}, a = d.arc; if (!a || !a.v6) return;
  const entry = tehranDay(a.at || o.createdAt) || tehranDay();
  const p = await db.prepare(`SELECT kind, amount, st, at FROM pays WHERE plan=? AND st<>'del'`).bind(o.id).all();
  let paid = 0; for (const x of p.results) { if (!(x.kind === 'arc' || tehranDay(x.at) < entry)) continue; const v = Number(x.amount) || 0; if (x.st === 'ok') paid += v; else if (x.st === 'wait' && x.kind === 'chq') paid += v; }
  const net = Number(a.net) || 0, rem = a.rem == null || a.rem === '' ? null : Number(a.rem) || 0;
  const stated = !!a.settled || rem != null;
  const imp = a.settled ? Math.max(0, net - paid) : rem != null ? Math.max(0, net - paid - rem) : 0, want = paid + (!a.settled && rem != null ? rem : 0), vt = Math.max(net - imp, stated && want > net ? want : 0), over = vt - (net - imp);
  if (a.imp === imp && a.vt === vt && (Number(a.over) || 0) === over && (d.fx4c || Number(o.total) === vt)) return;
  a.imp = imp; a.vt = vt; a.over = over;
  const ops = [db.prepare('UPDATE plans SET data=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), nowIso(), o.id), bumpQueueVersion(db)];
  if (!d.fx4c) ops.push(db.prepare('UPDATE plans SET total=? WHERE id=?').bind(vt, o.id));
  await db.batch(ops); VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0;
}
/* the accounting vouchers of a v6 paper file: debt = cost − discount (discount on 4201 like the accountant's invoice), implied settlement */
function addPaperFileVouchers(want, o, d) {
  const a = d.arc || {}, cost = Number(a.cost) || 0, dc = Number(a.dc) || 0, dd = Number(a.dd) || 0, net = cost - dc - dd, imp = Number(a.imp) || 0, day = isDay(a.day) ? a.day : tehranDay(), party = partyOfPlan(o.id);
  const L = []; if (net > 0) L.push({ acc: '1106', dr: net, party, pname: o.name }); if (dc + dd) L.push({ acc: '4201', dr: dc + dd, note: 'تخفیف پرونده‌ی کاغذی — کلینیک ' + dc + ' / پزشک ' + dd }); if (cost) L.push({ acc: '3103', cr: cost });
  want.push(['arcc', o.id, [cost, dc, dd, day].join('|'), cost > 0 ? { day, desc: 'بدهی قبلی بیمار (پرونده‌ی کاغذی) — ' + (o.name || ''), lines: L } : null]);
  want.push(['arcc', o.id + ':s', imp + '|' + day, imp > 0 ? { day, desc: 'تسویه‌ی قبلی طبق پرونده‌ی کاغذی — ' + (o.name || ''), lines: [{ acc: '3103', dr: imp }, { acc: '1106', cr: imp, party, pname: o.name }] } : null]);
  { const over = Number(a.over) || 0; want.push(['arcc', o.id + ':o', over + '|' + day, over > 0 ? { day, desc: 'پرداخت قبلی بیشتر از تعرفه‌ی امروز (پرونده‌ی کاغذی) — ' + (o.name || ''), lines: [{ acc: '1106', dr: over, party, pname: o.name }, { acc: '3103', cr: over }] } : null]); }
}
const describePaperMoneyChange = (o, n) => {
  const t = []; if (!o) return '';
  if (o.cost !== n.cost) t.push('هزینه ' + o.cost + ' ← ' + n.cost);
  if (o.dc !== n.dc || o.dd !== n.dd) t.push('تخفیف کلینیک ' + o.dc + ' ← ' + n.dc + ' / پزشک ' + o.dd + ' ← ' + n.dd);
  if (o.settled !== n.settled) t.push(n.settled ? 'حساب تسویه است' : 'تیک «حساب تسویه است» برداشته شد');
  if (o.rem !== n.rem) t.push('مانده‌ی بدهی طبق پرونده ' + (o.rem == null ? '—' : o.rem) + ' ← ' + (n.rem == null ? '—' : n.rem));
  return t.join(' · ');
};
/* «مالی بیماران»: a payment dated before today is an earlier payment — not in today's cash box; posted against 3103 like paper payments */
/* a payment with an earlier date: amount digits only; a closed day is the accountant's; for a normal patient it is cash / POS money of that day, for a paper file
   (or when no patient is found) it is posted against 3103 */
async function savePastPayment(db, req, role) {
  await ensurePaymentMigrations(db);
  const e = checkAndRememberChequePayee(req) || getAmountError(req.pay && req.pay.amount); if (e) return { ok: false, error: e }; /* q10: a typed cheque payee, as in addPayment */
  { const o = await getRow(db, String(req.id || ''));
    if (o) {
      const d = parseJsonOr(o.data, {}) || {}, paper = String(o.id).startsWith('arc-') || !!(d.h && d.h.arc), q0 = dropCardTransferMark(req.pay || {}), day = q0.day, td = tehranDay();
      if (isDay(day) && day < td && role !== 'accountant' && (!paper || q0.kind === 'chq') && await isCashDayClosed(db, day)) return { ok: false, error: getClosedCashDayMessage(day) };
      if (isDay(day) && day < td && role !== 'accountant' && !paper) { const hd = await cashHold(db, day, q0.kind === 'cash'); if (hd && hd !== day) return { ok: false, error: cashHeldMsg(day, hd, 'ثبت دریافت') }; } /* fa1 K */
      if (!paper) {
        if (!isDay(day) || day >= td || day < '1990-01-01') return { ok: false, error: 'تاریخ پرداخت درست نیست.' };
        const set = await readAccountingSettings(db); if (set.lockDay && day <= set.lockDay) return { ok: false, error: 'این تاریخ در دوره‌ی بسته‌شده‌ی حسابداری است (' + set.lockDay + ').' };
        const q = await mapCardTransferAccount(db, q0), p = cleanPay(q);
        if (!p.kind) return { ok: false, error: 'نوع پرداخت را انتخاب کنید.' }; if (!p.amount) return { ok: false, error: 'مبلغ را وارد کنید.' };
        if (p.kind === 'chq' && !p.due) return { ok: false, error: 'تاریخ سررسید چک را درست وارد کنید.' }; { const e1 = checkChequeDetails(p); if (e1) return { ok: false, error: e1 }; }
        if (p.pos && !(await hasCardReader(db, p.pos))) return { ok: false, error: 'کارتخوان انتخاب‌شده پیدا نشد.' };
        const id = trimToLength(req.pid, 60) || ('pp-' + (trimToLength(req.sendId, 50) || uuid())), at = day + 'T08:30:00.000Z', now = nowIso();
        const ex = await db.prepare('SELECT plan FROM pays WHERE id=?').bind(id).first(); if (ex) return ex.plan === o.id ? { ok: true, id, dup: true } : { ok: false, error: 'شناسه‌ی پرداخت تکراری است.' };
        const meth = p.kind === 'chq' ? 'chq' : p.kind === 'cash' ? 'cash' : q._xfer ? 'xfer' : 'pos';
        await db.batch([...closedCashOps(db, p.kind === 'cash' ? { [day]: p.amount } : {}, 'NOT EXISTS (SELECT 1 FROM pays WHERE id=?)', id), db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,meth,acct,payee,ctype) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
          .bind(id, o.id, o.name || '', p.kind, p.part || 's', p.amount, p.due, p.no, p.bank, p.kind === 'chq' ? 'wait' : 'ok', at, p.by, trimToLength('دریافت در ' + formatJalaliDate(day) + (p.note ? ' — ' + p.note : ''), 300), now, p.pos || '', meth,
            q._xfer || '', p.kind === 'chq' && CHEQUE_PAYEES.includes(q.payee) ? q.payee : '', p.kind === 'chq' && CHEQUE_TYPE_LABELS[q.ctype] ? q.ctype : ''), bumpQueueVersion(db)]);
        VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0;
        return { ok: true, id, past: day };
      }
    } }
  /* arc6: a paper file (or no patient found) */
  await initPaymentMethodColumn(db);
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const q = req.pay || {}, day = q.day, td = tehranDay();
  if (!isDay(day) || day >= td || day < '1990-01-01') return { ok: false, error: 'تاریخ پرداخت درست نیست.' };
  const set = await readAccountingSettings(db); if (set.lockDay && day <= set.lockDay) return { ok: false, error: 'این تاریخ در دوره‌ی بسته‌شده‌ی حسابداری است (' + set.lockDay + ').' };
  const p = cleanPay(q); if (!p.kind) return { ok: false, error: 'نوع پرداخت را انتخاب کنید.' }; if (!p.amount) return { ok: false, error: 'مبلغ را وارد کنید.' };
  if (p.kind === 'chq' && !p.due) return { ok: false, error: 'تاریخ سررسید چک را درست وارد کنید.' }; { const e1 = checkChequeDetails(p); if (e1) return { ok: false, error: e1 }; }
  const id = trimToLength(req.pid, 60) || ('pp-' + (trimToLength(req.sendId, 50) || uuid())), at = day + 'T08:30:00.000Z', now = nowIso();
  const ex = await db.prepare('SELECT plan FROM pays WHERE id=?').bind(id).first(); if (ex) return ex.plan === o.id ? { ok: true, id, dup: true } : { ok: false, error: 'شناسه‌ی پرداخت تکراری است.' };
  const meth = p.kind === 'chq' ? 'chq' : p.kind === 'cash' ? 'cash' : p.pos ? 'pos' : 'xfer';
  if (p.kind === 'chq') await db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,meth,payee,ctype) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, o.id, o.name || '', 'chq', p.part, p.amount, p.due, p.no, p.bank, 'wait', at, p.by, trimToLength('دریافت در ' + formatJalaliDate(day) + (p.note ? ' — ' + p.note : ''), 300), now, '', meth, CHEQUE_PAYEES.includes(q.payee) ? q.payee : '', CHEQUE_TYPE_LABELS[q.ctype] ? q.ctype : '').run();
  else await db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,meth) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, o.id, o.name || '', 'arc', p.part || 's', p.amount, '', '', p.bank || '', 'ok', at, p.by, formatPastPaymentNote({ meth, bank: p.bank, note: p.note }), now, p.pos || '', meth).run();
  await bumpQueueVersion(db).run(); VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0;
  return { ok: true, id, past: day };
}

/* ---------- owner, 2026-11-17: a paper file whose earlier payments are more than its cost after discount leaves the patient in credit.
   Only when the file neither says «حساب تسویه است»
   nor gives a remaining debt: those two still fix the balance the file states. Files stored under the old rule are recomputed once. ---------- */
/* once: the files stored with a raised total */
let PAPER_CREDIT_MIGRATION_DONE = false;
async function resyncOverpaidPaperFiles(db) {
  if (PAPER_CREDIT_MIGRATION_DONE) return; PAPER_CREDIT_MIGRATION_DONE = true;
  try { if (await kvGet(db, 'm41bArc')) return;
    const ids = (await db.prepare(`SELECT id FROM plans WHERE id LIKE 'arc-%' AND data LIKE '%"over":%'`).all()).results.map(r => r.id); let n = 0;
    for (const id of ids) { try { const o = await getRow(db, id), a = ((parseJsonOr(o && o.data, {}) || {}).arc) || {}; if ((Number(a.over) || 0) > 0) { await syncPaperFileBalance(db, id); n++; } } catch (e) { console.error('m41b mig', id, e && e.message); } }
    await kvSet(db, 'm41bArc', nowIso() + ' ' + n).run();
  } catch (e) { PAPER_CREDIT_MIGRATION_DONE = false; console.error('m41b mig', e && e.message); }
}
