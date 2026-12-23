/* ---------- m53a (owner, 2026-11-18): gaps of the patient flow (audit 2026-11-18-flow-gaps-m52a):
   (1) a patient still «منتظر پزشک / نزد پزشک / منتظر مشاور» from an earlier day → reception task «stuckq» (once a week while it lasts);
   (2) a patient sent to the surgery room on an earlier day with no session recorded → reception task «stucks»;
   (3) a surgery session that is not the last one: the impression task / appointment is held (kv m53impr:<id>) and comes back, with all the
       teeth, when the surgery is finished or stopped;
   (4) prosthesis work recorded while the surgery is not settled or not discharged (last 60 days) → reception task «nodis»;
   (5) open «numb / week / suture» follow-ups are closed when prosthesis work starts, or when they are 30 (suture: 60) days overdue.
   Tasks (1), (2), (4) close by themselves when the patient has moved on. The tick runs with reception's queue, at most once a minute. ---------- */
const M53_MOVED = 'خودکار: بیمار از این مرحله گذشت', M53_PROS = 'خودکار: بیمار به مرحله‌ی پروتز رسید', M53_OLD = 'خودکار: سررسید خیلی گذشته بود';
const M53_WHY = { waiting: 'منتظر پزشک مانده', reviewing: 'پزشک پرونده را باز کرده ولی طرح را نفرستاده', consult: 'منتظر مشاور مانده', consulting: 'نزد مشاور مانده؛ ثبت نهایی یا «تصمیم نگرفت» نخورده', surgery: 'جلسه‌ی جراحی ثبت نشده' };
let M53_T = 0;
/* m53Tick (the tick itself) is defined once in surgery/flow-audit-fixes.js, with the m53b and m54a parts */
/* queue0: this m53a layer is folded into queue0 (core/000), layer 7 */
/* (3) */
const m53Teeth = (a, b) => [...new Set(String(a || '').split(',').concat(String(b || '').split(',')).filter(Boolean))].join(',');
const m53Rows = async (db, id) => (await db.prepare("SELECT id, due, info, created FROM tasks WHERE plan=? AND kind='impr' AND done=0 ORDER BY due, created, id").bind(id).all()).results;
/* a held tooth that an open impression names (implanted again since) belongs to that impression: it leaves the hold; none left → the hold is over */
const m53Own = (k, L) => { const K = teethOf(k.info), own = K.filter(x => !L.some(t => teethOf(t.info).includes(x))); return !K.length || own.length === K.length ? k : own.length ? Object.assign({}, k, { info: own.join(',') }) : {}; };
async function m53Hold(db, id) {
  const L = await m53Rows(db, id); if (!L.length) return;
  const k1 = parse(await kvGet(db, 'm53impr:' + id), null) || {}, k = m53Own(k1, L), { ask, unc, ...k0 } = k, t = L.find(x => !k.due || !m53Apart(k, x));
  if (!t) { if (ask || k !== k1) await kvSet(db, 'm53impr:' + id, JSON.stringify(Object.assign({}, k0, unc ? { unc } : {}))).run(); return; } /* the later impressions stay open with their own dates; the hold is asked about again */
  const due = k.due && k.due > t.due ? k.due : t.due;
  /* audit2 review: a renewed hold is asked about again (m53Tick «ask» is dropped), and it is no longer only an uncovering's hold («unc» dropped) */
  await db.batch([kvSet(db, 'm53impr:' + id, JSON.stringify(Object.assign({}, k0, { due, info: m53Teeth(k.info, t.info) }))), db.prepare(`UPDATE appts SET st='cancel' WHERE task=? AND st='set'`).bind(t.id), db.prepare('DELETE FROM tasks WHERE id=?').bind(t.id), bump(db)]);
}
/* impressions of different teeth more than a month apart stay two works (as for the uncovering) */
const m53Apart = (k, t) => { const K = teethOf(k.info), T = teethOf(t.info); return K.length > 0 && T.length > 0 && !K.some(x => T.includes(x)) && Math.abs(Date.parse(t.due) - Date.parse(k.due)) / 864e5 > 30; };
/* the held teeth not delivered yet: once the prosthesis is done, a tooth delivered since its last placement needs no impression; one whose delivery is not known stays held */
const m53Left = (o, k) => { const pr = o && parse(o.pros, null), K = teethOf(k.info); if (!pr || pr.stage !== 'done' || !K.length) return k;
  const S = (parse(o.surg, null) || {}).sessions || [], map = pr.map || {}, at = t => S.reduce((m, s) => s && s.imp && s.imp[t] && String(s.savedAt || s.at || '') > m ? String(s.savedAt || s.at) : m, '');
  const got = t => (pr.sess || []).some(x => x && (x.ty || x.work) === 'deliv' && x.pt && x.pt[t] === 'a' && String(x.at || '') > at(t)) || ((pr.ts || {})[t] === 'done' && (!Object.keys(map).length || map[t] === 'a'));
  const left = K.filter(t => !got(t)); return !left.length ? {} : left.length === K.length ? k : Object.assign({}, k, { info: left.join(',') }); };
async function m53Release(db, id) {
  const k1 = parse(await kvGet(db, 'm53impr:' + id), null); if (!k1 || !k1.due) return;
  const o = await getRow(db, id), L = await m53Rows(db, id), k = m53Left(o, m53Own(k1, L)), ops = [db.prepare('DELETE FROM kv WHERE k=?').bind('m53impr:' + id)];
  /* audit2 review: a hold made only by an uncovering (m53UncHold) that was undone since (no done uncovering visit, no uncovered teeth) brings nothing back */
  if (k1.unc && !(await m53UncLive(db, o))) { ops.push(bump(db)); await db.batch(ops); return; }
  const t = k.due ? L.find(x => !m53Apart(k, x)) || L.find(x => x.due > k.due) : null;
  if (!k.due) { /* every held tooth has its own open impression, or was delivered */ }
  else if (t && !m53Apart(k, t)) { const due = t.due > k.due ? t.due : k.due; ops.push(db.prepare('UPDATE tasks SET due=?, info=? WHERE id=?').bind(due, m53Teeth(k.info, t.info), t.id), db.prepare(`UPDATE appts SET day=? WHERE task=? AND st='set'`).bind(due, t.id)); }
  else if (o) { /* beside a later impression this one is the first: made before it, so the task tidy does not take the other for the first */
    const made = t && k.due < t.due && Date.parse(t.created) ? new Date(Date.parse(t.created) - 1000).toISOString() : nowIso(), tid = uuid(), now = nowIso(), h = (parse(o.data, {}) || {}).h || {}, ph = tcut(h.phone, 30);
    ops.push(db.prepare("INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,'','','',?,?)").bind(tid, o.id, o.name || '', ph, 'impr', k.due, made, tcut(k.info, 300)),
      db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), o.id, o.name || '', ph, k.due, '', 30, 'impr', tcut(h.doc, 80), 'قالب‌گیری', 'set', '', now, 'خودکار', tid)); }
  ops.push(bump(db)); await db.batch(ops);
}
/* audit2 #35: an uncovering done while the surgery is not finished (no prosthesis record yet): the impression (14 days later) is held the same way, with
   the uncovered teeth and the day (uday); m53Release brings it back when the surgery is finished or stopped, and surgStop then starts the prosthesis at it */
async function m53UncHold(db, o, a, aid, by) {
  const ap = aid ? await db.prepare('SELECT task FROM appts WHERE id=?').bind(String(aid)).first() : null, tid = (a && a.task) || (ap && ap.task) || '';
  const tk = tid ? await db.prepare('SELECT info FROM tasks WHERE id=?').bind(String(tid)).first() : null;
  const T = String((tk && tk.info) || '').split(',').map(x => x.trim()).filter(k => /^[UL][RL][1-8]$/.test(k) && (!Array.isArray(a.unc) || !a.unc.length || a.unc.includes(k))).slice(0, 32), td = tehranDay();
  let due = addDays(14); if (new Date(due + 'T12:00:00Z').getUTCDay() === 5) due = addDays(15);
  const k = parse(await kvGet(db, 'm53impr:' + o.id), null) || {};
  /* audit2 review: a new hold is asked about again («ask» dropped); «unc» marks a hold made only by this uncovering, checked by m53Release / surgStop */
  const { ask, ...k0 } = k, nu = !k.due || !!k.unc;
  await db.batch([kvSet(db, 'm53impr:' + o.id, JSON.stringify(Object.assign({}, k0, { due: k.due && k.due > due ? k.due : due, info: m53Teeth(k.info, T.join(',')), uday: k.uday || td }, nu ? { unc: 1 } : {}))), bump(db)]);
  if (T.length) await p5Unc(db, o.id, T, by); /* p5Unc skips teeth already recorded today (the caller records them too) */
}
/* audit2 review: an uncovering is still on record — a done uncovering visit, or uncovered teeth in the prosthesis record */
async function m53UncLive(db, o) {
  if (!o) return false; const p = parse(o.pros, null);
  if (p && p.unc && Object.keys(p.unc).length) return true;
  return !!(await db.prepare("SELECT id FROM appts WHERE plan=? AND kind='uncover' AND st='done' LIMIT 1").bind(o.id).first());
}
/* surgSave: the m53a part (m53Hold / m53Release after a saved session) is inside the single definition (surgery/024) */
/* surgStop: the m53a part (m53Release) is inside the single definition (surgery/038) */
/* (4) + (5) */
/* audit2 #25: st0 = the prosthesis stage before the session, work = its work. The delivery of an immediate temporary (stage tmpx / tmpd), or a session in
   the first ~3 weeks after the surgery that is not an impression or later (a check, a repair …), is not «prosthesis work started»: the post-op calls and
   the suture visit stay */
const M53_REAL = ['impr', 'crimpr', 'rscr', 'rabt', 'deliv'];
async function m53Pros(db, id, st0, work) {
  const o = await getRow(db, id); if (!o) return; const sg = parse(o.surg, null), ops = [];
  const early = ['tmpx', 'tmpd'].includes(st0 || '') || (!M53_REAL.includes(work || '') && !!(sg && sg.lastDay && String(sg.lastDay) > addDays(-21)));
  const open = early ? null : await db.prepare(`SELECT COUNT(*) c FROM tasks WHERE plan=? AND done=0 AND kind IN ('numb','week','suture')`).bind(id).first();
  if (open && Number(open.c) > 0) ops.push(closeTasks(db, id, ['numb', 'week', 'suture'], M53_PROS), db.prepare(`UPDATE appts SET st='cancel' WHERE plan=? AND st='set' AND kind='suture' AND task IN (SELECT id FROM tasks WHERE plan=? AND kind='suture')`).bind(id, id));
  if (sg && !sg.arc && (sg.sessions || []).length) { const pend = o.settle === 'pending', nd = !sg.dis && sg.lastDay && String(sg.lastDay) >= addDays(-60);
    if ((pend || nd) && !(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='nodis' AND done=0").bind(id).first())) ops.push(taskIns(db, o, 'nodis', tehranDay(), pend ? 'اختلاف هزینه‌ی جراحی تسویه نشده' + (nd ? ' و ترخیص ثبت نشده' : '') : 'ترخیص ثبت نشده')); }
  if (ops.length) { ops.push(bump(db)); await db.batch(ops); }
}
/* prosSess: this layer is folded into its single definition (prosthesis/033) */

