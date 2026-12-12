/* ---------- cl15 #1 (owner, 2026-12-12): cheques «ثبت‌نشده» and «برگشتی» and an alarm when the patient comes ----------
   «برگشتی» is the cheque's existing state (pays.st = 'bounce'). «ثبت‌نشده» (a Sayad cheque the patient has not registered) is a mark on a
   waiting cheque, kept apart in cl15_chq (id = the payment id); the cheque itself stays «در انتظار», so no balance, report or voucher changes.
   Until a mark is cleared (registered / cashed / deleted) or a bounced cheque is settled, reception sees a red badge on every card of that patient,
   the patient file shows a banner, and attendance answers with cl15Chq for the page's warning. ---------- */
let CL15C_READY = false;
async function cl15cInit(db) { if (CL15C_READY) return; await db.prepare('CREATE TABLE IF NOT EXISTS cl15_chq (id TEXT PRIMARY KEY, plan TEXT, at TEXT, by TEXT)').run(); CL15C_READY = true; }
/* plan → { u: count, us: sum, b: count, bs: sum } */
async function cl15ChqMap(db, plan) { await cl15cInit(db); const M = {}, w = plan ? ' AND p.plan=?' : '', a = plan ? [plan] : [];
  const one = (pl) => M[pl] = M[pl] || { u: 0, us: 0, b: 0, bs: 0 };
  const { results: B } = await db.prepare(`SELECT p.plan pl, COUNT(*) n, SUM(p.amount) s FROM pays p WHERE p.kind='chq' AND p.st='bounce'${w} GROUP BY p.plan`).bind(...a).all();
  (B || []).forEach(r => { if (!r.pl) return; const x = one(r.pl); x.b = Number(r.n) || 0; x.bs = Number(r.s) || 0; });
  const { results: U } = await db.prepare(`SELECT p.plan pl, COUNT(*) n, SUM(p.amount) s FROM cl15_chq c JOIN pays p ON p.id=c.id WHERE p.kind='chq' AND p.st='wait'${w} GROUP BY p.plan`).bind(...a).all();
  (U || []).forEach(r => { if (!r.pl) return; const x = one(r.pl); x.u = Number(r.n) || 0; x.us = Number(r.s) || 0; });
  return M; }
async function cl15ChqOp(db, req, role) {
  if (!['staff', 'consultant', 'accountant', 'manager'].includes(role)) return { ok: false, error: 'این کار با این ورود ممکن نیست.' };
  await cl15cInit(db);
  if (req.action === 'cl15ChqGet') { const plan = tcut(req.plan, 80); if (!plan) return { ok: false, error: 'پرونده مشخص نیست.' };
    const { results } = await db.prepare("SELECT c.id FROM cl15_chq c JOIN pays p ON p.id=c.id WHERE p.plan=? AND p.st='wait'").bind(plan).all();
    return { ok: true, ids: (results || []).map(r => r.id), alarm: (await cl15ChqMap(db, plan))[plan] || null }; }
  const id = tcut(req.id, 80), row = id ? await db.prepare('SELECT id, plan, kind, st FROM pays WHERE id=?').bind(id).first() : null;
  if (!row || row.kind !== 'chq') return { ok: false, error: 'این چک پیدا نشد.' };
  if (req.on) { if (row.st !== 'wait') return { ok: false, error: 'فقط چکِ «در انتظار» را می‌شود «ثبت‌نشده» زد.' };
    await db.batch([db.prepare('INSERT OR REPLACE INTO cl15_chq (id, plan, at, by) VALUES (?,?,?,?)').bind(id, row.plan || '', nowIso(), tcut(req.by, 60) || role), bump(db)]); }
  else await db.batch([db.prepare('DELETE FROM cl15_chq WHERE id=?').bind(id), bump(db)]);
  return { ok: true }; }
STAFF_ACTIONS.cl15ChqMark = 1; STAFF_ACTIONS.cl15ChqGet = 1; AUDIT_SKIP.cl15ChqGet = 1;
MGR_ACTIONS.cl15ChqMark = 1; MGR_ACTIONS.cl15ChqGet = 1; ACC_ACTIONS.cl15ChqMark = 1; ACC_ACTIONS.cl15ChqGet = 1;
/* the plan a «the patient came» request is about */
async function cl15CamePlan(db, req) { const a = req.action;
  if (a === 'apptSet' && req.st === 'done' && req.aid) { const r = await db.prepare('SELECT plan FROM appts WHERE id=?').bind(tcut(req.aid, 80)).first(); return r && r.plan || ''; }
  if (a === 'sendDoc' || a === 'queueReopen' || a === 'apptRef') return typeof req.id === 'string' ? req.id.slice(0, 80) : '';
  if ((a === 'queueAdd' || a === 'queueUpdate') && req.patient && req.patient.prev) return String(req.patient.prev).slice(0, 80);
  return ''; }
{ const _r = arc6Route; arc6Route = async function (db, req, role) {
  if (req && (req.action === 'cl15ChqMark' || req.action === 'cl15ChqGet')) return cl15ChqOp(db, req, role);
  const r = await _r.apply(this, arguments);
  try { if (req && ['apptSet', 'sendDoc', 'queueReopen', 'apptRef', 'queueAdd', 'queueUpdate'].includes(req.action)) {
      const plan = await cl15CamePlan(db, req); if (plan) { const x = (await cl15ChqMap(db, plan))[plan];
        if (x && (x.u || x.b)) { const out = r || { ok: true }; if (out.ok !== false) { out.cl15Chq = x; return out; } } } } } catch (e) { console.error('cl15 came', e && e.message); }
  return r; }; }
/* the reception / consultant cartables: the alarm of every patient */
queue0 = (orig => async function (db, v, sv, role, td) {
  const r = await orig.apply(this, arguments);
  if ((role === 'staff' || role === 'consultant') && r && r.ok && Array.isArray(r.items)) { try { r.cl15Chq = await cl15ChqMap(db); } catch (e) { console.error('cl15 queue', e && e.message); } }
  return r; })(queue0);
