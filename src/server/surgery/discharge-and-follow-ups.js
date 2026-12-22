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
/* after a saved session: Friday shift and no months-long delay of merged dates (A6, B1), no duplicate calls (W4), «تعیین انکاوری» (R9) */
async function fx7bAfterSurg(db, o, req, before) {
  const id = o.id, ses = req.session || {}, ops = [], now = nowIso(), pd = parse(o.data, {}) || {}, ph = tcut((pd.h || {}).phone, 30), doc = tcut((pd.h || {}).doc, 80);
  const newTask = (kind, due, info, note, appt) => { const tid = uuid(); ops.push(db.prepare("INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,'',?,'',?,?)").bind(tid, id, o.name, ph, kind, due, note || '', now, tcut(info, 300)));
    if (appt) ops.push(db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), id, o.name, ph, due, '', 30, appt[0], doc, appt[1] + (kind === 'uncover' && info ? ' — دندان ' + info : ''), 'set', '', now, 'خودکار', tid)); };
  const imp = ses.imp && typeof ses.imp === 'object' ? ses.imp : {}, teethOf = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
  const kept = Object.keys(imp).filter(k => { const m = imp[k] || {}; return !(m.rs === 'fail' && !Number(m.rep)); }); /* as surgSave0 (impK): an implant removed in the same session waits for nothing */
  const cov = kept.filter(k => (imp[k] || {}).ht === 'cover'), heal = kept.filter(k => !cov.includes(k));
  /* a tooth implanted again in this session starts its months again: it leaves the date of its earlier implant */
  const redo = { uncover: new Set(cov.filter(k => (imp[k] || {}).rs === 'redo')), impr: new Set(heal.filter(k => (imp[k] || {}).rs === 'redo')) };
  /* only the automatic visit (no time yet) follows its task; a visit booked for an hour stays where reception put it */
  const moveVisit = (d, tid) => db.prepare("UPDATE appts SET day=? WHERE task=? AND st='set' AND COALESCE(time,'')=''").bind(d, tid);
  for (const b of before) {
    const cur = await db.prepare('SELECT id, due, info, done FROM tasks WHERE id=?').bind(b.id).first(); if (!cur || Number(cur.done)) continue;
    if (cur.due === b.due && cur.info === b.info) continue;
    const gap = (Date.parse(cur.due + 'T12:00:00Z') - Date.parse(b.due + 'T12:00:00Z')) / 864e5;
    const age = (Date.parse(tehranDay() + 'T12:00:00Z') - Date.parse((tehranDay(b.created) || tehranDay()) + 'T12:00:00Z')) / 864e5;
    const old = new Set(teethOf(b.info).filter(k => !redo[b.kind].has(k)));
    if (gap > 30 && age > 30 && (old.size || !teethOf(b.info).length)) { /* B1 (sessions more than a month apart only): keep the earlier implants on their own date, the new ones get their own task */
      const add = teethOf(cur.info).filter(k => !old.has(k));
      ops.push(db.prepare('UPDATE tasks SET due=?, info=? WHERE id=?').bind(b.due, [...old].join(','), b.id), moveVisit(b.due, b.id));
      if (add.length) newTask(b.kind, fx7bFri(cur.due), add.join(','), '', FX7B_AK[b.kind]);
    } else if (fx7bFri(cur.due) !== cur.due) { const d = fx7bFri(cur.due); ops.push(db.prepare('UPDATE tasks SET due=? WHERE id=?').bind(d, b.id), moveVisit(d, b.id)); }
  }
  /* W4: two sessions the same day → one call of each kind per day */
  const calls = (await db.prepare("SELECT id, kind, due FROM tasks WHERE plan=? AND done=0 AND kind IN ('numb','week') ORDER BY created, id").bind(id).all()).results, seen = new Set();
  calls.forEach(t => { const k = t.kind + '|' + t.due; if (seen.has(k)) ops.push(db.prepare("UPDATE tasks SET done=1, doneAt=?, note='تکراری (دو جلسه در یک روز)' WHERE id=?").bind(now, t.id)); seen.add(k); });
  /* R9: cover screws without the uncovering tick → reception decides the uncovering 3 months later */
  if (cov.length && ses.unc !== undefined && ses.unc !== null && ses.unc !== '' && Number(ses.unc) === 0) {
    /* a second session (2026-12-22): its cover bases join the open uncovering task (none was left out of it before); sessions more than a month apart (B1),
       or a task that names no teeth, get their own. A task whose every tooth is implanted again is the new task itself */
    const open = (await db.prepare("SELECT id, due, info, created FROM tasks WHERE plan=? AND kind='uncover' AND done=0 ORDER BY created, id").bind(id).all()).results;
    const due = fx7bFri(addMonths(3)), days = (a, b) => (Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5;
    const far = x => days(due, x.due) > 30 && days(tehranDay(), tehranDay(x.created) || tehranDay()) > 30, left = x => teethOf(x.info).filter(k => !redo.uncover.has(k));
    const t = open.filter(x => teethOf(x.info).length && (!far(x) || !left(x).length)).pop(), stays = x => x !== t && far(x) && left(x).length ? left(x) : teethOf(x.info);
    const have = new Set(open.flatMap(stays)), add = cov.filter(k => !have.has(k));
    for (const x of open) if (stays(x).length < teethOf(x.info).length) ops.push(db.prepare('UPDATE tasks SET info=? WHERE id=?').bind(stays(x).join(','), x.id));
    if (t && (add.length || teethOf(t.info).some(k => redo.uncover.has(k)))) { const d = t.due > due ? t.due : due;
      ops.push(db.prepare('UPDATE tasks SET due=?, info=? WHERE id=?').bind(d, tcut(teethOf(t.info).concat(add).join(','), 300), t.id)); if (d !== t.due) ops.push(moveVisit(d, t.id)); }
    else if (add.length) newTask('uncover', due, add.join(','), 'تعیین انکاوری', null); }
  if (ops.length) { ops.push(bump(db)); await db.batch(ops); }
  /* a tooth implanted again with a healing abutment has nothing to uncover any more */
  if (redo.impr.size) { const ends = [];
    for (const x of (await db.prepare("SELECT id, info FROM tasks WHERE plan=? AND kind='uncover' AND done=0").bind(id).all()).results) { const T = teethOf(x.info), L = T.filter(k => !redo.impr.has(k)); if (L.length === T.length) continue;
      if (L.length) ends.push(db.prepare('UPDATE tasks SET info=? WHERE id=?').bind(L.join(','), x.id));
      else ends.push(db.prepare("UPDATE tasks SET done=1, doneAt=?, note='کاشت مجدد با هیلینگ؛ آنکاوری لازم ندارد' WHERE id=?").bind(now, x.id), db.prepare("UPDATE appts SET st='cancel' WHERE task=? AND st='set' AND COALESCE(time,'')=''").bind(x.id)); }
    if (ends.length) await db.batch(ends.concat(bump(db))); }
  /* the automatic uncovering visit names the teeth of its task: a session that added teeth to the task updates it (a note a person changed stays) */
  const nt = i => FX7B_AK.uncover[1] + (i ? ' — دندان ' + i : '');
  for (const b of before.filter(x => x.kind === 'uncover')) await db.prepare("UPDATE appts SET note=? || (SELECT ' — دندان ' || info FROM tasks WHERE id=?) WHERE task=? AND st='set' AND note=? AND EXISTS (SELECT 1 FROM tasks WHERE id=? AND COALESCE(info,'')<>'' AND info<>?)")
    .bind(FX7B_AK.uncover[1], b.id, b.id, nt(b.info || ''), b.id, b.info || '').run();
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

