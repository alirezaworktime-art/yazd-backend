/* ---------- m54a (owner, 2026-11-18) — second audit (implant/audits/2026-11-18-full-flow-and-fields.md):
   tick: (W1) a cheque 3 days past its due date and still «در انتظار» → reception task «chqdue»; (W3) a «payok» task open for 3 days → task «payokl»;
   win-back: (W2) an impression / uncovering task 30 days overdue puts the patient in «بازگشت بیماران»;
   (W4) m54Close {id, op: close|open, reason, note}: a file is closed with a reason — its open tasks are closed, future appointments cancelled and
        it leaves the lists; it opens again by itself when the patient is sent into a queue again. Kept in kv (m54c:<id>, index m54closed);
   extra fields, kept in kv and never in the plan: m54Pat {id, op: get|set, x} (patient, medical, cheque owner, warranty, satisfaction, complaint),
   m54Surg {id, n, x} (per surgery session: anaesthesia, complication, graft / membrane lot, per implant lot / expiry / torque / ISQ / bone). ---------- */
const M54_WHY = { done: 'درمان تمام شد', dead: 'فوت بیمار', moved: 'مهاجرت / جابه‌جایی', else: 'ادامه‌ی درمان در جای دیگر', other: 'سایر' };
const M54_ACT = ['waiting', 'reviewing', 'consult', 'consulting', 'surgery'];
const m54Who = (req, role) => tcut((req._user && req._user.name) || req.by || ({ staff: 'منشی', consultant: 'مشاور', surgery: 'اتاق جراحی', doctor: 'پزشک' })[role] || '', 60);
const m54Ev = (db, id, who, role, kind, title, detail) => db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), id, nowIso(), who, role, kind, 'file', title, tcut(detail || '', 300));
const m54Closed = async db => { const a = parse(await kvGet(db, 'm54closed'), null); return Array.isArray(a) ? a : []; };
async function m54Close(db, req, role) {
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const id = String(req.id || ''), op = String(req.op || ''), o = await getRow(db, id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const L = await m54Closed(db), who = m54Who(req, role), now = nowIso(), cur = parse(await kvGet(db, 'm54c:' + id), null);
  if (op === 'open') { if (!cur) return { ok: true, same: 1 };
    await db.batch([db.prepare('DELETE FROM kv WHERE k=?').bind('m54c:' + id), kvSet(db, 'm54closed', JSON.stringify(L.filter(x => x !== id))), m54Ev(db, id, who, role, 'm54Close', 'پرونده دوباره باز شد', ''), bump(db)]); return { ok: true, c: null }; }
  if (op !== 'close') return { ok: false, error: 'درخواست درست نیست.' };
  if (M54_ACT.includes(o.queue || '')) return { ok: false, error: 'این بیمار همین الان در صف پزشک، مشاور یا اتاق جراحی است؛ اول کار او را تمام کنید.' };
  const reason = Object.prototype.hasOwnProperty.call(M54_WHY, req.reason) ? req.reason : ''; if (!reason) return { ok: false, error: 'دلیل بستن پرونده را انتخاب کنید.' };
  const note = tcut(req.note, 300); if (reason === 'other' && note.length < 3) return { ok: false, error: 'برای «سایر» دلیل را بنویسید.' };
  const c = { at: now, by: who, reason, why: M54_WHY[reason], note }, txt = 'پرونده بسته شد: ' + M54_WHY[reason];
  await db.batch([kvSet(db, 'm54c:' + id, JSON.stringify(c)), kvSet(db, 'm54closed', JSON.stringify(L.filter(x => x !== id).concat([id]).slice(-5000))),
    db.prepare('UPDATE tasks SET done=1, doneAt=?, note=? WHERE plan=? AND done=0').bind(now, txt, id), db.prepare("UPDATE appts SET st='cancel' WHERE plan=? AND st='set' AND day>=?").bind(id, tehranDay()),
    m54Ev(db, id, who, role, 'm54Close', txt, note), bump(db)]);
  return { ok: true, c };
}
STAFF_ACTIONS.m54Pat = 1; STAFF_ACTIONS.m54Surg = 1; STAFF_ACTIONS.m54Close = 1; SURG_ACTIONS.m54Pat = 1; SURG_ACTIONS.m54Surg = 1; DOC_ACTIONS.m54Pat = 1; DOC_ACTIONS.m54Surg = 1; MGR_ACTIONS.m54Pat = 1; ACC_ACTIONS.m54Pat = 1; AUDIT_SKIP.m54Pat = 1;
{ const _ar54 = arc6Route; arc6Route = async function (db, req, role) { const a = req && req.action;
  /* m54Pat and m54Surg never get here: m54c (174) answers both first, so their old code is gone */
  if (a === 'm54Close') return m54Close(db, req, role);
  return _ar54.apply(this, arguments); }; }
/* tick */
/* m53Tick — one definition with the patch layers m53a (plans/170, the base), m53b (surgery/171) and m54a (surgery/172); it lives here because
   the m54a part uses m54Closed (above). The three parts run in this order, each with its own change counter, exactly as the old chain did. */
async function m53Tick(db) {
  /* m53a: stuck patients (stuckq / stucks), tasks that closed by themselves, overdue follow-ups */
  {
  const td = tehranDay(), cut = new Date(td + 'T00:00:00+03:30').toISOString(), now = nowIso(), wk = new Date(Date.parse(cut) - 7 * 864e5).toISOString();
  let ch = 0; const run = async st => { const r = await st.run(); ch += (r && r.meta && r.meta.changes) || 0; };
  const Q = (await db.prepare(`SELECT id, name, data, queue FROM plans WHERE (queue IN ('waiting','reviewing') AND COALESCE(queuedAt,'')<>'' AND queuedAt<?) OR (queue IN ('consult','consulting') AND COALESCE(NULLIF(consultAt,''),queuedAt,'')<>'' AND COALESCE(NULLIF(consultAt,''),queuedAt)<?) OR (queue='surgery' AND COALESCE(surgAt,'')<>'' AND surgAt<?) LIMIT 300`).bind(cut, cut, cut).all()).results;
  if (Q.length) { const H = new Set((await db.prepare(`SELECT plan, kind FROM tasks WHERE kind IN ('stuckq','stucks') AND (done=0 OR created>=?)`).bind(wk).all()).results.map(t => t.kind + '|' + t.plan));
    for (const o of Q) { const kind = o.queue === 'surgery' ? 'stucks' : 'stuckq'; if (H.has(kind + '|' + o.id)) continue; await run(taskIns(db, o, kind, td, M53_WHY[o.queue] || '')); } }
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='stuckq' AND plan NOT IN (SELECT id FROM plans WHERE queue IN ('waiting','reviewing','consult','consulting'))`).bind(now, M53_MOVED));
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='stucks' AND plan NOT IN (SELECT id FROM plans WHERE queue='surgery')`).bind(now, M53_MOVED));
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='nodis' AND plan NOT IN (SELECT id FROM plans WHERE COALESCE(settle,'')='pending' OR (surg IS NOT NULL AND json_valid(surg) AND COALESCE(json_extract(surg,'$.dis'),'')=''))`).bind(now, M53_MOVED));
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND ((kind IN ('numb','week') AND due<?) OR (kind='suture' AND due<?))`).bind(now, M53_OLD, addDays(-30), addDays(-60)));
  if (ch) await db.batch([db.prepare(`UPDATE appts SET st='cancel' WHERE st='set' AND kind='suture' AND task IN (SELECT id FROM tasks WHERE done=1 AND kind='suture' AND note=?)`).bind(M53_OLD), bump(db)]);
  }
  /* m53b: «nodis» 60 days after the last surgery day; «pweek» 30 days overdue */
  {
  const now = nowIso(); let ch = 0; const run = async st => { const r = await st.run(); ch += (r && r.meta && r.meta.changes) || 0; };
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='nodis' AND plan IN (SELECT id FROM plans WHERE COALESCE(settle,'')<>'pending' AND surg IS NOT NULL AND json_valid(surg) AND COALESCE(json_extract(surg,'$.lastDay'),'')<>'' AND json_extract(surg,'$.lastDay')<?)`).bind(now, 'خودکار: بیش از ۶۰ روز از جراحی گذشت', addDays(-60)));
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='pweek' AND due<?`).bind(now, M53_OLD, addDays(-30)));
  if (ch) await db.batch([bump(db)]);
  }
  /* audit2 #34: an impression held for an unfinished surgery (m53a (3)) does not wait for ever: once it is due, a patient still «ادامه‌ی جراحی» with no booking
     task and no surgery visit booked (the «ادامه‌ی جراحی» task was closed with «بیمار نمی‌آید») gets that booking task once more — reception books the next
     session or presses «ادامه نمی‌دهد», which stops the surgery and brings the impression back */
  {
  const td = tehranDay(); let ch = 0; const CS = new Set(await m54Closed(db));
  const H = (await db.prepare(`SELECT k, v FROM kv WHERE k LIKE 'm53impr:%' LIMIT 300`).all()).results;
  for (const x of H) { const k = parse(x.v, null), id = String(x.k).slice(8); if (!k || !k.due || k.due > td || k.ask || CS.has(id)) continue;
    const o = await db.prepare('SELECT id, name, data, queue FROM plans WHERE id=?').bind(id).first(); if (!o || o.queue !== 'surgpart') continue;
    if (await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0").bind(id).first() || await db.prepare("SELECT id FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft')").bind(id, td).first()) continue;
    await db.batch([taskIns(db, o, 'book', td, 'cont'), kvSet(db, x.k, JSON.stringify(Object.assign({}, k, { ask: td })))]); ch++; }
  if (ch) await db.batch([bump(db)]);
  }
  /* m54a: W1 cheque past due (chqdue), W3 payok open 3 days (payokl), closed files */
  {
  const td = tehranDay(), now = nowIso(); let ch = 0; const run = async st => { const r = await st.run(); ch += (r && r.meta && r.meta.changes) || 0; };
  const wk = new Date(Date.now() - 7 * 864e5).toISOString(), d3 = new Date(Date.now() - 3 * 864e5).toISOString();
  /* closed files: back in a queue → open again; otherwise nothing is made for them */
  let CL = await m54Closed(db); if (CL.length) { const back = (await db.prepare(`SELECT id FROM plans WHERE queue IN ('waiting','reviewing','consult','consulting','surgery') AND id IN (${CL.map(() => '?').join(',')})`).bind(...CL).all()).results.map(x => x.id);
    if (back.length) { CL = CL.filter(x => !back.includes(x)); const ops = back.map(id => db.prepare('DELETE FROM kv WHERE k=?').bind('m54c:' + id)); ops.push(kvSet(db, 'm54closed', JSON.stringify(CL))); await db.batch(ops); ch++; } }
  const CS = new Set(CL);
  /* W1 */
  const cq = (await db.prepare(`SELECT plan, COUNT(*) n, MIN(due) d FROM pays WHERE kind='chq' AND st='wait' AND COALESCE(due,'')<>'' AND due<? GROUP BY plan LIMIT 300`).bind(addDays(-3)).all()).results.filter(x => !CS.has(x.plan));
  if (cq.length) { const H = new Set((await db.prepare(`SELECT plan FROM tasks WHERE kind='chqdue' AND (done=0 OR created>=?)`).bind(wk).all()).results.map(t => t.plan));
    for (const c of cq) { if (H.has(c.plan)) continue; const o = await db.prepare('SELECT id, name, data FROM plans WHERE id=?').bind(c.plan).first(); if (o) await run(taskIns(db, o, 'chqdue', td, c.n + ' چک · قدیمی‌ترین سررسید ' + c.d)); } }
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='chqdue' AND plan NOT IN (SELECT plan FROM pays WHERE kind='chq' AND st='wait' AND COALESCE(due,'')<>'' AND due<?)`).bind(now, M53_MOVED, td));
  /* W3 */
  const pk = (await db.prepare(`SELECT t.plan, t.created FROM tasks t WHERE t.kind='payok' AND t.done=0 AND t.created<? AND NOT EXISTS (SELECT 1 FROM tasks x WHERE x.plan=t.plan AND x.kind='payokl' AND x.created>=t.created) LIMIT 100`).bind(d3).all()).results.filter(x => !CS.has(x.plan));
  for (const t of pk) { const o = await db.prepare('SELECT id, name, data FROM plans WHERE id=?').bind(t.plan).first(); if (o) await run(taskIns(db, o, 'payokl', td, 'از ' + tehranDay(Date.parse(t.created)) + ' مانده است')); }
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='payokl' AND plan NOT IN (SELECT plan FROM tasks WHERE kind='payok' AND done=0)`).bind(now, M53_MOVED));
  if (ch) await db.batch([bump(db)]);
  }
}
/* closed files leave the lists (cards of patients who are in a queue again stay) */
queue0 = (orig => async function (db, v, sv, role, td) { const r = await orig.apply(this, arguments);
  try { if (r && r.ok) { const CL = await m54Closed(db); if (CL.length) { const S = new Set(CL);
    for (const k of Object.keys(r)) { const L = r[k]; if (!Array.isArray(L) || !L.length || typeof L[0] !== 'object' || !L[0]) continue;
      r[k] = L.filter(x => !x || !(k === 'items' ? (S.has(x.id) && !M54_ACT.includes(x.queue || '')) : (S.has(x.plan) || (x.plan === undefined && S.has(x.id))))); } } } } catch (e) { console.error('m54a closed', e && e.message); }
  return r; })(queue0);
/* win-back */
/* winback: this m54a part is inside the single definition (prosthesis/042) */

