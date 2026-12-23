/* ---- fix7b: surgery day → discharge → follow-ups → uncovering (journey review 2026-11-04) ---- */
const fx7bFri = d => (isDay(d) && new Date(d + 'T12:00:00Z').getUTCDay() === 5) ? addDays(1, d) : d;
/* R1 / A1 / A4: remember where the patient came from when sent to the surgeon */
/* toSurgery: «fx7back» is the fix7b part of the single definition (surgery/014) */
/* fx5SurgCancel (the fix7b version, the only one that ever ran) is defined once in finance/054 */
/* A7: the approximate uncovering date follows the surgeon's 3 / 4 months — now inside cov_ready (014-surgery-day.js) */
/* A3: a prosthesis record without a stage (uncovering recorded before the last session) does not stop the prosthesis start */
async function fx7bStash(db, o) { const p = o && o.pros ? parse(o.pros, null) : null; if (!o || !o.pros || (p && p.stage)) return null; await db.prepare('UPDATE plans SET pros=NULL WHERE id=?').bind(o.id).run(); return p || {}; }
async function fx7bUnstash(db, id, stash, ok) {
  const o = await getRow(db, id); const p = o && o.pros ? parse(o.pros, null) : null;
  if (ok && p && p.stage) { if (stash.unc) p.unc = Object.assign({}, stash.unc, p.unc || {}); p.log = (Array.isArray(stash.log) ? stash.log : []).concat(p.log || []).slice(-80); await db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(p), id).run(); }
  else if (!p) await db.prepare('UPDATE plans SET pros=? WHERE id=? AND pros IS NULL').bind(JSON.stringify(stash), id).run();
}
const FX7B_AK = { uncover: ['uncover', 'آنکاوری ایمپلنت‌ها'], impr: ['impr', 'قالب‌گیری'] };
const teethOf = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
/* two follow-ups of one kind are the same work when the second names every tooth of the first (or one names none): only then may one replace the other */
const sameFollowUp = (t, x) => !['uncover', 'impr'].includes(t.kind) || !teethOf(t.info).length || !teethOf(x.info).length || teethOf(t.info).every(k => teethOf(x.info).includes(k));
const sharesTeeth = (t, x) => ['uncover', 'impr'].includes(t.kind) && teethOf(t.info).some(k => teethOf(x.info).includes(k));
/* the uncovering work after a session (2026-12-22), the one place that decides it; returns the statements for the session's own batch:
   - a tooth implanted again (its months start again; also a second fixture after a failure in the same session) or removed leaves every open task, and the
     task of a visit already booked for an hour, which is otherwise left alone;
   - the cover-screw teeth join the latest open task, or get their own when the sessions are more than a month apart (B1); a task left without teeth is
     used again for them (as a new one: created now, so the task tidy asks for its own teeth), or closed;
   - only the automatic visit (no hour yet) moves with its task, and its automatic note names the task's teeth (a note a person wrote stays);
   - without the uncovering tick (ses.unc 0, R9) reception decides: a new task then has no visit. */
async function uncoverOps(db, o, ses, months, HOL, now) {
  const imp = ses.imp && typeof ses.imp === 'object' ? ses.imp : {}, removed = k => (imp[k] || {}).rs === 'fail' && !Number((imp[k] || {}).rep), ops = [];
  const cov = Object.keys(imp).filter(k => (imp[k] || {}).ht === 'cover' && !removed(k)), out = new Set(Object.keys(imp).filter(k => ['redo', 'fail'].includes((imp[k] || {}).rs)));
  if (!cov.length && !out.size) return ops;
  const ticked = !(ses.unc !== undefined && ses.unc !== null && ses.unc !== '' && Number(ses.unc) === 0), due = ex1Shift(addMonths(ticked ? months : 3), HOL);
  const days = (a, b) => (Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5;
  const L = (await db.prepare("SELECT id, due, info, created, done FROM tasks WHERE plan=? AND kind='uncover' AND (done=0 OR EXISTS (SELECT 1 FROM appts a WHERE a.task=tasks.id AND a.st='set' AND COALESCE(a.time,'')<>'')) ORDER BY due DESC, created DESC, id").bind(o.id).all()).results
    .map(t => { const had = teethOf(t.info); return { t, had, left: had.filter(k => !out.has(k)), far: days(due, t.due) > 30 && days(tehranDay(), tehranDay(t.created) || tehranDay()) > 30 }; });
  const held = new Set(L.flatMap(x => x.left)), add = cov.filter(k => !held.has(k));
  const into = add.length ? L.find(x => !Number(x.t.done) && (x.had.length ? !x.far || !x.left.length : ticked && !x.far)) : null;
  const note = i => FX7B_AK.uncover[1] + (i ? ' — دندان ' + i : ''), ph = tcut(((parse(o.data, {}) || {}).h || {}).phone, 30), doc = tcut(((parse(o.data, {}) || {}).h || {}).doc, 80);
  for (const x of L) { const T = x === into ? x.left.concat(add) : x.left, info = tcut(T.join(','), 300), again = ticked && !x.far && !Number(x.t.done) && cov.some(k => x.left.includes(k)) /* recorded again without «کاشت مجدد»: the later date */, d = (x === into || again) && due > x.t.due ? due : x.t.due;
    if (info === x.had.join(',') && d === x.t.due) continue;
    if (!T.length && Number(x.t.done)) continue; /* booked only for this tooth: reception decides about the visit */
    if (!T.length) { ops.push(db.prepare("UPDATE tasks SET done=1, doneAt=?, note='خودکار: دندانی برای آنکاوری در این کار نمانده' WHERE id=?").bind(now, x.t.id), db.prepare("UPDATE appts SET st='cancel' WHERE task=? AND st='set' AND COALESCE(time,'')=''").bind(x.t.id)); continue; }
    ops.push(db.prepare('UPDATE tasks SET due=?, info=?, created=? WHERE id=?').bind(d, info, x.had.length && !x.left.length ? now : x.t.created, x.t.id), db.prepare("UPDATE appts SET note=? WHERE task=? AND st='set' AND note=?").bind(note(info), x.t.id, note(x.t.info || '')));
    if (d !== x.t.due) ops.push(db.prepare("UPDATE appts SET day=? WHERE task=? AND st='set' AND COALESCE(time,'')=''").bind(d, x.t.id)); }
  if (add.length && !into) { const tid = uuid(), info = tcut(add.join(','), 300);
    ops.push(db.prepare("INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,'uncover',?,0,'',?,'',?,?)").bind(tid, o.id, o.name, ph, due, ticked ? '' : 'تعیین انکاوری', now, info));
    if (ticked) ops.push(db.prepare("INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,'',30,?,?,?,'set','',?,'خودکار',?)").bind(uuid(), o.id, o.name, ph, due, FX7B_AK.uncover[0], doc, note(info), now, tid)); }
  return ops;
}
/* after a saved session: Friday shift and no months-long delay of merged dates (A6, B1), no duplicate calls (W4). The uncovering task: uncoverOps, in the batch of the session */
async function fx7bAfterSurg(db, o, req, before) {
  const id = o.id, ses = req.session || {}, ops = [], now = nowIso(), pd = parse(o.data, {}) || {}, ph = tcut((pd.h || {}).phone, 30), doc = tcut((pd.h || {}).doc, 80);
  const newTask = (kind, due, info, note, appt) => { const tid = uuid(); ops.push(db.prepare("INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,'',?,'',?,?)").bind(tid, id, o.name, ph, kind, due, note || '', now, tcut(info, 300)));
    if (appt) ops.push(db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), id, o.name, ph, due, '', 30, appt[0], doc, appt[1] + (kind === 'uncover' && info ? ' — دندان ' + info : ''), 'set', '', now, 'خودکار', tid)); };
  /* a tooth implanted again in the last session starts its months again: its impression leaves the date of its earlier implant. While the surgery is not
     finished the impressions wait together (m53Hold) and keep the one date */
  const imp = ses.imp && typeof ses.imp === 'object' ? ses.imp : {}, redo = new Set(req.finish ? Object.keys(imp).filter(k => (imp[k] || {}).rs === 'redo' || ((imp[k] || {}).rs === 'fail' && Number((imp[k] || {}).rep))) : []);
  const moveVisit = (d, tid) => db.prepare("UPDATE appts SET day=? WHERE task=? AND st='set' AND COALESCE(time,'')=''").bind(d, tid);
  for (const b of before.filter(x => x.kind === 'impr')) {
    const cur = await db.prepare('SELECT id, due, info, done FROM tasks WHERE id=?').bind(b.id).first(); if (!cur || Number(cur.done)) continue;
    if (cur.due === b.due && cur.info === b.info) continue;
    const gap = (Date.parse(cur.due + 'T12:00:00Z') - Date.parse(b.due + 'T12:00:00Z')) / 864e5;
    const age = (Date.parse(tehranDay() + 'T12:00:00Z') - Date.parse((tehranDay(b.created) || tehranDay()) + 'T12:00:00Z')) / 864e5;
    const old = new Set(teethOf(b.info).filter(k => !redo.has(k)));
    if (gap > 30 && age > 30 && (old.size || !teethOf(b.info).length)) { /* B1 (sessions more than a month apart only): keep the earlier implants on their own date, the new ones get their own task */
      const add = teethOf(cur.info).filter(k => !old.has(k));
      ops.push(db.prepare('UPDATE tasks SET due=?, info=? WHERE id=?').bind(b.due, [...old].join(','), b.id), moveVisit(b.due, b.id));
      if (add.length) newTask(b.kind, fx7bFri(cur.due), add.join(','), '', FX7B_AK[b.kind]);
    } else if (fx7bFri(cur.due) !== cur.due) { const d = fx7bFri(cur.due); ops.push(db.prepare('UPDATE tasks SET due=? WHERE id=?').bind(d, b.id), moveVisit(d, b.id)); }
  }
  /* W4: two sessions the same day → one call of each kind per day */
  const calls = (await db.prepare("SELECT id, kind, due FROM tasks WHERE plan=? AND done=0 AND kind IN ('numb','week') ORDER BY created, id").bind(id).all()).results, seen = new Set();
  calls.forEach(t => { const k = t.kind + '|' + t.due; if (seen.has(k)) ops.push(db.prepare("UPDATE tasks SET done=1, doneAt=?, note='تکراری (دو جلسه در یک روز)' WHERE id=?").bind(now, t.id)); seen.add(k); });
  if (ops.length) { ops.push(bump(db)); await db.batch(ops); }
  /* an implant removed, or placed again with a cover screw, is in no impression, open or held (m53Hold); one placed again with a healing abutment in the last
     session only in the latest */
  const gone = new Set(Object.keys(imp).filter(k => { const m = imp[k] || {}; return (m.rs === 'fail' && !Number(m.rep)) || ((m.rs === 'redo' || m.rs === 'fail') && m.ht === 'cover'); })), ends = [], n0 = ops.length;
  if (gone.size) { const hk = 'm53impr:' + id, k = parse(await kvGet(db, hk), null), K = teethOf((k || {}).info), L = K.filter(x => !gone.has(x));
    if (L.length < K.length) ends.push(L.length ? kvSet(db, hk, JSON.stringify(Object.assign({}, k, { info: L.join(',') }))) : db.prepare('DELETE FROM kv WHERE k=?').bind(hk)); }
  /* beside a new cover-screw tooth the session makes no impression: a tooth placed again with a healing abutment leaves its old one for its own, on the new date */
  const early = new Set(Object.keys(imp).some(k => (imp[k] || {}).ht === 'cover' && !gone.has(k)) || [...gone].some(k => (imp[k] || {}).ht === 'cover') ? [...redo].filter(k => !gone.has(k)) : []), moved = [], again = new Set(req.finish ? Object.keys(imp) : []);
  if (gone.size || again.size) for (const t of (await db.prepare("SELECT id, info, done FROM tasks WHERE plan=? AND kind='impr' AND (done=0 OR EXISTS (SELECT 1 FROM appts a WHERE a.task=tasks.id AND a.st='set' AND COALESCE(a.time,'')<>'')) ORDER BY due DESC, created DESC, id").bind(id).all()).results) {
    const T = teethOf(t.info), L = T.filter(k => !gone.has(k) && !early.has(k)); T.forEach(k => { if (early.has(k) && !moved.includes(k)) moved.push(k); }); L.forEach(k => { if (again.has(k)) gone.add(k); }); if (L.length === T.length) continue;
    if (L.length) ends.push(db.prepare('UPDATE tasks SET info=? WHERE id=?').bind(L.join(','), t.id));
    else if (!Number(t.done)) /* booked only for this tooth: reception decides about the visit */ ends.push(db.prepare("UPDATE tasks SET done=1, doneAt=?, note='خودکار: دندانی برای قالب‌گیری در این کار نمانده' WHERE id=?").bind(now, t.id), db.prepare("UPDATE appts SET st='cancel' WHERE task=? AND st='set' AND COALESCE(time,'')=''").bind(t.id)); }
  if (moved.length) { const m = Math.round(Number(ses.unc)) || 0; newTask('impr', fx7bFri(addMonths(m >= 2 && m <= 7 ? m : moved.some(k => imp[k].g === 'ko' || (!imp[k].g && req.brand === 'ko')) ? 4 : 3)), moved.join(','), '', FX7B_AK.impr); ends.push(...ops.slice(n0)); }
  if (ends.length) await db.batch(ends.concat(bump(db)));
}
/* surgSave: the fix7b part (A9 fixture check, A3 stash, follow-ups after the session — fx7bAfterSurg) is inside the single definition (surgery/024) */
/* surgStop: the fix7b A3 part (stash) is inside the single definition (surgery/038) */
/* A8: the prescription must be printed after the last surgery session (not earlier the same day) */
async function fx7bRxErr(db, o) {
  const sg = parse(o.surg, null) || {}; if (sg.dis || !['surgdone', 'surgpart'].includes(o.queue || '') || !sg.lastDay) return ''; /* m45b */
  if (!((parse(o.data, {}) || {}).h || {}).file) return ''; /* rcm1: checked with an open cost difference too (discharge no longer waits for it) */
  const last = (sg.sessions || []).reduce((m, s) => String(s && s.savedAt || '') > m ? String(s.savedAt) : m, '');
  const rx = await db.prepare('SELECT at FROM rxlog WHERE plan=? ORDER BY at DESC LIMIT 1').bind(o.id).first();
  if (rx && last && String(rx.at) < last) return 'نسخه‌ی چاپ‌شده مال قبل از آخرین جلسه‌ی جراحی است؛ نسخه و دستورات بعد از جراحی را دوباره چاپ کنید.';
  return '';
}
/* discharge: this A8 check (fx7bRxErr) is the fix7b part of the single definition (surgery/014) */
/* A5 / W1: the payment gate asks only for a step that can happen, and its note / «collect» task are written only after the step succeeded */
function fx7bRefBad(o) { const q = o.queue || ''; return q === 'lost' || q === 'surgery' || (o.status !== 'confirmed' && o.status !== 'modified') || !o.sign || !['', 'done', 'surgdone', 'surgpart'].includes(q); }
async function fx7bDisBad(db, o) {
  const sg = parse(o.surg, null), q = o.queue || '';
  if (!sg || !(sg.sessions || []).length || !(q === 'surgdone' || q === 'surgpart') || !sg.lastDay || sg.dis) return true; /* m45b */
  if (!((parse(o.data, {}) || {}).h || {}).file) return true; /* rcm1: an open cost difference no longer stops discharge, so the payment question is asked then too */
  const rx = await db.prepare('SELECT at FROM rxlog WHERE plan=? ORDER BY at DESC LIMIT 1').bind(o.id).first();
  if (!rx || tehranDay(Date.parse(rx.at)) < sg.lastDay) return true;
  return !!(await fx7bRxErr(db, o));
}
/* fx3Step: the fix7b part (fx7bRefBad / fx7bDisBad) is inside the single definition (finance/052) */
/* fx4Gate sets req._fx7defer while it runs and fx4AckLog then only collects into req._fx7acks: both parts are inside those single definitions (finance/053) */
/* handle: this fix7b W1 layer is folded into handle (finance/049), layer 1 */
/* W4 (follow-up): «undo» of a closed follow-up does not create a second open one of the same kind — merged into taskDone (appointments/130) */
/* an appointment set back to «تعیین‌شده» reopens its follow-up task; another open task of the same kind is merged, not doubled */
/* apptSet: this fix7b part is inside the single definition (surgery/024) */
/* queue0: this fix7b R10 layer is folded into queue0 (core/000), layer 1 */
/* B2: an uncovering of earlier implants does not close the suture visit of a later session that is not due yet */
/* fx5Tidy: this part (fix7b B2) is inside the single definition (finance/054) */

