/* collects every row of the database that belongs to one patient, for the full delete */
const TABLES_SKIPPED_ON_DELETE = { m33_trash: 1, m33_log: 1, inv_moves: 1, audit: 1, kv: 1, plans: 1 };
/* every table with a «plan» column; lab rows by lab id; file chunks by file id; accounting documents of the patient's invoices */
function parseTableColumns(sql) { const a = String(sql || ''), i = a.indexOf('('), j = a.lastIndexOf(')'); if (i < 0 || j < i) return []; const body = a.slice(i + 1, j), out = []; let d = 0, cur = '';
  for (const ch of body) { if (ch === '(') d++; else if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur); cur = '' } else cur += ch } out.push(cur);
  return out.map(x => x.trim().replace(/^[`"\[]|[`"\]]$/g, '')).map(x => x.split(/[\s`"\]]+/)[0]).filter(n => n && !/^(PRIMARY|UNIQUE|CHECK|FOREIGN|CONSTRAINT)$/i.test(n)); }
/* audit2 #13: a full delete never frees a number. The highest invoice / voucher / lab work / lab ledger number in use when a file is deleted stays in kv
   (m33no:<table>, only goes up); every new number is above it, and a restored row whose number was taken meanwhile gets a new one. */
const NUMBERED_TABLE_BASES = { labs: 1000, fin_inv: 0, fin_doc: 0, lab_inv: 0 };
function getNextNumberSql(t) { return `(SELECT MAX(COALESCE((SELECT MAX(no) FROM ${t}),${NUMBERED_TABLE_BASES[t] || 0}),COALESCE((SELECT CAST(v AS INTEGER) FROM kv WHERE k='m33no:${t}'),0))+1)`; }
async function getHighestDeletedNumber(db, t) { try { return Number(((await db.prepare('SELECT v FROM kv WHERE k=?').bind('m33no:' + t).first()) || {}).v) || 0; } catch (e) { return 0; } }
async function getTableColumns(db, all) { const { results } = await db.prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all(); const T = {};
  for (const r of results || []) { if (!all && TABLES_SKIPPED_ON_DELETE[r.name]) continue; let cols = [];
    try { const c = await db.prepare('SELECT name FROM pragma_table_info(?)').bind(r.name).all(); cols = (c.results || []).map(x => x.name) } catch (e) { cols = [] }
    if (!cols.length) cols = parseTableColumns(r.sql); T[r.name] = cols; }
  return T; }
/* every stored row of a patient, for the full delete and its restore */
async function collectPatientData(db, id) {
  const out = await collectPatientRows(db, id);
  await addSurgerySnapshots(db, id, out);
  await addPatientMarks(db, id, out);
  await addPaymentVouchers(db, out);
  await addHealingReturnVouchers(db, id, out);
  return out;
}
async function collectPatientRows(db, id) {
  const T = await getTableColumns(db), out = { plans: [] }, q = async (t, w, v) => { if (!T[t] && t !== 'plans') return []; if (!v.length) return []; const R = [];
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
  const { results: mv } = await db.prepare('SELECT COALESCE(i.mto, m.item) item, SUM(m.delta) s FROM inv_moves m LEFT JOIN inv_items i ON i.id=m.item WHERE m.ref=? AND m.type<>\'out\' GROUP BY COALESCE(i.mto, m.item)').bind(id).all();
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
/* the vouchers of returned healings (src 'hlr') and of discount differences of a closed period (src 'cdd'), ref «plan:n», and of forgiven amounts (src 'wvr', ref «plan:id»; 'pchr': one reversed after a closing) */
async function addHealingReturnVouchers(db, id, out) {
  try { const { results: hd } = await db.prepare("SELECT * FROM fin_doc WHERE src IN ('hlr','wvr','pchr','cdd') AND substr(ref,1,?)=?").bind(id.length + 1, id + ':').all();
    if ((hd || []).length) { const { results: hl } = await db.prepare("SELECT * FROM fin_line WHERE doc IN (SELECT id FROM fin_doc WHERE src IN ('hlr','wvr','pchr','cdd') AND substr(ref,1,?)=?)").bind(id.length + 1, id + ':').all();
      out.fin_doc = (out.fin_doc || []).concat(hd); if ((hl || []).length) out.fin_line = (out.fin_line || []).concat(hl); } } catch (e) { console.error('hlr docs', e && e.message); }
}
