/* ---- m33 (owner, 2026-11-16): (1) paper files: the «بیمار مشابه» answer names who was found (file no., last digits of mobile, entry date, what matched)
   so a namesake can be told apart; (2) manager: «حذف کامل پرونده» from the archive — the patient and every row tied to it go to a 30-day trash
   (m33_trash) and can be put back; implants taken from stock for that patient go back to stock (and out again on restore). Reached through m1Rep ops
   ptInfo / ptDel / ptTrash / ptRest (manager only). ---- */


let M33_READY = false;
/* fa1 I: m33_log is the permanent record of every full delete (who, when, file number, initials, the money rows taken out); nothing ever deletes its rows, and backupAll / importAll (prosthesis/042) carry it */
async function m33Init(db) { if (M33_READY) return; await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS m33_trash (id TEXT PRIMARY KEY, plan TEXT, name TEXT, file TEXT, at TEXT, by TEXT, info TEXT, data TEXT)'),
  db.prepare('CREATE TABLE IF NOT EXISTS m33_log (id TEXT PRIMARY KEY, at TEXT, by TEXT, user TEXT, role TEXT, plan TEXT, file TEXT, ini TEXT, info TEXT, restAt TEXT, restBy TEXT)')]); M33_READY = true; }
const M33_DAYS = 30;
const M33_SKIP = { m33_trash: 1, m33_log: 1, inv_moves: 1, audit: 1, kv: 1, plans: 1 };
/* every table with a «plan» column; lab rows by lab id; file chunks by file id; accounting documents of the patient's invoices */
function m33Cols(sql) { const a = String(sql || ''), i = a.indexOf('('), j = a.lastIndexOf(')'); if (i < 0 || j < i) return []; const body = a.slice(i + 1, j), out = []; let d = 0, cur = '';
  for (const ch of body) { if (ch === '(') d++; else if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur); cur = '' } else cur += ch } out.push(cur);
  return out.map(x => x.trim().replace(/^[`"\[]|[`"\]]$/g, '')).map(x => x.split(/[\s`"\]]+/)[0]).filter(n => n && !/^(PRIMARY|UNIQUE|CHECK|FOREIGN|CONSTRAINT)$/i.test(n)); }
/* audit2 #13: a full delete never frees a number. The highest invoice / voucher / lab work / lab ledger number in use when a file is deleted stays in kv
   (m33no:<table>, only goes up); every new number is above it, and a restored row whose number was taken meanwhile gets a new one. */
const M33_NO = { labs: 1000, fin_inv: 0, fin_doc: 0, lab_inv: 0 };
function m33NoNext(t) { return `(SELECT MAX(COALESCE((SELECT MAX(no) FROM ${t}),${M33_NO[t] || 0}),COALESCE((SELECT CAST(v AS INTEGER) FROM kv WHERE k='m33no:${t}'),0))+1)`; }
async function m33Hw(db, t) { try { return Number(((await db.prepare('SELECT v FROM kv WHERE k=?').bind('m33no:' + t).first()) || {}).v) || 0; } catch (e) { return 0; } }
async function m33Tables(db, all) { const { results } = await db.prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all(); const T = {};
  for (const r of results || []) { if (!all && M33_SKIP[r.name]) continue; let cols = [];
    try { const c = await db.prepare('SELECT name FROM pragma_table_info(?)').bind(r.name).all(); cols = (c.results || []).map(x => x.name) } catch (e) { cols = [] }
    if (!cols.length) cols = m33Cols(r.sql); T[r.name] = cols; }
  return T; }
/* every stored row of a patient, for the full delete and its restore */
async function m33Collect(db, id) {
  const out = await collectPatientRows(db, id);
  await addSurgerySnapshots(db, id, out);
  await addPatientMarks(db, id, out);
  await addPaymentVouchers(db, out);
  await addHealingReturnVouchers(db, id, out);
  return out;
}
async function collectPatientRows(db, id) {
  const T = await m33Tables(db), out = { plans: [] }, q = async (t, w, v) => { if (!T[t] && t !== 'plans') return []; if (!v.length) return []; const R = [];
    for (let i = 0; i < v.length; i += 80) { const s = v.slice(i, i + 80); const { results } = await db.prepare(`SELECT * FROM ${t} WHERE ${w} IN (${s.map(() => '?').join(',')})`).bind(...s).all(); R.push(...(results || [])); } return R; };
  out.plans = await q('plans', 'id', [id]);
  for (const t of Object.keys(T)) if (T[t].includes('plan')) { const r = await q(t, 'plan', [id]); if (r.length) out[t] = r; }
  const labs = (out.labs || []).map(r => r.id);
  for (const t of Object.keys(T)) if (T[t].includes('lab') && !T[t].includes('plan') && t !== 'labs') { const r = await q(t, 'lab', labs); if (r.length) out[t] = r; }
  else if (T[t].includes('lab') && T[t].includes('plan') && labs.length) { const have = new Set((out[t] || []).map(x => x.id)); const r = (await q(t, 'lab', labs)).filter(x => !have.has(x.id)); if (r.length) out[t] = (out[t] || []).concat(r); }
  const fids = (out.lab_file || []).map(r => r.id); if (fids.length && T.lab_fchunk) { const r = await q('lab_fchunk', 'fid', fids); if (r.length) out.lab_fchunk = r; }
  const invs = (out.fin_inv || []).map(r => r.id); if (invs.length && T.fin_doc) { const { results } = await db.prepare(`SELECT * FROM fin_doc WHERE src='inv' AND ref IN (${invs.map(() => '?').join(',')})`).bind(...invs).all(); const docs = results || [];
    if (docs.length) { out.fin_doc = docs; const L = await q('fin_line', 'doc', docs.map(d => d.id)); if (L.length) out.fin_line = L; } }
  const kv = []; for (const k of ['a17:' + id]) { const v = await kvGet(db, k); if (v != null) kv.push({ k, v }); } if (kv.length) out._kv = kv;
  const { results: mv } = await db.prepare('SELECT item, SUM(delta) s FROM inv_moves WHERE ref=? GROUP BY item').bind(id).all();
  out._stock = (mv || []).filter(m => Number(m.s) < 0).map(m => ({ item: m.item, n: -Number(m.s) }));
  return out;
}
/* the pictures kept for the same-day correction of a surgery session */
async function addSurgerySnapshots(db, id, out) {
  try { const { results: sn } = await db.prepare('SELECT * FROM surg_snap WHERE pid=?').bind(id).all(); if ((sn || []).length) out._snap = sn; } catch (e) { /* no table yet */ }
}
/* the kv marks of the patient: closed file, held impression task, accepted amounts */
async function addPatientMarks(db, id, out) {
  try { const have = new Set((out._kv || []).map(k => k.k)), kv = out._kv || [];
    const { results } = await db.prepare("SELECT k, v FROM kv WHERE k IN (?, ?) OR k LIKE ?").bind('m54c:' + id, 'm53impr:' + id, 'fx4ok:' + id + ':%').all();
    (results || []).forEach(r => { if (!have.has(r.k)) { kv.push({ k: r.k, v: r.v }); have.add(r.k); } }); if (kv.length) out._kv = kv; } catch (e) { console.error('cl15 kv', e && e.message); }
}
/* the accounting vouchers of the payments, with their lines */
async function addPaymentVouchers(db, out) {
  try { const pids = (out.pays || []).map(p => p.id); if (pids.length) { const docs = [];
      for (let i = 0; i < pids.length; i += 80) { const s = pids.slice(i, i + 80); const { results } = await db.prepare(`SELECT * FROM fin_doc WHERE src IN ('pay','mpay','pchq','pchr') AND ref IN (${s.map(() => '?').join(',')})`).bind(...s).all(); docs.push(...(results || [])); }
      const have = new Set((out.fin_doc || []).map(d => d.id)), add = docs.filter(d => !have.has(d.id));
      if (add.length) { out.fin_doc = (out.fin_doc || []).concat(add); const ids = add.map(d => d.id), L = [];
        for (let i = 0; i < ids.length; i += 80) { const s = ids.slice(i, i + 80); const { results } = await db.prepare(`SELECT * FROM fin_line WHERE doc IN (${s.map(() => '?').join(',')})`).bind(...s).all(); L.push(...(results || [])); }
        if (L.length) out.fin_line = (out.fin_line || []).concat(L); } } } catch (e) { console.error('cl15 docs', e && e.message); }
}
/* the vouchers of returned healings (src 'hlr', ref «plan:n») */
async function addHealingReturnVouchers(db, id, out) {
  try { const { results: hd } = await db.prepare("SELECT * FROM fin_doc WHERE src='hlr' AND substr(ref,1,?)=?").bind(id.length + 1, id + ':').all();
    if ((hd || []).length) { const { results: hl } = await db.prepare("SELECT * FROM fin_line WHERE doc IN (SELECT id FROM fin_doc WHERE src='hlr' AND substr(ref,1,?)=?)").bind(id.length + 1, id + ':').all();
      out.fin_doc = (out.fin_doc || []).concat(hd); if ((hl || []).length) out.fin_line = (out.fin_line || []).concat(hl); } } catch (e) { console.error('hlr docs', e && e.message); }
}
const M33_LB = { appts: 'نوبت', pays: 'پرداخت', refunds: 'بازپرداخت', tasks: 'کار منشی', labs: 'کار لابراتوار', files: 'فایل/تصویر', lab_file: 'فایل لابراتوار', fx_note: 'یادداشت', fin_inv: 'صورتحساب', rxlog: 'نسخه', xl_work: 'کار ثبت‌شده' };
function m33Info(S) { const n = {}; for (const t of Object.keys(S)) if (!t.startsWith('_') && t !== 'plans' && Array.isArray(S[t]) && S[t].length) n[t] = S[t].length;
  const pays = (S.pays || []).filter(p => p.st !== 'del').reduce((a, p) => a + (Number(p.amount) || 0), 0), stock = (S._stock || []).reduce((a, x) => a + x.n, 0);
  const txt = Object.keys(M33_LB).filter(t => n[t]).map(t => M33_LB[t] + ': ' + n[t]); if (stock) txt.push('فیکسچر برگشتی به انبار: ' + stock);
  return { n, pays, stock, txt }; }
/* fa1 I: the money a full delete takes out, for the permanent record — received payments (st 'ok', as the reports count them) apart from waiting / bounced cheques and
   rows with any other state, paid / unpaid refunds, invoices and vouchers (count and sum), and how many of those rows are on a closed cash day or in the locked accounting period */
async function m33Money(db, S) {
  const num = v => Number(v) || 0, sum = (a, k) => a.reduce((s, r) => s + num(r[k]), 0), day = v => { try { return tehranDay(v) } catch (e) { return '' } };
  const pays = (S.pays || []).filter(p => p.st !== 'del'), pk = st => pays.filter(p => (st ? p.st === st : !['ok', 'wait', 'bounce'].includes(p.st))), pOk = pk('ok'), pW = pk('wait'), pB = pk('bounce'), pX = pk(''), rf = (S.refunds || []).filter(r => r.st === 'paid'), rfo = (S.refunds || []).filter(r => r.st !== 'paid' && r.st !== 'cancel'),
    inv = (S.fin_inv || []).filter(v => v.st !== 'void'), docs = (S.fin_doc || []).filter(d => d.st !== 'void'), live = new Set(docs.map(d => d.id));
  const days = pays.map(p => day(p.at)).concat(rf.map(r => day(r.paidAt || r.at)), inv.map(v => v.day), docs.map(d => d.day)).filter(isDay), uniq = [...new Set(days)], cl = new Set();
  for (let i = 0; i < uniq.length; i += 80) { const s = uniq.slice(i, i + 80); (await db.prepare(`SELECT day FROM cash WHERE day IN (${s.map(() => '?').join(',')})`).bind(...s).all()).results.forEach(r => cl.add(r.day)); }
  let lockDay = ''; try { lockDay = (await finSet(db)).lockDay || ''; } catch (e) { }
  return { pays: { n: pOk.length, sum: sum(pOk, 'amount'), wait: pW.length, waitSum: sum(pW, 'amount'), bounce: pB.length, bounceSum: sum(pB, 'amount'), other: pX.length, otherSum: sum(pX, 'amount') }, refunds: { n: rf.length, sum: sum(rf, 'amount'), open: rfo.length, openSum: sum(rfo, 'amount') }, inv: { n: inv.length, sum: sum(inv, 'net') },
    docs: { n: docs.length, sum: sum((S.fin_line || []).filter(l => live.has(l.doc) && num(l.live) === 1), 'dr') }, closed: days.filter(d => cl.has(d)).length, locked: lockDay ? days.filter(d => d <= lockDay).length : 0, lockDay }; }
/* the cash of the file's rows by day (received payments +, refunds paid in cash −), as the closing of a cash day counts it: a delete takes it out of the closed days, a restore puts it back */
function m33CashDays(S, k) { const sh = {}, add = (at, v) => { let d = ''; try { d = tehranDay(at); } catch (e) { } if (at && isDay(d) && v) sh[d] = (sh[d] || 0) + k * v; };
  (S.pays || []).forEach(p => { if (p.kind === 'cash' && p.st !== 'del') add(p.at, Number(p.amount) || 0); }); (S.refunds || []).forEach(r => { if (r.st === 'paid' && r.method === 'cash') add(r.paidAt, -(Number(r.amount) || 0)); }); return sh; }
/* money of another, still existing file that hangs on this one: stop = this file received a credit transfer («انتقال بستانکاری») that is still live, so a delete
   would take the amount from the giver too and the transfer could no longer be undone; warn = the same for a re-split joint payment, which has no undo */
async function m33Linked(db, id, S) {
  const own = (S.pays || []).filter(p => p.kind === 'tr' && p.st !== 'del' && p.grp), stop = [], warn = {}, N = v => ux2N(v) + ' تومان';
  for (const g of [...new Set(own.map(p => p.grp))]) { const v = own.filter(p => p.grp === g).reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const o = await db.prepare("SELECT o.id, o.name, o.data FROM pays p JOIN plans o ON o.id=p.plan WHERE p.grp=? AND p.kind='tr' AND p.st<>'del' AND p.plan<>? LIMIT 1").bind(g, id).first(); if (!o) continue;
    const nm = '«' + (o.name || 'بیمار') + '»' + (rcmFile(o) ? ' (پرونده ' + rcmFile(o) + ')' : '');
    if (/^cm-/.test(g)) { if (v > 0) stop.push(N(v) + ' از بستانکاری ' + nm); } else (warn[o.id] = warn[o.id] || { nm, v: 0 }).v += v; }
  const w = Object.values(warn).filter(x => x.v > 0).map(x => N(x.v) + ' از سهم ' + x.nm);
  return { stop: stop.length ? stop.join(' و ') + ' به این پرونده منتقل شده است. اول «برگرداندن انتقال» را در بخش پرداخت‌ها بزنید، بعد پرونده را حذف کنید. چیزی حذف نشد.' : '',
    warn: w.length ? w.join(' و ') + ' در پرداخت مشترک به این پرونده منتقل شده است؛ با حذف این پرونده، این مبلغ به آن پرونده برنمی‌گردد.' : '' }; }
const m33Ini = name => String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 4).map(w => [...w][0] + '.').join('');
/* fa1 I: a trash row without a permanent record (a delete made before m33_log existed) gets one from its stored rows before the purge can drop it; «late» says the
   closed day / locked period were looked up now and the kind of login is not known */
async function m33Purge(db) { const cut = new Date(Date.now() - M33_DAYS * 864e5).toISOString();
  const { results: old } = await db.prepare('SELECT t.id, t.plan, t.name, t.file, t.at, t.by, t.data FROM m33_trash t LEFT JOIN m33_log l ON l.id=t.id WHERE l.id IS NULL').all();
  for (const t of old || []) { const I = await m33Money(db, parse(t.data, {}) || {}); I.late = 1;
    await db.prepare('INSERT OR IGNORE INTO m33_log (id, at, by, user, role, plan, file, ini, info, restAt, restBy) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(t.id, t.at || '', t.by || '', '', '', t.plan || '', t.file || '', m33Ini(t.name), JSON.stringify(I), '', '').run(); }
  await db.prepare('DELETE FROM m33_trash WHERE at < ?').bind(cut).run(); }
/* full delete of a file (manager): info, delete, the deleted files, restore. The surgery pictures live in a table without a «plan» column, so they go and come back here */
async function m33Op(db, req, role) {
  const snap = await readDeletedSurgerySnapshots(db, req, role);
  const r = await runFullDeleteOp(db, req, role);
  try { if (r && r.ok && req.op === 'ptDel') await db.prepare('DELETE FROM surg_snap WHERE pid=?').bind(tcut(req.id, 80)).run(); } catch (e) { /* no table */ }
  try { if (r && r.ok && req.op === 'ptRest' && Array.isArray(snap) && snap.length) { await m42dInit(db);
    const cols = ['pid', 'n', 'at', 'day', 'by', 'name', 'edits', 'before', 'after'];
    await db.batch(snap.map(x => db.prepare(`INSERT OR IGNORE INTO surg_snap (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map(c => x[c] === undefined ? null : x[c])))); } } catch (e) { console.error('cl15 snap', e && e.message); }
  return r;
}
/* read before the restore, which removes the stored copy */
async function readDeletedSurgerySnapshots(db, req, role) {
  if (!(req && req.op === 'ptRest' && role === 'manager')) return null;
  try { await m33Init(db); const t = await db.prepare('SELECT data FROM m33_trash WHERE id=?').bind(tcut(req.tid, 40)).first(); return t ? ((parse(t.data, {}) || {})._snap || null) : null; } catch (e) { return null; }
}
async function runFullDeleteOp(db, req, role) {
  if (role !== 'manager') return { ok: false, error: 'حذف کامل پرونده فقط با مدیر است.' };
  await m33Init(db); const op = req.op, by = tcut(req.by, 60) || 'مدیر';
  if (op === 'ptTrash') { await m33Purge(db); const { results } = await db.prepare('SELECT id, plan, name, file, at, by, info FROM m33_trash ORDER BY at DESC LIMIT 300').all();
    /* fa1 I: the permanent record of the deletes that were not put back (a restored file has everything again; its row stays in m33_log with restAt) */
    const { results: lg } = await db.prepare("SELECT id, at, by, user, file, ini, info FROM m33_log WHERE COALESCE(restAt,'')='' ORDER BY at DESC LIMIT 300").all();
    return { ok: true, days: M33_DAYS, items: (results || []).map(r => Object.assign({ id: r.id, plan: r.plan, name: r.name, file: r.file, at: r.at, by: r.by }, { info: parse(r.info, {}) || {} })),
      log: (lg || []).map(r => ({ id: r.id, at: r.at, by: r.by, user: r.user || '', file: r.file || '', ini: r.ini || '', info: parse(r.info, {}) || {} })) }; }
  if (op === 'ptInfo' || op === 'ptDel') {
    const id = tcut(req.id, 80), o = id ? await getRow(db, id) : null; if (!o) return { ok: false, error: 'این پرونده پیدا نشد (شاید همین حالا حذف شده).' };
    const S = await m33Collect(db, id), I = m33Info(S), x = parse(o.data, {}) || {}, h = x.h || {}, file = tcut(h.file || h.pfile || '', 20);
    const X = await m33Linked(db, id, S);
    if (op === 'ptInfo') return Object.assign({ ok: true, name: o.name || '', file, info: I }, X.stop ? { stop: X.stop } : {}, X.warn ? { warn: X.warn } : {});
    if (X.stop) return { ok: false, error: X.stop };
    const tid = 't' + uuid().slice(0, 12), now = nowIso(), ops = [...closedCashOps(db, m33CashDays(S, -1), 'EXISTS (SELECT 1 FROM plans WHERE id=?)', id), db.prepare('INSERT INTO m33_trash (id, plan, name, file, at, by, info, data) VALUES (?,?,?,?,?,?,?,?)').bind(tid, id, o.name || '', file, now, by, JSON.stringify(I), JSON.stringify(S))];
    ops.push(db.prepare('INSERT INTO m33_log (id, at, by, user, role, plan, file, ini, info, restAt, restBy) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(tid, now, by, req._user ? tcut(req._user.name, 60) : '', tcut(req._role || role, 20), id, file, m33Ini(o.name), JSON.stringify(await m33Money(db, S)), '', ''));
    for (const t of Object.keys(M33_NO)) if (Array.isArray(S[t]) && S[t].length) ops.push(db.prepare(`INSERT INTO kv (k,v,t) VALUES (?, CAST((SELECT MAX(COALESCE((SELECT MAX(no) FROM ${t}),0),COALESCE((SELECT CAST(v AS INTEGER) FROM kv WHERE k=?),0))) AS TEXT), ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, t=excluded.t`).bind('m33no:' + t, 'm33no:' + t, Date.now())); /* audit2 #13 */
    const del = (t, col, v) => { for (let i = 0; i < v.length; i += 80) { const s = v.slice(i, i + 80); ops.push(db.prepare(`DELETE FROM ${t} WHERE ${col} IN (${s.map(() => '?').join(',')})`).bind(...s)); } };
    for (const t of Object.keys(S)) { if (t.startsWith('_') || !Array.isArray(S[t]) || !S[t].length) continue;
      if (t === 'lab_fchunk') { del(t, 'fid', [...new Set(S[t].map(r => r.fid))]); continue }
      if (S[t][0].id === undefined && S[t][0].plan !== undefined) { del(t, 'plan', [id]); continue } /* a table without its own id (unc_rec) */
      del(t, 'id', S[t].map(r => r.id)); }
    for (const k of (S._kv || [])) ops.push(db.prepare('DELETE FROM kv WHERE k=?').bind(k.k));
    for (const m of (S._stock || [])) ops.push(...invMoveOps(db, m.item, m.n, 'ret', by, 'حذف کامل پرونده — برگشت به انبار', id, o.name || '', {}));
    if ((S._stock || []).length) ops.push(invBump(db));
    ops.push(bump(db)); await db.batch(ops); await m33Purge(db);
    return { ok: true, trash: tid, name: o.name || '', info: I }; }
  if (op === 'ptRest') {
    const tid = tcut(req.tid, 40), t = await db.prepare('SELECT * FROM m33_trash WHERE id=?').bind(tid).first(); if (!t) return { ok: false, error: 'این مورد در پرونده‌های حذف‌شده نیست (شاید بیش از ' + M33_DAYS + ' روز گذشته).' };
    if (await getRow(db, t.plan)) return { ok: false, error: 'پرونده‌ای با همین شناسه هم‌اکنون در بایگانی هست.' };
    const S = parse(t.data, {}) || {}, T0 = await m33Tables(db, true), T = {}; for (const k of Object.keys(T0)) if (!M33_SKIP[k] || k === 'plans') T[k] = T0[k];
    const ops = closedCashOps(db, m33CashDays(S, 1), 'NOT EXISTS (SELECT 1 FROM plans WHERE id=?)', t.plan), skipped = [], nos = [];
    for (const tb of Object.keys(S)) { if (tb.startsWith('_') || !Array.isArray(S[tb])) continue; const cols0 = T[tb]; if (!cols0) { if (S[tb].length) skipped.push(tb); continue }
      for (const r of S[tb]) { const cols = Object.keys(r).filter(c => cols0.includes(c)); if (!cols.length) continue;
        if (M33_NO[tb] !== undefined && cols.includes('no') && cols.includes('id') && r.no != null && r.no !== '') { /* audit2 #13: a number taken meanwhile by another row gets the next free one */
          if (!(await db.prepare(`SELECT 1 y FROM ${tb} WHERE id=?`).bind(r.id).first())) nos.push({ t: tb, id: r.id, no: r.no }); /* a row already there is left alone (INSERT OR IGNORE) and is not reported as renumbered */ const B = [];
          const V = cols.map(c => { if (c === 'no') { B.push(r.no, r.id, r.no); return `CASE WHEN EXISTS (SELECT 1 FROM ${tb} WHERE no=? AND id<>?) THEN ${m33NoNext(tb)} ELSE ? END`; } B.push(r[c]); return '?'; });
          ops.push(db.prepare(`INSERT OR IGNORE INTO ${tb} (${cols.join(',')}) VALUES (${V.join(',')})`).bind(...B)); continue; }
        ops.push(db.prepare(`INSERT OR IGNORE INTO ${tb} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map(c => r[c]))); } }
    for (const k of (S._kv || [])) ops.push(kvSet(db, k.k, k.v));
    for (const m of (S._stock || [])) ops.push(...invMoveOps(db, m.item, -m.n, 'use', by, 'بازگردانی پرونده‌ی حذف‌شده', t.plan, t.name || '', {}));
    if ((S._stock || []).length) ops.push(invBump(db));
    ops.push(db.prepare('DELETE FROM m33_trash WHERE id=?').bind(tid), db.prepare('UPDATE m33_log SET restAt=?, restBy=? WHERE id=?').bind(nowIso(), by, tid), bump(db));
    for (let i = 0; i < ops.length; i += 400) await db.batch(ops.slice(i, i + 400));
    const renum = []; for (const x of nos) { const now = await db.prepare(`SELECT no FROM ${x.t} WHERE id=?`).bind(x.id).first(); if (now && String(now.no) !== String(x.no)) renum.push({ t: x.t, id: x.id, old: x.no, no: now.no }); }
    const rl = renum.filter(x => x.t === 'labs').map(x => x.id), up = [];
    for (const lid of rl) for (const tb of ['lab_ret', 'lab_ev']) if (T[tb] && T[tb].includes('no') && T[tb].includes('lab')) up.push(db.prepare(`UPDATE ${tb} SET no=(SELECT no FROM labs WHERE id=?) WHERE lab=?`).bind(lid, lid));
    if (up.length) await db.batch(up);
    return { ok: true, id: t.plan, name: t.name || '', skipped, renum }; }
  return { ok: false, error: 'عملیات نامعتبر.' };
}

