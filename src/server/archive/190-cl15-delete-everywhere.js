/* ---------- cl15 #8 (owner, 2026-12-12): the manager's «حذف کامل پرونده» removes the patient from everywhere ----------
   (1) m33Collect also takes the surgery-day snapshots (surg_snap, by pid), the patient's own kv rows (m54c:, m53impr:, fx4ok:<id>:…) and the
       vouchers made from the patient's payments (fin_doc src pay / mpay with ref = a payment id, and their lines); all go to the 30-day trash with
       the rest and come back with «برگرداندن».
   (2) a device that still holds the deleted file (an old page, the offline outbox) can no longer write it back: any request for a file id that the
       permanent delete record (m33_log, not restored) names and that is no longer in plans is refused with gone: 1; the page then drops it.
   The trash and the permanent money record (m33_log) stay as they were. ---------- */
{ const _c = m33Collect; m33Collect = async function (db, id) { const out = await _c.apply(this, arguments);
  try { const { results: sn } = await db.prepare('SELECT * FROM surg_snap WHERE pid=?').bind(id).all(); if ((sn || []).length) out._snap = sn; } catch (e) { /* no table yet */ }
  try { const have = new Set((out._kv || []).map(k => k.k)), kv = out._kv || [];
    const { results } = await db.prepare("SELECT k, v FROM kv WHERE k IN (?, ?) OR k LIKE ?").bind('m54c:' + id, 'm53impr:' + id, 'fx4ok:' + id + ':%').all();
    (results || []).forEach(r => { if (!have.has(r.k)) { kv.push({ k: r.k, v: r.v }); have.add(r.k); } }); if (kv.length) out._kv = kv; } catch (e) { console.error('cl15 kv', e && e.message); }
  try { const pids = (out.pays || []).map(p => p.id); if (pids.length) { const docs = [];
      for (let i = 0; i < pids.length; i += 80) { const s = pids.slice(i, i + 80); const { results } = await db.prepare(`SELECT * FROM fin_doc WHERE src IN ('pay','mpay') AND ref IN (${s.map(() => '?').join(',')})`).bind(...s).all(); docs.push(...(results || [])); }
      const have = new Set((out.fin_doc || []).map(d => d.id)), add = docs.filter(d => !have.has(d.id));
      if (add.length) { out.fin_doc = (out.fin_doc || []).concat(add); const ids = add.map(d => d.id), L = [];
        for (let i = 0; i < ids.length; i += 80) { const s = ids.slice(i, i + 80); const { results } = await db.prepare(`SELECT * FROM fin_line WHERE doc IN (${s.map(() => '?').join(',')})`).bind(...s).all(); L.push(...(results || [])); }
        if (L.length) out.fin_line = (out.fin_line || []).concat(L); } } } catch (e) { console.error('cl15 docs', e && e.message); }
  return out; }; }
{ const _o = m33Op; m33Op = async function (db, req, role) {
  let snap = null; if (req && req.op === 'ptRest' && role === 'manager') { try { await m33Init(db); const t = await db.prepare('SELECT data FROM m33_trash WHERE id=?').bind(tcut(req.tid, 40)).first(); snap = t ? ((parse(t.data, {}) || {})._snap || null) : null; } catch (e) { } }
  const r = await _o.apply(this, arguments);
  try { if (r && r.ok && req.op === 'ptDel') await db.prepare('DELETE FROM surg_snap WHERE pid=?').bind(tcut(req.id, 80)).run(); } catch (e) { /* no table */ }
  try { if (r && r.ok && req.op === 'ptRest' && Array.isArray(snap) && snap.length) { await m42dInit(db);
    const cols = ['pid', 'n', 'at', 'day', 'by', 'name', 'edits', 'before', 'after'];
    await db.batch(snap.map(x => db.prepare(`INSERT OR IGNORE INTO surg_snap (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map(c => x[c] === undefined ? null : x[c])))); } } catch (e) { console.error('cl15 snap', e && e.message); }
  return r; }; }
/* (2) the guard */
function cl15PlanIds(req) { const L = [], add = v => { if (typeof v === 'string' && v && v.length <= 80) L.push(v); };
  if (!req || typeof req !== 'object') return L; add(req.id); add(req.plan); add(req.pid);
  ['record', 'pay', 'appt', 'task', 'lab', 'refund', 'note', 'file'].forEach(k => { const o = req[k]; if (o && typeof o === 'object') { add(o.plan); if (k === 'record') add(o.id); } });
  return [...new Set(L)]; }
async function cl15Gone(db, req) { const ids = cl15PlanIds(req); if (!ids.length) return '';
  try { await m33Init(db); for (const id of ids) { const g = await db.prepare("SELECT plan FROM m33_log WHERE plan=? AND COALESCE(restAt,'')='' LIMIT 1").bind(id).first(); if (g && !(await getRow(db, id))) return id; } } catch (e) { console.error('cl15 gone', e && e.message); }
  return ''; }
{ const _r = arc6Route; arc6Route = async function (db, req, role) {
  if (req && req.action !== 'm1Rep') { const g = await cl15Gone(db, req); if (g) return { ok: false, gone: 1, id: g, error: 'این پرونده را مدیر به‌طور کامل حذف کرده است.' }; }
  return _r.apply(this, arguments); }; }
