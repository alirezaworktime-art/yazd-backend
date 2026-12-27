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
const isPaperFileRow = (o, d) => String(o.id).startsWith('arc-') || !!(d.h && d.h.arc);
/* the day a paper file was entered on the site */
const getPaperEntryDay = (o, d) => tehranDay((d.arc && d.arc.at) || o.createdAt) || tehranDay();
/* the first day of the rule «a cheque that the statement of a paper file counted is still owed after it bounces», for the files stated before that rule
   (kv, set once: the day after the first run). A cheque that bounced before that day keeps the balance the file was given then */
let STATED_CHEQUE_RULE_DAY = '';
async function getStatedChequeRuleStartDay(db) {
  if (STATED_CHEQUE_RULE_DAY) return STATED_CHEQUE_RULE_DAY; const nx = addDays(1, tehranDay());
  try { let v = await kvGet(db, 'arcBounceFrom'); if (!isDay(v)) { await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind('arcBounceFrom', nx, Date.now()).run(); v = await kvGet(db, 'arcBounceFrom'); } if (isDay(v)) STATED_CHEQUE_RULE_DAY = v; return isDay(v) ? v : nx; } catch (e) { return nx; }
}
/* the earlier payments the statement of a paper file counts: kind 'arc', or dated before the day the file was entered. A cheque among them counts while it is
   in hand and also after it bounced (bounced on or after the day `from`; '' = whenever): the statement counted it, so the patient owes it again.
   `made`: what a statement made later left out (see syncPaperFileBalance) — sx: the payments of its fixed figure sb, never counted a second time here, also
   when their day is corrected afterwards to before the day the file was entered; se: the earlier payments it counted, counted still when their day is corrected
   afterwards to that day or a later one; sc: the earlier cheques that had bounced already, no money to it as long as
   they are cheques, whatever their amount or day is corrected to */
const isStatedEarlierPayment = (x, entry, from, made) => (x.kind === 'arc' || tehranDay(x.at) < entry || !!(made && (made.se || []).includes(x.id))) && !(made && ((made.sx || []).includes(x.id) || (x.kind === 'chq' && (made.sc || []).includes(x.id)))) && (x.st === 'ok' || (x.kind === 'chq' && (x.st === 'wait' || (x.st === 'bounce' && (x.cday || '') >= from))));
/* a voided bounced cheque among them (readPaperPaymentRows) leaves its place to the same cheque recorded again after the void: one cheque is owed once */
function sumStatedEarlierPayments(rows, entry, from, made) {
  const L = rows.filter(x => isStatedEarlierPayment(x, entry, from, made)), no = x => toTrimmedEnglishDigits(x.no);
  return L.filter(x => !(x.voided && L.some(y => y.kind === 'chq' && no(y) && no(y) === no(x) && y.seq > x.voided))).reduce((s, x) => s + (Number(x.amount) || 0), 0);
}
/* the earlier cheques that have bounced: a statement made now knows them as dead */
const listBouncedEarlierCheques = (rows, entry) => rows.filter(x => x.kind === 'chq' && x.st === 'bounce' && tehranDay(x.at) < entry).map(x => x.id);
/* the time a new plan was first confirmed on a paper file (fx4c), kept as arc.np: from the confirm on; for a plan confirmed before that was kept, from the first statement saved after it.
   With it the money of the site is shared between the paper course and the plan (splitMoneyBeforeNewPlan) */
async function readNewPlanTime(db, o, d) {
  if (d.arc.np) return d.arc.np;
  const e = await db.prepare("SELECT MIN(at) at FROM events WHERE plan=? AND kind='confirm' AND undone=0").bind(o.id).first(); return (e && e.at) || d.ctotAt || '';
}
const readFileMoney = async (db, id) => (await db.batch([db.prepare("SELECT id, kind, amount, st, at, note FROM pays WHERE plan=? AND st<>'del'").bind(id), db.prepare('SELECT amount, st, paidAt FROM refunds WHERE plan=?').bind(id)])).map(r => r.results);
/* what of the money of the site is the paper course's and not the new plan's, besides the earlier payments: a statement made now leaves it with that course. What was given
   back or moved away since the plan comes off what the paper course was paid above its cost first. Read from the file as it is before the statement is saved */
async function countPaperCourseSiteMoney(db, o, d) {
  if (!d.fx4c || !d.arc) return 0;
  const X = splitMoneyBeforeNewPlan(o, d, ...await readFileMoney(db, o.id), await readNewPlanTime(db, o, d)), rows = await readPaperPaymentRows(db, o.id), entry = getPaperEntryDay(o, d), earlier = sumStatedEarlierPayments(rows, entry, '', { sc: listBouncedEarlierCheques(rows, entry) }) - X.arcs;
  const own = Math.min(X.pre - earlier, Math.max(0, X.course - earlier));
  return own - Math.min(X.out, Math.max(0, X.arcs + earlier + own - (Number(d.arc.vt) || 0)));
}
/* what a statement made now counts besides the earlier payments (paid): the money the file holds beyond them — payments on the site, less refunds and money
   moved to another file. Of a new plan confirmed on the file, what was the paper course's already (own, countPaperCourseSiteMoney) stays with it; work done on the site
   is paid from the other money received on the site first and is never settled by the statement of the paper file. What a deposit
   received before there is a new plan holds above the paper course is for that plan: it stays the patient's credit. A file that is lost or not agreed yet: nothing */
async function countStatementExtra(db, o, d, net, paid, own) {
  const d1 = Object.assign({}, d, { arc: Object.assign({}, d.arc, { vt: net }) }), b = await loadPatientBalance(db, Object.assign({}, o, { total: d.fx4c ? o.total : net, data: d1 }));
  if (b.hold || b.lost) return 0; const deposit = d.fx4c ? 0 : splitMoneyBeforeNewPlan(o, d1, ...await readFileMoney(db, o.id), nowIso()).deposit, more = b.paid + b.wait - paid - own - deposit, site = b.total - net;
  return own + more - (site > 0 ? Math.min(site, Math.max(0, more)) : site);
}
/* the payments of a paper file as its statement reads them (seq: the order they were recorded in). Owner 2026-12-26: voiding a bounced cheque leaves its debt, so a cheque
   that was bounced when it was voided is still the cheque that bounced, with the day it bounced (payment history); voided: the seq of the newest payment the file had at the void.
   Any other voided row is gone, as if it had never been recorded */
async function readPaperPaymentRows(db, id) {
  await initPaymentHistory(db); /* pays.cday, pay_hist */
  const rows = (await db.prepare(`SELECT rowid AS seq, id, kind, amount, no, st, at, cday FROM pays WHERE plan=?`).bind(id).all()).results;
  if (!rows.some(x => x.st === 'del' && x.kind === 'chq')) return rows.filter(x => x.st !== 'del');
  const hist = await loadPaymentHistory(db, id);
  return rows.map(x => { if (x.st !== 'del') return x; if (x.kind !== 'chq') return null;
    const mine = hist.filter(h => h.pid === x.id), gone = mine.filter(h => h.act === 'del').pop(), back = mine.filter(h => h.act === 'bounce').pop(); if (!gone || !back || (gone.old || {}).st !== 'bounce') return null;
    const last = rows.find(y => y.id === (gone.nw || {}).last); return Object.assign({}, x, { st: 'bounce', cday: tehranDay(back.at), voided: last ? last.seq : Infinity }); }).filter(Boolean);
}
/* for the paper form: what «settled» / a remaining debt ticked or changed now would count as paid besides the form's own earlier payments (see syncPaperFileBalance) */
async function readStatementMadeNow(db, id) {
  const o = await getRow(db, String(id || '')); if (!o) return 0; const d = parseJsonOr(o.data, {}) || {}, a = d.arc; if (!a || !a.v6) return 0;
  const rows = await readPaperPaymentRows(db, o.id), entry = getPaperEntryDay(o, d), paid = sumStatedEarlierPayments(rows, entry, '', { sc: listBouncedEarlierCheques(rows, entry) });
  return paid - rows.reduce((s, x) => s + (x.kind === 'arc' && x.st === 'ok' ? Number(x.amount) || 0 : 0), 0) + await countStatementExtra(db, o, d, Number(a.net) || 0, paid, await countPaperCourseSiteMoney(db, o, d));
}
/* balance of a v6 paper file: implied (unknown) earlier payments when the file says settled / gives the remaining debt.
   The statement counts the earlier payments (sumStatedEarlierPayments). A statement saved or changed from this rule on (restate) speaks of the balance of that
   moment, as the form shows it while it is ticked: it carries its day (sd), what it counted besides the earlier payments (sb, countStatementExtra) and
   which payments that figure holds (sx: the payments of that moment that were not earlier payments), the earlier payments it counted that are not rows of the form (se:
   earlier cheques), and which earlier cheques had bounced by then (sc), so «settled» ticked after a refund or after a payment
   on the site leaves no debt and no credit; what is paid, refunded or bounces afterwards changes the balance as for any patient, and a payment it counted
   whose day is corrected later, either way, is still counted once. A statement stored before this rule (no sd) is read as it always was; an earlier cheque of such a file
   that bounced before the rule's first day stays out, as it was counted then.
   siteOwn (restate): countPaperCourseSiteMoney of the file before this save.
   counted: a payment whose day was just corrected and which a statement of before this rule had counted (isCountedByOldStatement): it joins se */
async function syncPaperFileBalance(db, id, restate, siteOwn, counted) {
  const o = await getRow(db, String(id || '')); if (!o) return; const d = parseJsonOr(o.data, {}) || {}, a = d.arc; if (!a || !a.v6) return;
  const rows = await readPaperPaymentRows(db, o.id), net = Number(a.net) || 0, rem = a.rem == null || a.rem === '' ? null : Number(a.rem) || 0;
  const stated = !!a.settled || rem != null, own = restate ? stated : !!a.sd, marks = () => JSON.stringify([a.sd, a.sb, a.sx, a.se, a.sc, a.np]), marks0 = marks(), entry = getPaperEntryDay(o, d);
  if (restate) { delete a.sd; delete a.sb; delete a.sx; delete a.se; delete a.sc; if (stated) { const sc = listBouncedEarlierCheques(rows, entry); if (sc.length) a.sc = sc; } }
  if (counted && rows.some(x => x.id === counted && tehranDay(x.at) >= entry)) a.se = [...new Set([...(a.se || []), counted])];
  let paid = sumStatedEarlierPayments(rows, entry, own ? '' : await getStatedChequeRuleStartDay(db), a);
  if (restate && stated) { a.sd = tehranDay(); a.sb = await countStatementExtra(db, o, d, net, paid, siteOwn || 0); const sx = rows.filter(x => x.kind !== 'arc' && !(a.sc || []).includes(x.id) && !isStatedEarlierPayment(x, entry, '')).map(x => x.id); if (sx.length) a.sx = sx;
    const se = rows.filter(x => x.kind !== 'arc' && isStatedEarlierPayment(x, entry, '', a)).map(x => x.id); if (se.length) a.se = se; }
  if (a.sd) paid += Number(a.sb) || 0;
  const imp = a.settled ? Math.max(0, net - paid) : rem != null ? Math.max(0, net - paid - rem) : 0, want = paid + (!a.settled && rem != null ? rem : 0), vt = Math.max(net - imp, stated && want > net ? want : 0), over = vt - (net - imp);
  if (d.fx4c && restate && !a.np) a.np = await readNewPlanTime(db, o, d);
  if (a.imp === imp && a.vt === vt && (Number(a.over) || 0) === over && (d.fx4c || Number(o.total) === vt) && marks0 === marks()) return;
  a.imp = imp; a.vt = vt; a.over = over;
  const ops = [db.prepare('UPDATE plans SET data=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), nowIso(), o.id), bumpQueueVersion(db)];
  if (!d.fx4c) ops.push(db.prepare('UPDATE plans SET total=? WHERE id=?').bind(vt, o.id));
  await db.batch(ops); VOUCHER_SYNC_FINGERPRINT = ''; FIN_SYNC_AT = 0;
}
/* did a statement stored before se was kept (no sd) count this earlier payment (row, as it is before a correction)? Such a statement counts what is dated before the entry (isStatedEarlierPayment), so
   not a payment that had a day from the entry on when it was recorded, or when the form was last saved: a wrong day set right again is no more than that. A payment with an earlier day was counted when it was in the file
   by that last save; one recorded only afterwards was not known to the statement, and with its right day it is a payment of that day (isRecordedAfter) */
async function isCountedByOldStatement(db, row) {
  if (row.kind === 'arc' || !String(row.plan).startsWith('arc-')) return false;
  const o = await getRow(db, row.plan), a = o ? (parseJsonOr(o.data, {}) || {}).arc : null; if (!a || !a.v6 || a.sd || !(a.settled || (a.rem != null && a.rem !== ''))) return false;
  const entry = getPaperEntryDay(o, { arc: a }), saved = String(a.upd || a.at || ''); if (!isStatedEarlierPayment(row, entry, await getStatedChequeRuleStartDay(db), a)) return false;
  const hist = await loadPaymentHistory(db, row.plan), mine = hist.filter(h => h.pid === row.id && h.old), dayAt = h => (h && h.old.day) || tehranDay(row.at);
  if (dayAt(mine[0]) >= entry || dayAt(mine.find(h => String(h.at) > saved)) >= entry) return false;
  return String(row.upd || '') <= saved || !(await isRecordedAfter(db, row, saved, hist));
}
/* was this payment with an earlier day recorded after the time `saved`? A payment gets an earlier day only in the payment form, which the change log keeps with its kind, amount and due date but without its id:
   yes when the log has such a payment since then that is not another payment of the file with the same values, recorded in that minute. hist: loadPaymentHistory of the file */
async function isRecordedAfter(db, row, saved, hist) {
  const values = v => [v.kind, parseReceptionAmount(v.amount) || 0, v.kind === 'chq' && isDay(v.due) ? v.due : ''].join('|'), asRecorded = p => { const h = hist.find(x => x.pid === p.id && x.old); return values(h ? h.old : p); }, me = asRecorded(row);
  const [log, pays] = (await db.batch([db.prepare("SELECT at, info FROM audit WHERE action='payAdd' AND target=? AND at>?").bind(row.plan, saved), db.prepare('SELECT id, kind, amount, due, at, upd FROM pays WHERE plan=? AND id<>?').bind(row.plan, row.id)])).map(r => r.results || []);
  const others = pays.filter(p => asRecorded(p) === me).flatMap(p => [p.at, p.upd]).map(t => Date.parse(t)).filter(Number.isFinite);
  return log.some(x => { const p = (parseJsonOr(x.info, {}) || {}).pay, t = Date.parse(x.at); return p && values(p) === me && !others.some(v => v <= t && t - v < 6e4); });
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
   (or when no patient is found) it is posted against 3103. A paper file was on the site from the day it was entered: money dated on or after that day was
   received here, so it is a payment of that day like any patient's and lowers the debt the file states; only money dated before that day is an earlier payment */
async function savePastPayment(db, req, role) {
  await ensurePaymentMigrations(db);
  const e = checkAndRememberChequePayee(req) || getAmountError(req.pay && req.pay.amount); if (e) return { ok: false, error: e }; /* q10: a typed cheque payee, as in addPayment */
  { const o = await getRow(db, String(req.id || ''));
    if (o) {
      const d = parseJsonOr(o.data, {}) || {}, q0 = dropCardTransferMark(req.pay || {}), day = q0.day, td = tehranDay(), paper = isPaperFileRow(o, d) && !(isDay(day) && day >= getPaperEntryDay(o, d));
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
        { const e2 = await findRepeatedDeposit(db, o, id, p, req.depositSeen); if (e2) return e2; }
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
  { const e2 = await findRepeatedDeposit(db, o, id, p, req.depositSeen); if (e2) return e2; }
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
  try { await getStatedChequeRuleStartDay(db); if (await kvGet(db, 'm41bArc')) return;
    const ids = (await db.prepare(`SELECT id FROM plans WHERE id LIKE 'arc-%' AND data LIKE '%"over":%'`).all()).results.map(r => r.id); let n = 0;
    for (const id of ids) { try { const o = await getRow(db, id), a = ((parseJsonOr(o && o.data, {}) || {}).arc) || {}; if ((Number(a.over) || 0) > 0) { await syncPaperFileBalance(db, id); n++; } } catch (e) { console.error('m41b mig', id, e && e.message); } }
    await kvSet(db, 'm41bArc', nowIso() + ' ' + n).run();
  } catch (e) { PAPER_CREDIT_MIGRATION_DONE = false; console.error('m41b mig', e && e.message); }
}
