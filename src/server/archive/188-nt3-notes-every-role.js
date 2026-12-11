/* ---------- nt3 (owner, 2026-12-10): «بخش توضیحات در تمام کارتابل‌ها برای تمام نقش‌ها»
   (1) every role reads and writes the stage notes (fx_note): the manager and the storekeeper now write too (FX_W); the storekeeper reads them.
   (2) the writer is the logged-in person: with a personal account the server puts that account's name as the author of a new note; with a
       shared role password the typed name stays (required, as before). An edit never changes the writer (the editor goes to updBy), and a note
       is edited / deleted only from the cartable that wrote it, or by the manager (review 1).
       The cartable the note was written from is the note's role column (already stored), shown next to the writer.
   (3) the lab sees only notes addressed to the lab or written by the lab (checked here, not only hidden in the page); a plain lab employee (m40)
       only for patients that have an order referred to him.
   (4) action nt3: op 'counts' = notes per patient for the «📝 توضیحات (n)» button on cartable cards; op 'find' = the storekeeper's patient search
       (name or file number; id, name and file number only). ---------- */
FX_W.manager = 1; FX_W.inventory = 1;
Object.assign(INV_ACTIONS, { fxNote: 1, nt3: 1 });
for (const M of [STAFF_ACTIONS, DOC_ACTIONS, SURG_ACTIONS, ACC_ACTIONS, MGR_ACTIONS, LAB_ACTIONS]) M.nt3 = 1;
AUDIT_SKIP.nt3 = 1;
const nt3Tos = n => { try { const t = JSON.parse((n && n.tos) || '[]'); return Array.isArray(t) ? t : []; } catch (e) { return []; } };
const nt3ForLab = n => !!n && (n.role === 'lab' || nt3Tos(n).includes('lab'));
async function nt3LabOk(db, req, plan) { const me = await m40Me(db, req); if (!me) return true; if (!plan) return false;
  return !!(await db.prepare('SELECT 1 AS y FROM lab_step s JOIN labs l ON l.id=s.lab WHERE l.plan=? AND (s.asg=? OR s.acc_by=? OR s.done_by=?) LIMIT 1').bind(plan, me.id, me.id, me.id).first()); }
{ const _fx = fxNote; fxNote = async function (db, req, role) {
  const op = String((req && req.op) || 'list');
  if (role === 'lab' && !(await nt3LabOk(db, req, String((req && req.id) || '')))) return M40_NOT;
  const nm = req && req._user && tcut(String(req._user.name || '').trim(), 60);
  if ((op === 'edit' || op === 'del') && req && req.nid) { /* the note's own cartable (or the manager) changes it; the writer never changes */
    await fxInit(db); const n = await db.prepare('SELECT role, author, by FROM fx_note WHERE id=? AND del=0').bind(tcut(req.nid, 60)).first();
    if (n && role !== 'manager' && n.role !== role) return { ok: false, error: 'هر توضیح را فقط کارتابلی که آن را نوشته (یا مدیر) تغییر می‌دهد.' };
    if (n && op === 'edit') req.author = tcut(String(n.author || n.by || '').trim(), 60) || nm || req.author; }
  else if (nm && op === 'add') req.author = nm;
  const r = await _fx.apply(this, arguments);
  if (role === 'lab' && r && r.ok && Array.isArray(r.notes)) r.notes = r.notes.filter(nt3ForLab);
  return r; }; }
async function nt3(db, req, role) {
  const op = String((req && req.op) || '');
  if (op === 'counts') {
    if (role === 'lab') return { ok: true, n: {} };
    const ids = [...new Set((Array.isArray(req.ids) ? req.ids : []).filter(x => typeof x === 'string').map(x => tcut(x, 80)).filter(Boolean))].slice(0, 400), out = {};
    if (!ids.length) return { ok: true, n: out };
    await fxInit(db);
    for (let i = 0; i < ids.length; i += 90) { const part = ids.slice(i, i + 90);
      const { results } = await db.prepare(`SELECT plan, COUNT(*) AS c FROM fx_note WHERE del=0 AND plan IN (${part.map(() => '?').join(',')}) GROUP BY plan`).bind(...part).all();
      results.forEach(x => { out[x.plan] = Number(x.c) || 0; }); }
    return { ok: true, n: out };
  }
  if (op === 'find') {
    if (!['inventory', 'manager', 'accountant'].includes(role)) return { ok: false, error: 'این کار با این ورود ممکن نیست.' };
    const q = tcut(fxNum(String(req.q || '')).replace(/\s+/g, ' '), 60); if (q.length < 2) return { ok: true, items: [] };
    const like = '%' + q.replace(/[\\%_]/g, c => '\\' + c) + '%', F = "CASE WHEN json_valid(data) THEN json_extract(data,'$.h.file') END AS f";
    let byFile = []; /* the file number through its index (pf1), the name with LIKE: no JSON scan of every plan */
    try { byFile = (await db.prepare(`SELECT id, name, ${F} FROM plans INDEXED BY plans_hfile WHERE json_valid(data) AND CAST(json_extract(data,'$.h.file') AS TEXT)=? LIMIT 5`).bind(q).all()).results; } catch (e) { byFile = []; }
    const { results } = await db.prepare(`SELECT id, name, ${F} FROM plans WHERE name LIKE ? ESCAPE '\\' ORDER BY updatedAt DESC LIMIT 20`).bind(like).all();
    const seen = new Set(), L = []; for (const x of byFile.concat(results)) if (!seen.has(x.id) && L.length < 20) { seen.add(x.id); L.push(x); }
    return { ok: true, items: L.map(x => ({ id: x.id, name: x.name || '', file: x.f == null ? '' : String(x.f) })) };
  }
  return { ok: false, error: 'درخواست نامعتبر' };
}
{ const _an = arc6Route; arc6Route = async function (db, req, role) {
  if (req && req.action === 'nt3') return nt3(db, req, role);
  return _an.apply(this, arguments); }; }
