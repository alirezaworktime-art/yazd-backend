/* full delete of a patient by the manager: 30-day trash, restore, and the permanent delete record */
/* ---- m33 (owner, 2026-11-16): (1) paper files: the «بیمار مشابه» answer names who was found (file no., last digits of mobile, entry date, what matched)
   so a namesake can be told apart; (2) manager: «حذف کامل پرونده» from the archive — the patient and every row tied to it go to a 30-day trash
   (m33_trash) and can be put back; implants taken from stock for that patient go back to stock (and out again on restore). Reached through runFinanceReportOp ops
   ptInfo / ptDel / ptTrash / ptRest (manager only). ---- */

let DELETED_FILES_TABLES_READY = false;
/* fa1 I: m33_log is the permanent record of every full delete (who, when, file number, initials, the money rows taken out); nothing ever deletes its rows, and backupAll / importAll carry it */
async function initDeletedFilesTables(db) { if (DELETED_FILES_TABLES_READY) return; await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS m33_trash (id TEXT PRIMARY KEY, plan TEXT, name TEXT, file TEXT, at TEXT, by TEXT, info TEXT, data TEXT)'),
  db.prepare('CREATE TABLE IF NOT EXISTS m33_log (id TEXT PRIMARY KEY, at TEXT, by TEXT, user TEXT, role TEXT, plan TEXT, file TEXT, ini TEXT, info TEXT, restAt TEXT, restBy TEXT)')]); DELETED_FILES_TABLES_READY = true; }
const DELETED_FILE_KEEP_DAYS = 30;
const PATIENT_ROW_LABELS = { appts: 'نوبت', pays: 'پرداخت', refunds: 'بازپرداخت', tasks: 'کار منشی', labs: 'کار لابراتوار', files: 'فایل/تصویر', lab_file: 'فایل لابراتوار', fx_note: 'یادداشت', fin_inv: 'صورتحساب', rxlog: 'نسخه', xl_work: 'کار ثبت‌شده' };
function summarizePatientData(S) { const n = {}; for (const t of Object.keys(S)) if (!t.startsWith('_') && t !== 'plans' && Array.isArray(S[t]) && S[t].length) n[t] = S[t].length;
  const pays = (S.pays || []).filter(p => p.st !== 'del').reduce((a, p) => a + (Number(p.amount) || 0), 0), stock = (S._stock || []).reduce((a, x) => a + x.n, 0);
  const txt = Object.keys(PATIENT_ROW_LABELS).filter(t => n[t]).map(t => PATIENT_ROW_LABELS[t] + ': ' + n[t]); if (stock) txt.push('فیکسچر برگشتی به انبار: ' + stock);
  return { n, pays, stock, txt }; }
/* fa1 I: the money a full delete takes out, for the permanent record — received payments (st 'ok', as the reports count them) apart from waiting / bounced cheques and
   rows with any other state, paid / unpaid refunds, invoices and vouchers (count and sum), and how many of those rows are on a closed cash day or in the locked accounting period */
async function summarizePatientMoney(db, S) {
  const num = v => Number(v) || 0, sum = (a, k) => a.reduce((s, r) => s + num(r[k]), 0), day = v => { try { return tehranDay(v) } catch (e) { return '' } };
  const pays = (S.pays || []).filter(p => p.st !== 'del'), pk = st => pays.filter(p => (st ? p.st === st : !['ok', 'wait', 'bounce'].includes(p.st))), pOk = pk('ok'), pW = pk('wait'), pB = pk('bounce'), pX = pk(''), rf = (S.refunds || []).filter(r => r.st === 'paid'), rfo = (S.refunds || []).filter(r => r.st !== 'paid' && r.st !== 'cancel'),
    inv = (S.fin_inv || []).filter(v => v.st === 'ok'), docs = (S.fin_doc || []).filter(d => d.st !== 'void'), live = new Set(docs.map(d => d.id));
  const days = pays.map(p => day(p.at)).concat(rf.map(r => day(r.paidAt || r.at)), inv.map(v => v.day), docs.map(d => d.day)).filter(isDay), uniq = [...new Set(days)], cl = new Set();
  for (let i = 0; i < uniq.length; i += 80) { const s = uniq.slice(i, i + 80); (await db.prepare(`SELECT day FROM cash WHERE day IN (${s.map(() => '?').join(',')})`).bind(...s).all()).results.forEach(r => cl.add(r.day)); }
  let lockDay = ''; try { lockDay = (await readAccountingSettings(db)).lockDay || ''; } catch (e) { }
  return { pays: { n: pOk.length, sum: sum(pOk, 'amount'), wait: pW.length, waitSum: sum(pW, 'amount'), bounce: pB.length, bounceSum: sum(pB, 'amount'), other: pX.length, otherSum: sum(pX, 'amount') }, refunds: { n: rf.length, sum: sum(rf, 'amount'), open: rfo.length, openSum: sum(rfo, 'amount') }, inv: { n: inv.length, sum: sum(inv, 'net') },
    docs: { n: docs.length, sum: sum((S.fin_line || []).filter(l => live.has(l.doc) && num(l.live) === 1), 'dr') }, closed: days.filter(d => cl.has(d)).length, locked: lockDay ? days.filter(d => d <= lockDay).length : 0, lockDay }; }
/* the cash of the file's rows by day (received payments +, refunds paid in cash −), as the closing of a cash day counts it: a delete takes it out of the closed days, a restore puts it back */
function sumFileCashByDay(S, k) { const sh = {}, add = (at, v) => { let d = ''; try { d = tehranDay(at); } catch (e) { } if (at && isDay(d) && v) sh[d] = (sh[d] || 0) + k * v; };
  (S.pays || []).forEach(p => { if (p.kind === 'cash' && p.st !== 'del') add(p.at, Number(p.amount) || 0); }); (S.refunds || []).forEach(r => { if (r.st === 'paid' && r.method === 'cash') add(r.paidAt, -(Number(r.amount) || 0)); }); return sh; }
/* money of another, still existing file that hangs on this one: stop = this file received a credit transfer («انتقال بستانکاری») that is still live, so a delete
   would take the amount from the giver too and the transfer could no longer be undone; warn = the same for a re-split joint payment, which has no undo, and
   for a file that GAVE money by either of the two: the other file keeps the amount as paid while the receipt behind it leaves the reports with this file */
async function findLinkedFileMoney(db, id, S) {
  const own = (S.pays || []).filter(p => p.kind === 'tr' && p.st !== 'del' && p.grp), stop = [], warn = {}, gave = [], N = v => formatPersianNumber(v) + ' تومان';
  for (const g of [...new Set(own.map(p => p.grp))]) { const v = own.filter(p => p.grp === g).reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const o = await db.prepare("SELECT o.id, o.name, o.data FROM pays p JOIN plans o ON o.id=p.plan WHERE p.grp=? AND p.kind='tr' AND p.st<>'del' AND p.plan<>? LIMIT 1").bind(g, id).first(); if (!o) continue;
    const nm = '«' + (o.name || 'بیمار') + '»' + (getFileNumber(o) ? ' (پرونده ' + getFileNumber(o) + ')' : '');
    if (/^cm-/.test(g)) { if (v > 0) stop.push(N(v) + ' از بستانکاری ' + nm); else if (v < 0) gave.push(N(-v) + ' از بستانکاری این پرونده به ' + nm); } else (warn[o.id] = warn[o.id] || { nm, v: 0 }).v += v; }
  const w = Object.values(warn).filter(x => x.v > 0).map(x => N(x.v) + ' از سهم ' + x.nm);
  Object.values(warn).forEach(x => { if (x.v < 0) gave.push(N(-x.v) + ' از پرداخت مشترک این پرونده به ' + x.nm); });
  const told = [w.length ? w.join(' و ') + ' در پرداخت مشترک به این پرونده منتقل شده است؛ با حذف این پرونده، این مبلغ به آن پرونده برنمی‌گردد.' : '',
    gave.length ? gave.join(' و ') + ' منتقل شده است؛ با حذف این پرونده، این مبلغ در پرداخت‌های آن پرونده می‌ماند ولی دریافتیِ آن از گزارش‌های مالی کم می‌شود و تا این پرونده برگردانده نشود انتقال برنمی‌گردد. اگر انتقال اشتباه بوده، اول آن را برگردانید.' : ''].filter(Boolean);
  return { stop: stop.length ? stop.join(' و ') + ' به این پرونده منتقل شده است. اول «برگرداندن انتقال» را در بخش پرداخت‌ها بزنید، بعد پرونده را حذف کنید. چیزی حذف نشد.' : '',
    warn: told.join(' ') }; }
/* one cheque shared by two files (a joint payment) has one state. While a file is in the trash its share cannot follow the cheque (cashed, bounced, waiting
   again, voided). On a restore every such cheque of the file is read again: the share whose state changed last (payment history) says what the cheque is now,
   whichever file holds it — the other file may itself have been restored earlier with the older state — and the other shares, and the parts of the cheque that
   a re-split moved (fol), take that state, with a line in the payment history and in the file. A voided share is never brought back. The amounts stay */
async function alignRestoredChequeShares(db, plan, by, role) {
  const own = (await db.prepare("SELECT kind, grp, fol FROM pays WHERE plan=? AND ((kind='chq' AND COALESCE(grp,'')<>'') OR (kind='tr' AND st<>'del' AND COALESCE(fol,'')<>''))").bind(plan).all()).results || []; if (!own.length) return;
  await initPaymentHistory(db); const now = nowIso(), td = tehranDay(), ops = [], touched = new Set(), SAID = { ok: 'وصول شد', bounce: 'برگشت خورد', wait: 'به انتظار وصول برگشت', del: 'باطل شد' };
  let lock = ''; try { lock = (await readAccountingSettings(db)).lockDay || ''; } catch (e) { }
  for (const key of new Set(own.map(r => r.kind === 'chq' ? r.grp : r.fol))) {
    const one = await db.prepare("SELECT grp FROM pays WHERE kind='chq' AND (grp=? OR id=?) LIMIT 1").bind(key, key).first(); if (!one) continue;
    const shares = (await db.prepare("SELECT * FROM pays WHERE kind='chq' AND " + (one.grp ? 'grp=?' : 'id=?')).bind(one.grp || key).all()).results || [], ids = shares.map(x => x.id), marks = ids.map(() => '?').join(',');
    const changed = {}; (await db.prepare(`SELECT pid, MAX(at) t FROM pay_hist WHERE pid IN (${marks}) AND act IN ('ok','bounce','wait','del') GROUP BY pid`).bind(...ids).all()).results.forEach(h => { changed[h.pid] = h.t || ''; });
    /* the share whose state changed last; without a recorded change, the row written last; equal: the share of a file that was not in the trash now */
    const rank = x => [changed[x.id] || '', x.upd || '', x.plan === plan ? 0 : 1], last = shares.reduce((m, x) => { const p = rank(m), q = rank(x), i = [0, 1, 2].find(k => p[k] !== q[k]); return i !== undefined && q[i] > p[i] ? x : m; });
    if (!SAID[last.st]) continue;
    const parts = (await db.prepare(`SELECT * FROM pays WHERE kind='tr' AND st<>'del' AND COALESCE(fol,'')<>'' AND fol IN (?,${marks})`).bind(one.grp || key, ...ids).all()).results || [];
    for (const r of shares.concat(parts)) { if (r.id === last.id || r.st === 'del' || r.st === last.st) continue;
      const why = r.plan === plan ? 'این چک وقتی این پرونده حذف بود ' + SAID[last.st] + '؛ سهم این پرونده با برگرداندن پرونده همان وضعیت را گرفت' : 'این چک مشترک در پرونده‌ی دیگرش ' + SAID[last.st] + '؛ با برگرداندن آن پرونده، سهم این پرونده همان وضعیت را گرفت';
      ops.push(r.kind === 'chq' ? db.prepare('UPDATE pays SET st=?, cday=?, upd=? WHERE id=?').bind(last.st, isDay(last.cday) && !(lock && last.cday <= lock) ? last.cday : td, now, r.id) : db.prepare('UPDATE pays SET st=?, upd=? WHERE id=?').bind(last.st, now, r.id),
        preparePaymentHistoryInsert(db, r, last.st, why, by, role, snapshotPayment(r), Object.assign(snapshotPayment(r), { st: last.st })),
        prepareReceptionMoneyEventInsert(db, r.plan, by, role, 'سهم ' + formatPersianNumber(Math.abs(Number(r.amount) || 0)) + ' تومان از چک مشترک' + (last.no ? ' شماره ' + last.no : '') + ' ' + SAID[last.st], why));
      touched.add(r.plan);
      if (last.st === 'bounce' && r.kind === 'chq') { try { await addCollectionTask(db, r.plan, 'چک برگشتی ' + (Number(r.amount) || 0) + ' تومان' + (r.no ? ' (شماره ' + r.no + ')' : '')); } catch (e) { } }
    }
  }
  if (!ops.length) return;
  await db.batch(ops.concat(bumpQueueVersion(db))); FIN_SYNC_AT = 0; VOUCHER_SYNC_FINGERPRINT = '';
  for (const id of touched) { try { if (String(id).startsWith('arc-')) await syncPaperFileBalance(db, id); } catch (e) { } }
}
const getNameInitials = name => String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 4).map(w => [...w][0] + '.').join('');
/* fa1 I: a trash row without a permanent record (a delete made before m33_log existed) gets one from its stored rows before the purge can drop it; «late» says the
   closed day / locked period were looked up now and the kind of login is not known */
async function purgeExpiredDeletedFiles(db) { const cut = new Date(Date.now() - DELETED_FILE_KEEP_DAYS * 864e5).toISOString();
  const { results: old } = await db.prepare('SELECT t.id, t.plan, t.name, t.file, t.at, t.by, t.data FROM m33_trash t LEFT JOIN m33_log l ON l.id=t.id WHERE l.id IS NULL').all();
  for (const t of old || []) { const I = await summarizePatientMoney(db, parseJsonOr(t.data, {}) || {}); I.late = 1;
    await db.prepare('INSERT OR IGNORE INTO m33_log (id, at, by, user, role, plan, file, ini, info, restAt, restBy) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(t.id, t.at || '', t.by || '', '', '', t.plan || '', t.file || '', getNameInitials(t.name), JSON.stringify(I), '', '').run(); }
  /* owner, 2026-12-24: the credit transfers of a file outlive its 30 days in the permanent record, so the money is never counted a second time in the other file */
  const ops = [], { results: gone } = await db.prepare(`SELECT id, data FROM m33_trash WHERE at < ? AND instr(data, '"cm-')>0`).bind(cut).all();
  for (const t of gone || []) { const cm = buildPurgedTransferRecord(parseJsonOr(t.data, {}) || {}), l = cm && await db.prepare('SELECT info FROM m33_log WHERE id=?').bind(t.id).first(); if (l) ops.push(db.prepare('UPDATE m33_log SET info=? WHERE id=?').bind(JSON.stringify(Object.assign(parseJsonOr(l.info, {}) || {}, { cm })), t.id)); }
  await db.batch([...ops, db.prepare('DELETE FROM m33_trash WHERE at < ?').bind(cut)]); }
/* full delete of a file (manager): info, delete, the deleted files, restore. The surgery pictures live in a table without a «plan» column, so they go and come back here */
async function runPatientDeleteOp(db, req, role) {
  const snap = await readDeletedSurgerySnapshots(db, req, role);
  const r = await runFullDeleteOp(db, req, role);
  try { if (r && r.ok && req.op === 'ptDel') await db.prepare('DELETE FROM surg_snap WHERE pid=?').bind(trimToLength(req.id, 80)).run(); } catch (e) { /* no table */ }
  try { if (r && r.ok && req.op === 'ptRest' && Array.isArray(snap) && snap.length) { await initSessionSnapshotTable(db);
    const cols = ['pid', 'n', 'at', 'day', 'by', 'name', 'edits', 'before', 'after'];
    await db.batch(snap.map(x => db.prepare(`INSERT OR IGNORE INTO surg_snap (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map(c => x[c] === undefined ? null : x[c])))); } } catch (e) { console.error('cl15 snap', e && e.message); }
  return r;
}
/* read before the restore, which removes the stored copy */
async function readDeletedSurgerySnapshots(db, req, role) {
  if (!(req && req.op === 'ptRest' && role === 'manager')) return null;
  try { await initDeletedFilesTables(db); const t = await db.prepare('SELECT data FROM m33_trash WHERE id=?').bind(trimToLength(req.tid, 40)).first(); return t ? ((parseJsonOr(t.data, {}) || {})._snap || null) : null; } catch (e) { return null; }
}
async function runFullDeleteOp(db, req, role) {
  if (role !== 'manager') return { ok: false, error: 'حذف کامل پرونده فقط با مدیر است.' };
  await initDeletedFilesTables(db); const op = req.op, by = trimToLength(req.by, 60) || 'مدیر';
  if (op === 'ptTrash') { await purgeExpiredDeletedFiles(db); const { results } = await db.prepare('SELECT id, plan, name, file, at, by, info FROM m33_trash ORDER BY at DESC LIMIT 300').all();
    /* fa1 I: the permanent record of the deletes that were not put back (a restored file has everything again; its row stays in m33_log with restAt) */
    const { results: lg } = await db.prepare("SELECT id, at, by, user, file, ini, info FROM m33_log WHERE COALESCE(restAt,'')='' ORDER BY at DESC LIMIT 300").all();
    return { ok: true, days: DELETED_FILE_KEEP_DAYS, items: (results || []).map(r => Object.assign({ id: r.id, plan: r.plan, name: r.name, file: r.file, at: r.at, by: r.by }, { info: parseJsonOr(r.info, {}) || {} })),
      log: (lg || []).map(r => ({ id: r.id, at: r.at, by: r.by, user: r.user || '', file: r.file || '', ini: r.ini || '', info: Object.assign(parseJsonOr(r.info, {}) || {}, { cm: undefined }) })) }; }
  if (op === 'ptInfo' || op === 'ptDel') {
    const id = trimToLength(req.id, 80), o = id ? await getRow(db, id) : null; if (!o) return { ok: false, error: 'این پرونده پیدا نشد (شاید همین حالا حذف شده).' };
    const S = await collectPatientData(db, id), I = summarizePatientData(S), x = parseJsonOr(o.data, {}) || {}, h = x.h || {}, file = trimToLength(h.file || h.pfile || '', 20);
    const X = await findLinkedFileMoney(db, id, S);
    if (op === 'ptInfo') return Object.assign({ ok: true, name: o.name || '', file, info: I }, X.stop ? { stop: X.stop } : {}, X.warn ? { warn: X.warn } : {});
    if (X.stop) return { ok: false, error: X.stop };
    const tid = 't' + uuid().slice(0, 12), now = nowIso(), ops = [...closedCashOps(db, sumFileCashByDay(S, -1), 'EXISTS (SELECT 1 FROM plans WHERE id=?)', id), db.prepare('INSERT INTO m33_trash (id, plan, name, file, at, by, info, data) VALUES (?,?,?,?,?,?,?,?)').bind(tid, id, o.name || '', file, now, by, JSON.stringify(I), JSON.stringify(S))];
    ops.push(db.prepare('INSERT INTO m33_log (id, at, by, user, role, plan, file, ini, info, restAt, restBy) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(tid, now, by, req._user ? trimToLength(req._user.name, 60) : '', trimToLength(req._role || role, 20), id, file, getNameInitials(o.name), JSON.stringify(await summarizePatientMoney(db, S)), '', ''));
    for (const t of Object.keys(NUMBERED_TABLE_BASES)) if (Array.isArray(S[t]) && S[t].length) ops.push(db.prepare(`INSERT INTO kv (k,v,t) VALUES (?, CAST((SELECT MAX(COALESCE((SELECT MAX(no) FROM ${t}),0),COALESCE((SELECT CAST(v AS INTEGER) FROM kv WHERE k=?),0))) AS TEXT), ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, t=excluded.t`).bind('m33no:' + t, 'm33no:' + t, Date.now()));
    const del = (t, col, v) => { for (let i = 0; i < v.length; i += 80) { const s = v.slice(i, i + 80); ops.push(db.prepare(`DELETE FROM ${t} WHERE ${col} IN (${s.map(() => '?').join(',')})`).bind(...s)); } };
    for (const t of Object.keys(S)) { if (t.startsWith('_') || !Array.isArray(S[t]) || !S[t].length) continue;
      if (t === 'lab_fchunk') { del(t, 'fid', [...new Set(S[t].map(r => r.fid))]); continue }
      if (S[t][0].id === undefined && S[t][0].plan !== undefined) { del(t, 'plan', [id]); continue } /* a table without its own id (unc_rec) */
      del(t, 'id', S[t].map(r => r.id)); }
    for (const k of (S._kv || [])) ops.push(db.prepare('DELETE FROM kv WHERE k=?').bind(k.k));
    for (const m of (S._stock || [])) ops.push(...buildGiveBackOps(db, m.item, pickUnitsToReturn(await listHeldUnits(db, m.item, id), m.n), 'ret', by, 'حذف کامل پرونده — برگشت به انبار', id, o.name || '', {}));
    if ((S._stock || []).length) ops.push(bumpInventoryVersion(db));
    ops.push(bumpQueueVersion(db)); await db.batch(ops); await purgeExpiredDeletedFiles(db);
    return { ok: true, trash: tid, name: o.name || '', info: I }; }
  if (op === 'ptRest') {
    const tid = trimToLength(req.tid, 40), t = await db.prepare('SELECT * FROM m33_trash WHERE id=?').bind(tid).first(); if (!t) return { ok: false, error: 'این مورد در پرونده‌های حذف‌شده نیست (شاید بیش از ' + DELETED_FILE_KEEP_DAYS + ' روز گذشته).' };
    if (await getRow(db, t.plan)) return { ok: false, error: 'پرونده‌ای با همین شناسه هم‌اکنون در بایگانی هست.' };
    const S = parseJsonOr(t.data, {}) || {}, T0 = await getTableColumns(db, true), T = {}; for (const k of Object.keys(T0)) if (!TABLES_SKIPPED_ON_DELETE[k] || k === 'plans') T[k] = T0[k];
    const ops = closedCashOps(db, sumFileCashByDay(S, 1), 'NOT EXISTS (SELECT 1 FROM plans WHERE id=?)', t.plan), skipped = [], nos = [];
    for (const tb of Object.keys(S)) { if (tb.startsWith('_') || !Array.isArray(S[tb])) continue; const cols0 = T[tb]; if (!cols0) { if (S[tb].length) skipped.push(tb); continue }
      for (const r of S[tb]) { const cols = Object.keys(r).filter(c => cols0.includes(c)); if (!cols.length) continue;
        if (NUMBERED_TABLE_BASES[tb] !== undefined && cols.includes('no') && cols.includes('id') && r.no != null && r.no !== '') { /* audit2 #13: a number taken meanwhile by another row gets the next free one */
          if (!(await db.prepare(`SELECT 1 y FROM ${tb} WHERE id=?`).bind(r.id).first())) nos.push({ t: tb, id: r.id, no: r.no }); /* a row already there is left alone (INSERT OR IGNORE) and is not reported as renumbered */ const B = [];
          const V = cols.map(c => { if (c === 'no') { B.push(r.no, r.id, r.no); return `CASE WHEN EXISTS (SELECT 1 FROM ${tb} WHERE no=? AND id<>?) THEN ${getNextNumberSql(tb)} ELSE ? END`; } B.push(r[c]); return '?'; });
          ops.push(db.prepare(`INSERT OR IGNORE INTO ${tb} (${cols.join(',')}) VALUES (${V.join(',')})`).bind(...B)); continue; }
        ops.push(db.prepare(`INSERT OR IGNORE INTO ${tb} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map(c => r[c]))); } }
    for (const k of (S._kv || [])) ops.push(kvSet(db, k.k, k.v));
    for (const m of (S._stock || [])) ops.push(...buildStockMoveOps(db, m.item, -m.n, 'use', by, 'بازگردانی پرونده‌ی حذف‌شده', t.plan, t.name || '', {}));
    if ((S._stock || []).length) ops.push(bumpInventoryVersion(db));
    ops.push(db.prepare('DELETE FROM m33_trash WHERE id=?').bind(tid), db.prepare('UPDATE m33_log SET restAt=?, restBy=? WHERE id=?').bind(nowIso(), by, tid), bumpQueueVersion(db));
    for (let i = 0; i < ops.length; i += 400) await db.batch(ops.slice(i, i + 400));
    try { await alignRestoredChequeShares(db, t.plan, by, role); } catch (e) { console.error('restored cheque shares', e && e.message); }
    const renum = []; for (const x of nos) { const now = await db.prepare(`SELECT no FROM ${x.t} WHERE id=?`).bind(x.id).first(); if (now && String(now.no) !== String(x.no)) renum.push({ t: x.t, id: x.id, old: x.no, no: now.no }); }
    const rl = renum.filter(x => x.t === 'labs').map(x => x.id), up = [];
    for (const lid of rl) for (const tb of ['lab_ret', 'lab_ev']) if (T[tb] && T[tb].includes('no') && T[tb].includes('lab')) up.push(db.prepare(`UPDATE ${tb} SET no=(SELECT no FROM labs WHERE id=?) WHERE lab=?`).bind(lid, lid));
    if (up.length) await db.batch(up);
    /* owner, 2026-12-24: a credit transfer between two deleted files counts in exactly one of them */
    let trf = []; try { trf = await settleTransfersOfRestoredFile(db, t.plan, by, role); } catch (e) { console.error('restored transfers', e && e.message); trf = ['انتقال‌های بستانکاری این پرونده بررسی نشد؛ بخش پرداخت‌های آن را بررسی کنید.']; }
    return Object.assign({ ok: true, id: t.plan, name: t.name || '', skipped, renum }, trf.length ? { trf } : {}); }
  return { ok: false, error: 'عملیات نامعتبر.' };
}

/* ---------- cl15 #8 (owner, 2026-12-12): the manager's «حذف کامل پرونده» removes the patient from everywhere ----------
   (1) collectPatientData also takes the surgery-day snapshots (surg_snap, by pid), the patient's own kv rows (m54c:, m53impr:, fx4ok:<id>:…) and the
       vouchers made from the patient's payments (fin_doc src pay / mpay with ref = a payment id, and their lines); all go to the 30-day trash with
       the rest and come back with «برگرداندن».
   (2) a device that still holds the deleted file (an old page, the offline outbox) cannot write it back: any request for a file id that the
       permanent delete record (m33_log, not restored) names and that is not in plans is refused with gone: 1; the page then drops it.
   ---------- */

/* (2) the guard */
function collectRequestPlanIds(req) { const L = [], add = v => { if (typeof v === 'string' && v && v.length <= 80) L.push(v); };
  if (!req || typeof req !== 'object') return L; add(req.id); add(req.plan); add(req.pid);
  if (req.action === 'fxArc') add(req.newId); /* a new paper file sent again: the id its page gave it is the id of the file */
  ['record', 'pay', 'appt', 'task', 'lab', 'refund', 'note', 'file'].forEach(k => { const o = req[k]; if (o && typeof o === 'object') { add(o.plan); if (k === 'record') add(o.id); } });
  return [...new Set(L)]; }
async function findDeletedPlanInRequest(db, req) { const ids = collectRequestPlanIds(req); if (!ids.length) return '';
  try { await initDeletedFilesTables(db); for (const id of ids) { const g = await db.prepare("SELECT plan FROM m33_log WHERE plan=? AND COALESCE(restAt,'')='' LIMIT 1").bind(id).first(); if (g && !(await getRow(db, id))) return id; } } catch (e) { console.error('cl15 gone', e && e.message); }
  return ''; }
