/* cheques the patient has not registered or that bounced, and the alarm when the patient comes */
/* ---------- owner, 2026-12-12: cheques «ثبت‌نشده» and «برگشتی» and an alarm when the patient comes ----------
   «برگشتی» is the cheque's existing state (pays.st = 'bounce'). «ثبت‌نشده» (a Sayad cheque the patient has not registered) is a mark on a
   waiting cheque, kept apart in cl15_chq (id = the payment id); the cheque itself stays «در انتظار», so no balance, report or voucher changes.
   Until a mark is cleared (registered / cashed / deleted) or a bounced cheque is settled, reception sees a red badge on every card of that patient,
   the patient file shows a banner, and attendance answers with cl15Chq for the page's warning. ---------- */
let CHEQUE_ALARM_READY = false;
async function initChequeAlarm(db) { if (CHEQUE_ALARM_READY) return; await db.prepare('CREATE TABLE IF NOT EXISTS cl15_chq (id TEXT PRIMARY KEY, plan TEXT, at TEXT, by TEXT)').run(); CHEQUE_ALARM_READY = true; }
/* plan → { u: count, us: sum, b: count, bs: sum }, u: unregistered, b: bounced; up, ups, bp, bps: what of them is of the prosthesis part */
async function loadChequeAlarms(db, plan) { await initChequeAlarm(db); const M = {}, w = plan ? ' AND p.plan=?' : '', a = plan ? [plan] : [];
  const one = (pl) => M[pl] = M[pl] || { u: 0, us: 0, b: 0, bs: 0, up: 0, ups: 0, bp: 0, bps: 0 }, ofPros = "SUM(p.part='p') np, SUM(CASE WHEN p.part='p' THEN p.amount ELSE 0 END) sp";
  const { results: B } = await db.prepare(`SELECT p.plan pl, COUNT(*) n, SUM(p.amount) s, ${ofPros} FROM pays p WHERE p.kind='chq' AND p.st='bounce'${w} GROUP BY p.plan`).bind(...a).all();
  (B || []).forEach(r => { if (!r.pl) return; const x = one(r.pl); x.b = Number(r.n) || 0; x.bs = Number(r.s) || 0; x.bp = Number(r.np) || 0; x.bps = Number(r.sp) || 0; });
  const { results: U } = await db.prepare(`SELECT p.plan pl, COUNT(*) n, SUM(p.amount) s, ${ofPros} FROM cl15_chq c JOIN pays p ON p.id=c.id WHERE p.kind='chq' AND p.st='wait'${w} GROUP BY p.plan`).bind(...a).all();
  (U || []).forEach(r => { if (!r.pl) return; const x = one(r.pl); x.u = Number(r.n) || 0; x.us = Number(r.s) || 0; x.up = Number(r.np) || 0; x.ups = Number(r.sp) || 0; });
  return M; }
async function runChequeAlarmOp(db, req, role) {
  if (!['staff', 'consultant', 'accountant', 'manager'].includes(role)) return { ok: false, error: 'این کار با این ورود ممکن نیست.' };
  await initChequeAlarm(db);
  if (req.action === 'cl15ChqGet') { const plan = trimToLength(req.plan, 80); if (!plan) return { ok: false, error: 'پرونده مشخص نیست.' };
    const { results } = await db.prepare("SELECT c.id FROM cl15_chq c JOIN pays p ON p.id=c.id WHERE p.plan=? AND p.st='wait'").bind(plan).all();
    return { ok: true, ids: (results || []).map(r => r.id), alarm: (await loadChequeAlarms(db, plan))[plan] || null }; }
  const id = trimToLength(req.id, 80), row = id ? await db.prepare('SELECT id, plan, kind, st FROM pays WHERE id=?').bind(id).first() : null;
  if (!row || row.kind !== 'chq') return { ok: false, error: 'این چک پیدا نشد.' };
  if (req.on) { if (row.st !== 'wait') return { ok: false, error: 'فقط چکِ «در انتظار» را می‌شود «ثبت‌نشده» زد.' };
    await db.batch([db.prepare('INSERT OR REPLACE INTO cl15_chq (id, plan, at, by) VALUES (?,?,?,?)').bind(id, row.plan || '', nowIso(), trimToLength(req.by, 60) || role), bumpQueueVersion(db)]); }
  else await db.batch([db.prepare('DELETE FROM cl15_chq WHERE id=?').bind(id), bumpQueueVersion(db)]);
  return { ok: true }; }
/* the plan a «the patient came» request is about */
async function findArrivedPlanId(db, req) { const a = req.action;
  if (a === 'apptSet' && req.st === 'done' && req.aid) { const r = await db.prepare('SELECT plan FROM appts WHERE id=?').bind(trimToLength(req.aid, 80)).first(); return r && r.plan || ''; }
  if (a === 'sendDoc' || a === 'queueReopen' || a === 'apptRef') return typeof req.id === 'string' ? req.id.slice(0, 80) : '';
  if ((a === 'queueAdd' || a === 'queueUpdate') && req.patient && req.patient.prev) return String(req.patient.prev).slice(0, 80);
  return ''; }
