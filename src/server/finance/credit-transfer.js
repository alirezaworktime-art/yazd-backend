/* «انتقال بستانکاری»: moving credit from one file to another, and undoing it */
/* credit transfer between two files: two linked rows, today. m.parts (re-split of a joint payment): one pair of rows per part; a part taken from a
   cheque share keeps that cheque's status (wait / ok / bounce) and follows it from then on (fol = the cheque's grp or id, see moveLinkedTransfersWithCheque). m.pc (a credit): what the parts of the giver's plan cost (partCostsForRefund) */
async function moveMoney(db, m) {
  const now = nowIso(), g = m.id, ff = getFileNumber(m.from), ft = getFileNumber(m.to), a = Math.round(m.amt);
  const parts = Array.isArray(m.parts) && m.parts.length ? m.parts : [{ amt: a, st: 'ok', fol: '' }];
  const nFrom = trimToLength(m.label + ' به پرونده‌ی ' + (ft ? ft + ' ' : '') + (m.to.name || '') + (m.why ? ' — ' + m.why : ''), 300);
  const nTo = trimToLength(m.label + ' از پرونده‌ی ' + (ff ? ff + ' ' : '') + (m.from.name || '') + (m.why ? ' — ' + m.why : ''), 300);
  const ins = (id, o, amt, part, note, x) => db.prepare("INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,grp,fol,pc) VALUES (?,?,?,'tr',?,?,'','','',?,?,?,?,?,'',?,?,?)").bind(id, o.id, o.name || '', part, amt, x.st, now, trimToLength(m.by, 60), note, now, g, x.fol || '', amt < 0 && m.pc || null);
  const rows = []; parts.forEach((x, k) => { const id = k ? g + '-' + (k + 1) : g, q = Math.round(x.amt), w = x.fol ? ' (از چک؛ همراه وضعیت همان چک)' : ''; rows.push(ins(id + '-a', m.from, -q, '', trimToLength(nFrom + w, 300), x), ins(id + '-b', m.to, q, 's', trimToLength(nTo + w, 300), x)); });
  const r = await db.batch([...rows,
    prepareReceptionMoneyEventInsert(db, m.from.id, m.by, m.role, m.label + ': ' + formatPersianNumber(a) + ' تومان به ' + (m.to.name || 'پرونده‌ی دیگر'), (ft ? 'پرونده‌ی ' + ft : '') + (m.why ? ' — ' + m.why : '')),
    prepareReceptionMoneyEventInsert(db, m.to.id, m.by, m.role, m.label + ': ' + formatPersianNumber(a) + ' تومان از ' + (m.from.name || 'پرونده‌ی دیگر'), (ff ? 'پرونده‌ی ' + ff : '') + (m.why ? ' — ' + m.why : '') + (parts.some(x => x.fol && x.st !== 'ok') ? ' — بخشی از چک در جریان؛ با وصول چک دریافت می‌شود' : '')), bumpQueueVersion(db)]);
  FIN_SYNC_AT = 0;
  return { ok: true, id: g, dup: !(r[0] && r[0].meta && r[0].meta.changes) };
}
async function creditMove(db, req, role) {
  if (!PAYFIX_ROLES[role]) return { ok: false, error: 'انتقال بستانکاری با پذیرش، حسابدار یا مدیر است.' };
  await ensurePaymentMigrations(db); await initPaymentHistory(db);
  if (req.op === 'find') return findSecondFile(db, req, role);
  if (req.op === 'undo') return creditMoveUndo(db, req, role);
  const from = await getRow(db, trimToLength(req.from, 60)), to = await getRow(db, trimToLength(req.to, 60));
  if (!from || !to) return { ok: false, error: 'یکی از دو پرونده پیدا نشد.' };
  if (from.id === to.id) return { ok: false, error: 'پرونده‌ی مقصد باید پرونده‌ی دیگری باشد.' };
  if (!['confirmed', 'modified'].includes(to.status || '') || to.queue === 'lost') return { ok: false, error: '«' + (to.name || 'بیمار') + '» طرح درمان تأییدشده ندارد؛ بستانکاری فقط به پرونده‌ی تأییدشده منتقل می‌شود.' };
  const mid = String(req.mid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 24); if (mid.length < 8) return { ok: false, error: 'شناسه‌ی فرم نامعتبر است؛ فرم را دوباره باز کنید.' };
  const id = 'cm-' + mid;
  { const ex = await db.prepare('SELECT plan FROM pays WHERE id=?').bind(id + '-a').first(); if (ex) return ex.plan === from.id ? { ok: true, id, dup: true } : { ok: false, error: 'شناسه‌ی فرم تکراری است؛ فرم را دوباره باز کنید.' }; }
  { const e = getAmountError(req.amount, 'انتقال'); if (e) return { ok: false, error: e }; }
  const amt = parseReceptionAmount(req.amount); if (!(amt > 0)) return { ok: false, error: 'مبلغ انتقال را وارد کنید.' };
  const b = await loadPatientBalance(db, from);
  if (amt > b.credit) return { ok: false, error: b.creditW > 0 ? waitingCreditNote(b) : b.credit > 0 ? 'بستانکاری قابل انتقال این پرونده ' + formatPersianNumber(b.credit) + ' تومان است.' : 'این پرونده بستانکار نیست' + (b.rfOpen ? ' (استرداد باز ' + formatPersianNumber(b.rfOpen) + ' تومان ثبت شده)' : '') + '.' };
  const set = await readAccountingSettings(db); if (set.lockDay && tehranDay() <= set.lockDay) return { ok: false, error: 'این دوره‌ی حسابداری بسته شده است.' };
  return moveMoney(db, { id, from, to, amt, by: getPaymentRecorderName(req), role, pc: partCostsForRefund(from, b), label: 'انتقال بستانکاری', why: trimToLength(req.note, 200) });
}
/* files that gave credit to each other (A → B and B → A, or a longer ring): each transfer is held by the next one, so none of them can be undone alone.
   → the transfers (their giving and receiving rows a, b) that go back together with `g`, after which every file still covers its refunds; [] = there is no
   such ring: the transfer goes back alone, or another one can be undone first */
async function listTransfersUndoneTogether(db, g) {
  const pair = async grp => { const R = (await db.prepare("SELECT * FROM pays WHERE grp=? AND kind='tr' AND st='ok'").bind(grp).all()).results || [], a = R.find(x => Number(x.amount) < 0), b = R.find(x => Number(x.amount) > 0); return a && b ? { a, b } : null; };
  const p0 = await pair(g); if (!p0) return []; const L = [p0], change = {}, count = p => { const q = Number(p.b.amount); change[p.a.plan] = (change[p.a.plan] || 0) + q; change[p.b.plan] = (change[p.b.plan] || 0) - q; }; count(p0);
  for (;;) { let low = ''; for (const f of Object.keys(change)) if (change[f] < 0 && (await refundCover(db, f, -change[f])).short) { low = f; break; }
    if (!low) break;
    const next = ((await db.prepare("SELECT grp FROM pays WHERE plan=? AND kind='tr' AND st='ok' AND amount<0 AND grp LIKE 'cm-%' ORDER BY rowid DESC").bind(low).all()).results || []).find(r => !L.some(p => p.a.grp === r.grp)), p = next ? await pair(next.grp) : null;
    if (!p) return []; L.push(p); count(p); }
  for (const p of L) if (!(await refundCover(db, p.b.plan, Number(p.b.amount))).short) return [];
  return L;
}
async function creditMoveUndo(db, req, role) {
  const g = trimToLength(req.grp, 60); if (!/^cm-/.test(g)) return { ok: false, error: 'این انتقال پیدا نشد.' };
  const R = (await db.prepare("SELECT * FROM pays WHERE grp=? AND kind='tr'").bind(g).all()).results || [], a = R.find(x => Number(x.amount) < 0), b = R.find(x => Number(x.amount) > 0);
  if (!a || !b) return { ok: false, error: 'این انتقال پیدا نشد.' };
  if (a.st === 'del' && b.st === 'del') return { ok: true, same: 1 };
  const why = trimToLength(req.reason, 300); if (why.length < 3) return { ok: false, error: 'دلیل برگرداندن را بنویسید.' };
  const x = Number(b.amount) || 0, c = await refundCover(db, b.plan, x), ring = c.short ? await listTransfersUndoneTogether(db, g) : [], L = ring.length ? ring : [{ a, b }];
  const set = await readAccountingSettings(db); if (set.lockDay && role !== 'manager' && L.some(p => tehranDay(p.b.at) <= set.lockDay)) return { ok: false, error: (ring.length ? 'یکی از انتقال‌هایی که باید با هم برگردند' : 'این انتقال') + ' در دوره‌ی بسته‌شده‌ی حسابداری است؛ برگرداندن آن فقط با مدیر است.' };
  if (ring.length && !req.ring) return { ok: false, ring: 1, error: 'TRRING|' + ring.length + '|این پرونده‌ها به هم بستانکاری منتقل کرده‌اند و هیچ‌کدام از این انتقال‌ها تنها برنمی‌گردد. با ادامه، هر ' + formatPersianNumber(ring.length) + ' انتقال با هم برگردانده می‌شوند: ' + ring.map(p => formatPersianNumber(p.b.amount) + ' تومان از «' + (p.a.name || '') + '» به «' + (p.b.name || '') + '»').join('، ') + '.' };
  if (c.short && !ring.length) return { ok: false, error: c.moved ? 'پرونده‌ی «' + (b.name || '') + '» ' + formatPersianNumber(c.moved) + ' تومان از این پول را به پرونده‌ی دیگری منتقل کرده است؛ اول آن انتقال را برگردانید. چیزی تغییر نکرد.' : 'استرداد ثبت‌شده‌ی پرونده‌ی «' + (b.name || '') + '» به این انتقال تکیه دارد؛ اول استرداد آن پرونده را بررسی کنید. چیزی تغییر نکرد.' };
  const now = nowIso(), by = getPaymentRecorderName(req);
  const u = await db.prepare(`UPDATE pays SET st='del', upd=? WHERE grp IN (${L.map(() => '?').join(',')}) AND kind='tr' AND st<>'del'`).bind(now, ...L.map(p => p.a.grp)).run();
  if (!u.meta.changes) return { ok: true, same: 1 };
  await db.batch([...L.flatMap(p => { const t = 'انتقال بستانکاری برگردانده شد: ' + formatPersianNumber(p.b.amount) + ' تومان', d = 'دلیل: ' + why + (ring.length ? ' (همراه انتقال متقابل)' : '');
    return [preparePaymentHistoryInsert(db, p.a, 'del', why, by, role, snapshotPayment(p.a), null), preparePaymentHistoryInsert(db, p.b, 'del', why, by, role, snapshotPayment(p.b), null),
      prepareReceptionMoneyEventInsert(db, p.a.plan, by, role, t, d), prepareReceptionMoneyEventInsert(db, p.b.plan, by, role, t, d)]; }), bumpQueueVersion(db)]);
  FIN_SYNC_AT = 0;
  return ring.length ? { ok: true, undone: x, together: ring.length } : { ok: true, undone: x };
}

/* ---- owner, 2026-12-24: a credit transfer (cm-) whose two files were deleted. Only the giver restored: the money is his credit again, so his row is set aside
   (st 'del') while the receiver is not there; the receiver restored later: the transfer applies again when the giver still holds the money, otherwise the
   receiver's row is set aside. Money the deleted receiver gave back in cash, or passed on to a file that is still there, does not come back to the giver.
   So the amount is in exactly one of the files after every order of deletes and restores. ---- */
/* the money rows of the deleted files that hold a credit transfer: {plan: {row, pays, refunds}} from the 30-day trash; a file whose 30 days are over keeps only its
   transfers and what it held beyond its own treatment (own), in the permanent delete record (m33_log info.cm, see buildPurgedTransferRecord) */
async function readTrashedTransferFiles(db) {
  const F = {}, { results: old } = await db.prepare(`SELECT plan, info FROM m33_log WHERE instr(info, '"cm":')>0 AND COALESCE(restAt,'')='' ORDER BY at`).all();
  for (const t of old || []) { const c = (parseJsonOr(t.info, {}) || {}).cm; if (c && Array.isArray(c.rows)) F[t.plan] = { row: null, own: Number(c.own) || 0, pays: c.rows.map(p => Object.assign({ kind: 'tr', plan: t.plan }, p)), refunds: [] }; }
  const { results } = await db.prepare(`SELECT plan, data FROM m33_trash WHERE instr(data, '"cm-')>0 ORDER BY at`).all();
  for (const t of results || []) { const S = parseJsonOr(t.data, {}) || {}; F[t.plan] = { row: (S.plans || [])[0] || null, pays: S.pays || [], refunds: S.refunds || [] }; }
  return F;
}
const listTransferRows = (rows, sign) => (rows || []).filter(p => p.kind === 'tr' && /^cm-/.test(String(p.grp || '')) && sign * (Number(p.amount) || 0) > 0);
/* what a deleted file holds beyond its own treatment, without its transfers: money already given back in cash is taken from this first, then from the money transferred
   to it. A refund only recorded (open) has not left the clinic, and refundPay pays it only while the file still holds the money */
function sumTrashedOwnExcess(f) {
  if (f.own !== undefined) return f.own;
  const own = f.pays.filter(p => p.st !== 'del' && !listTransferRows([p], 1).length && !listTransferRows([p], -1).length); if (!f.row) return 0;
  const b = calculatePatientBalance(f.row, own, []); return (b.hold ? b.paid : Math.max(0, b.paid - b.total)) - f.refunds.filter(r => r.st === 'paid').reduce((s, r) => s + (Number(r.amount) || 0), 0);
}
/* before the stored rows of a deleted file are dropped (30 days): what the transfers of the other files still need, without a name; null = no credit transfer */
function buildPurgedTransferRecord(S) {
  const f = { row: (S.plans || [])[0] || null, pays: S.pays || [], refunds: S.refunds || [] }, L = listTransferRows(f.pays, 1).concat(listTransferRows(f.pays, -1)); if (!L.length) return null;
  return { own: sumTrashedOwnExcess(f), rows: L.map(p => ({ id: p.id, grp: p.grp, amount: Number(p.amount) || 0, st: p.st })) };
}
/* can the deleted file still give the money of the transfer `grp` back? Not what it gave back in cash or passed on, unless that receiver is deleted too and can give it back */
function canTrashedFileReturn(F, plan, grp, seen) {
  const f = F[plan]; if (!f || seen.has(plan)) return false; const on = new Set(seen).add(plan), sum = L => L.reduce((s, p) => s + Math.abs(Number(p.amount) || 0), 0), IN = listTransferRows(f.pays, 1).filter(p => p.st === 'ok');
  const gone = listTransferRows(f.pays, -1).filter(p => { if (p.st !== 'ok') return false; const to = findTrashedReceiver(F, p.grp); return !(to && canTrashedFileReturn(F, to, p.grp, on)); });
  return sum(IN) + sumTrashedOwnExcess(f) - sum(gone) >= sum(IN.filter(p => p.grp === grp));
}
const findTrashedReceiver = (F, grp) => Object.keys(F).find(k => listTransferRows(F[k].pays, 1).some(p => p.grp === grp && p.st === 'ok')) || '';
/* one row of a transfer is set aside ('del') or counted again ('ok'), with its history line and an event in its file */
async function switchTransferRow(db, row, st, why, by, role) {
  const u = await db.prepare(`UPDATE pays SET st=?, upd=? WHERE id=? AND st<>?`).bind(st, nowIso(), row.id, st).run(); if (!u.meta.changes) return;
  const a = Math.abs(Number(row.amount) || 0); await db.batch([preparePaymentHistoryInsert(db, row, st === 'del' ? 'del' : 'edit', why, by, role, snapshotPayment(row), st === 'del' ? null : snapshotPayment(Object.assign({}, row, { st }))),
    prepareReceptionMoneyEventInsert(db, row.plan, by, role, (st === 'del' ? 'انتقال بستانکاری کنار گذاشته شد: ' : 'انتقال بستانکاری دوباره حساب شد: ') + formatPersianNumber(a) + ' تومان', why), bumpQueueVersion(db)]);
  row.st = st;
}
/* a giver whose money was his again gives it a second time only out of credit he still has, so he never becomes a debtor by the restore of another file */
const holdsCredit = (b, amt) => !!b.hold || b.credit >= amt;
/* the giver of a transfer whose receiver is back pays it again: true when the money is there (its row counts, or is made to count) */
async function reapplyTransferOfGiver(db, F, grp, by, role, seen) {
  const a = await db.prepare(`SELECT * FROM pays WHERE grp=? AND kind='tr' AND amount<0`).bind(grp).first(), v = r => -Number(r.amount);
  if (a) { if (a.st === 'ok') return true; const o = await getRow(db, a.plan); if ((await refundCover(db, a.plan, v(a))).short || (o && !holdsCredit(await loadPatientBalance(db, o), v(a)))) return false;
    await switchTransferRow(db, a, 'ok', 'پرونده‌ی گیرنده برگردانده شد؛ انتقال دوباره حساب شد', by, role); return true; }
  const plan = Object.keys(F).find(k => listTransferRows(F[k].pays, -1).some(p => p.grp === grp)); if (!plan || seen.has(plan)) return true; /* the giver is gone for good: the money stays with the receiver */
  /* the giver is deleted too: it holds the money unless its own incoming transfer was set aside or the money was given back */
  const f = F[plan], row = listTransferRows(f.pays, -1).find(p => p.grp === grp), on = new Set(seen).add(plan); let off = 0, live = 0;
  for (const p of listTransferRows(f.pays, 1)) if (p.st === 'ok') { if (await reapplyTransferOfGiver(db, F, p.grp, by, role, on)) live += Number(p.amount); else off += Number(p.amount); }
  if (row.st === 'ok' && !off) return true;
  const out = listTransferRows(f.pays, -1).filter(p => p.st === 'ok' && p.grp !== grp).reduce((s, p) => s + v(p), 0);
  return live + sumTrashedOwnExcess(f) - out >= v(row);
}
/* after a deleted file is restored: its credit transfers, in and out. Returns the Persian notes for the manager */
async function settleTransfersOfRestoredFile(db, plan, by, role) {
  const T = (await db.prepare(`SELECT * FROM pays WHERE plan=? AND kind='tr'`).bind(plan).all()).results, rows = listTransferRows(T, 1).concat(listTransferRows(T, -1)), notes = []; if (!rows.length) return notes;
  await initPaymentHistory(db); const F = await readTrashedTransferFiles(db), N = r => formatPersianNumber(Math.abs(Number(r.amount))) + ' تومان';
  for (const r of rows) { if (Number(r.amount) > 0) { if (r.st !== 'ok') continue; const a0 = await db.prepare(`SELECT st FROM pays WHERE grp=? AND kind='tr' AND amount<0`).bind(r.grp).first();
      if (await reapplyTransferOfGiver(db, F, r.grp, by, role, new Set([plan]))) { if (a0 && a0.st === 'del') notes.push('انتقال بستانکاری ' + N(r) + ' به این پرونده دوباره حساب شد و از پرونده‌ی دهنده کم شد.'); continue; }
      await switchTransferRow(db, r, 'del', 'این مبلغ پیش از برگرداندن این پرونده به پرونده‌ی دهنده برگشته و دیگر آن‌جا نمانده است', by, role); notes.push('انتقال بستانکاری ' + N(r) + ' به این پرونده دیگر حساب نمی‌شود؛ این پول به پرونده‌ی دهنده برگشته و خرج یا پس داده شده است.'); continue; }
    const b = await db.prepare(`SELECT st FROM pays WHERE grp=? AND kind='tr' AND amount>0`).bind(r.grp).first();
    const to = b ? '' : Object.keys(F).find(k => listTransferRows(F[k].pays, 1).some(p => p.grp === r.grp)) || '', tb = to ? listTransferRows(F[to].pays, 1).find(p => p.grp === r.grp) : null;
    const back = b ? b.st === 'del' : tb ? tb.st === 'del' || canTrashedFileReturn(F, to, r.grp, new Set([plan])) : r.st === 'del';
    if (!b && !to && r.st === 'ok') { notes.push('گیرنده‌ی انتقال بستانکاری ' + N(r) + ' دیگر در سایت نیست و معلوم نیست این پول پیش از حذف آن پرونده خرج یا پس داده شده باشد؛ انتقال همان‌طور که بود ماند.'); continue; } /* deleted for good before the delete record kept the transfers */
    if (back && r.st === 'ok') { await switchTransferRow(db, r, 'del', 'پرونده‌ی گیرنده حذف شده است؛ پول دوباره بستانکاری این پرونده شد', by, role); notes.push(N(r) + ' که به پرونده‌ی حذف‌شده‌ی دیگری منتقل شده بود، دوباره بستانکاری این پرونده شد.'); }
    else if (!back && r.st === 'del') { await switchTransferRow(db, r, 'ok', 'پول این انتقال نزد پرونده‌ی گیرنده است', by, role); notes.push('انتقال بستانکاری ' + N(r) + ' از این پرونده دوباره حساب شد؛ پول نزد پرونده‌ی گیرنده است.'); } }
  FIN_SYNC_AT = 0; VOUCHER_SYNC_FINGERPRINT = '';
  return notes;
}
