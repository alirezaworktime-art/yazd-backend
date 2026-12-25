/* an appointment becomes set, done, cancelled or missed, with everything that follows from it */
/* owner, 2026-12-24: the patient did not come — the task of giving the appointment is open again for reception, today, once: not while another appointment for
   the same work is set, nor beside another open booking of the surgery. It closes with the next appointment (apptSave) or when «نیامد» is taken back. */
const MISSED_VISIT_NOTE = 'بیمار نیامد';
const hasOtherVisit = (db, a, aid) => db.prepare(`SELECT id, task FROM appts WHERE plan=? AND st='set' AND day>=? AND id<>? AND ((? IN ('surg','tooth','soft') AND kind IN ('surg','tooth','soft')) OR (kind=? AND COALESCE(task,'') IN ('',?)))`).bind(a.plan || '', tehranDay(), aid, a.kind, a.kind, a.task || '') /* the uncovering of other teeth (its own task) is another work */.first();
/* true: the task of this appointment has its new state */
async function changeMissedBookingTask(db, a, aid, st) {
  if (st !== 'noshow' && st !== 'set') return false;
  const t = await db.prepare('SELECT id, kind, done, due, note FROM tasks WHERE id=?').bind(a.task).first(); if (!t || !a.plan || !BOOKING_TASK_KINDS.includes(t.kind)) return false;
  if (st === 'set') { if (Number(t.done) || t.note !== MISSED_VISIT_NOTE) return false;
    await db.prepare("UPDATE tasks SET done=1, doneAt=?, note='نیامد برگردانده شد' WHERE id=?").bind(nowIso(), t.id).run(); return true; }
  const next = await hasOtherVisit(db, a, aid);
  if (next && t.kind !== 'book' && !next.task) await db.batch([db.prepare('UPDATE appts SET task=? WHERE id=?').bind(t.id, next.id), db.prepare("UPDATE tasks SET done=1, doneAt=CASE WHEN COALESCE(doneAt,'')='' THEN ? ELSE doneAt END WHERE id=?").bind(nowIso(), t.id)]); /* given before the miss was marked: that visit is the task's appointment now */
  const twin = next || (t.kind === 'book' && await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0 AND id<>?").bind(a.plan, t.id).first());
  if (twin) return true;
  await db.prepare("UPDATE tasks SET done=0, doneAt='', due=CASE WHEN due>? THEN ? ELSE due END, note=CASE WHEN done=1 THEN ? ELSE note END WHERE id=?").bind(tehranDay(), tehranDay(), MISSED_VISIT_NOTE, t.id).run(); return true;
}
/* a new appointment closes the task that a missed one of its kind opened again, wherever it was given: its own task, or — given without one, from the calendar — the first such task,
   whose appointment it becomes: cancelled or missed too, that task is open again. The task of other teeth stays for its own visit. aid: the appointment just saved */
async function closeMissedVisitTask(db, a, aid) {
  const own = await db.prepare("SELECT COALESCE(p.task,'') id, t.kind FROM appts p LEFT JOIN tasks t ON t.id=p.task WHERE p.id=?").bind(aid).first() || { id: '' };
  const T = (await db.prepare(`SELECT id, kind, note FROM tasks WHERE plan=? AND done=0 AND EXISTS (SELECT 1 FROM appts m WHERE m.task=tasks.id AND m.kind=? AND (m.st='noshow' OR m.id=?)) ORDER BY due, created`).bind(a.plan, a.kind, aid).all()).results;
  const t = own.id ? T.find(x => x.note === MISSED_VISIT_NOTE && (x.id === own.id || x.kind !== own.kind)) : T.find(x => x.note === MISSED_VISIT_NOTE) || T.find(x => String(x.note || '').startsWith('نوبت داده شد')) /* its next appointment was cancelled */;
  if (!t) return;
  await db.batch([db.prepare('UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=?').bind(nowIso(), 'نوبت داده شد: ' + a.day + ' ' + a.time, t.id), ...(own.id ? [] : [db.prepare('UPDATE appts SET task=? WHERE id=?').bind(t.id, aid)])]);
}
/* the change itself and what follows at once: a missed, cancelled or re-set appointment never creates or reopens a booking task for a patient who does
   not need one; a surgery appointment marked «نیامد» / «لغو» while its patient still waits in the surgery cartable takes the patient back to booking. */
async function changeAppointmentStatus(db, req) {
  /* fix7a: before */
  const id = String((req && req.aid) || '');
  const a = !req || req.sms || !id ? null : await db.prepare('SELECT plan, kind FROM appts WHERE id=?').bind(id).first();
  const before = a && a.plan ? new Set((await db.prepare(`SELECT id FROM tasks WHERE plan=? AND done=0 AND kind IN ('book','reno')`).bind(a.plan).all()).results.map(x => x.id)) : null;
  const out = await (async () => {
  /* appointments */
  const id = String(req.aid || '');
  if (req.sms) { const r = await db.prepare('UPDATE appts SET sms=? WHERE id=?').bind(nowIso(), id).run(); if (!r.meta.changes) return { ok: false, error: 'این نوبت پیدا نشد.' }; await bumpQueueVersion(db).run(); return { ok: true }; }
  const st = ['set', 'done', 'cancel', 'noshow'].includes(req.st) ? req.st : '';
  if (!st) return { ok: false, error: 'وضعیت نامعتبر است.' };
  if (st === 'done') { const a0 = await db.prepare('SELECT plan, kind FROM appts WHERE id=?').bind(id).first(); if (a0 && a0.plan && ['surg', 'tooth', 'soft'].includes(a0.kind)) { const pq = await db.prepare('SELECT queue FROM plans WHERE id=?').bind(a0.plan).first(); if (pq && !['surgery', 'surgpart', 'surgdone'].includes(pq.queue || '')) return { ok: false, error: 'برای نوبت جراحی از «ارجاع به جراح» استفاده کنید' }; } }
  const doc = trimToLength(req.doc, 80);
  const r = await (doc ? db.prepare('UPDATE appts SET st=?, doc=? WHERE id=?').bind(st, doc, id) : db.prepare('UPDATE appts SET st=? WHERE id=?').bind(st, id)).run();
  if (!r.meta.changes) return { ok: false, error: 'این نوبت پیدا نشد.' };
  const a = await db.prepare('SELECT plan, name, phone, kind, task, doc FROM appts WHERE id=?').bind(id).first();
  if (a && a.task && !(await changeMissedBookingTask(db, a, id, st))) await db.prepare('UPDATE tasks SET done=?, doneAt=? WHERE id=?').bind(st === 'done' ? 1 : 0, st === 'done' ? nowIso() : '', a.task).run();
  if (a && a.plan && st === 'set' && !a.task) await db.prepare(`UPDATE tasks SET done=1, doneAt=?, note='نیامد برگردانده شد' WHERE plan=? AND done=0 AND created>=? AND ((kind='reno' AND info=?) OR (kind='book' AND info IN ('noshow','cancel')))`).bind(nowIso(), a.plan, new Date(Date.now() - 864e5).toISOString(), a.kind).run();
  const BK = ['surg', 'tooth', 'soft'];
  /* another surgery appointment is already set: the patient needs no booking task (cancel and noshow alike) */
  const other = () => db.prepare(`SELECT id FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft') AND id<>?`).bind(a.plan, tehranDay(), id).first();
  if (a && a.plan && st === 'cancel' && !a.task && BK.includes(a.kind) && !(await other())) {
    const pq = await db.prepare('SELECT queue FROM plans WHERE id=?').bind(a.plan).first();
    if (pq && !['lost', 'undecided'].includes(pq.queue || '') && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(a.plan).first())) await taskIns(db, { id: a.plan, name: a.name, data: '{}' }, 'book', tehranDay(), pq.queue === 'surgpart' ? 'cont' : 'cancel', a.phone).run();
  }
  if (a && a.plan && st === 'noshow' && !a.task && !(BK.includes(a.kind) && await other())) {
    const po = { id: a.plan, name: a.name, data: '{}' };
    if (BK.includes(a.kind)) { if (!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(a.plan).first())) await taskIns(db, po, 'book', tehranDay(), 'noshow', a.phone).run(); }
    else if (!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND done=0 AND ((kind='reno' AND info=?) OR (kind=? AND due<=? AND kind IN ('suture','uncover','impr')))`).bind(a.plan, a.kind, a.kind, tehranDay()).first())) await taskIns(db, po, 'reno', tehranDay(), a.kind, a.phone).run();
  }
  if (a && a.plan && st !== 'done' && (PROSTHESIS_VISIT_KINDS.includes(a.kind) || a.kind === 'uncover')) await closeStoppedProsthesisTasks(db, a);
  if (a && a.plan && st === 'done') await handleCompletedAppointment(db, Object.assign(a, { unc: req.unc, uncNone: req.uncNone ? 1 : 0, uncOpt: closedTeethOptions(req) }), id, doc);
  await bumpQueueVersion(db).run();
  return { ok: true };
  })();
  /* fix7a: after */
  if (out && out.ok !== false && a && a.plan) {
    try { const o = await getRow(db, a.plan); let why = getSurgeryBookingBlock(o); if (why === 'ponly') why = ''; /* prosthesis-only: reno for its prosthesis visits stays */
      if (why === 'surgery' && o.queue === 'surgdone') why = ''; /* audit2 #24: as in apptSave — a re-implant / extra surgery of an operated patient keeps its booking task */
      if (why) { const kinds = why === 'lost' ? ['book', 'reno'] : ['book'];
        const nw = (await db.prepare(`SELECT id, kind FROM tasks WHERE plan=? AND done=0 AND kind IN (${kinds.map(() => '?').join(',')})`).bind(a.plan, ...kinds).all()).results.filter(x => !before.has(x.id) || ['lost', 'undecided'].includes(why) && x.kind === 'book');
        if (nw.length) await db.batch([...nw.map(x => db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=? AND done=0`).bind(nowIso(), 'نوبت‌دهی لازم نیست: ' + (SURGERY_BOOKING_BLOCK_TEXT[why] || ''), x.id)), bumpQueueVersion(db)]); }
    } catch (e) { console.error('fx7a apptSet', e && e.message); }
  }
  /* m38: after */
  try { if (out && out.ok !== false && req && !req.sms && (req.st === 'noshow' || req.st === 'cancel')) {
    const aid = String(req.aid || ''), a = aid ? await db.prepare('SELECT plan, kind FROM appts WHERE id=?').bind(aid).first() : null;
    if (a && a.plan && ['surg', 'tooth', 'soft'].includes(a.kind)) { const o = await getRow(db, a.plan);
      if (o && o.queue === 'surgery') { const back = (parseJsonOr(o.surg, null) || {}).fx7back;
        if (back && Array.isArray(back.ap) && back.ap.map(String).includes(aid)) {
          const r = await cancelSurgeryToday(db, { id: o.id, reason: req.st === 'noshow' ? 'بیمار نیامد (نوبت جراحی «نیامد» ثبت شد)' : 'نوبت جراحی لغو شد', by: req.by, _user: req._user }, 'staff');
          if (r && r.ok) out.m38back = r.back; else console.error('m38 apptSet back', r && r.error); } } } } }
  catch (e) { console.error('m38 apptSet', e && e.message); }
  return out;
}

/* changes the state of an appointment: may refuse first, then the change itself (changeAppointmentStatusWithUndo, with its undo snapshot), then the follow-ups.
   An error in a follow-up part is only logged. */
async function apptSet(db, req) {
  /* fix7e: a cancelled / missed surgery appointment of a patient who left (lost / undecided) is not set back by hand */
  if (req && req.st === 'set' && !req.sms) { const a = await db.prepare('SELECT plan, kind, st FROM appts WHERE id=?').bind(String(req.aid || '')).first();
    if (a && a.plan && a.st !== 'set' && NO_REVIVAL_SURGERY_KINDS.includes(a.kind)) { const o = await getRow(db, a.plan); if (o && ['lost', 'undecided'].includes(o.queue || '')) return { ok: false, error: o.queue === 'lost' ? 'بیمار انصراف داده است؛ اول انصراف را برگردانید یا او را دوباره به پزشک بفرستید.' : 'بیمار هنوز تصمیم نگرفته است؛ اول نتیجه‌ی مشاوره را ثبت کنید.' }; } }
  { const e = await closedTeethGuard(db, req); if (e) return e; }
  /* a done «remove the implant» visit sets the re-implant date; a done uncovering records which abutments were uncovered */
  /* a done uncovering set back to «تعیین‌شده» is an undo: the recorded change is put back as a whole (the uncovered teeth, their share, the next step) */
  if (req && req.st === 'set' && req.aid && !req.sms) { const a = await db.prepare("SELECT plan FROM appts WHERE id=? AND kind='uncover' AND st='done'").bind(String(req.aid)).first();
    const e = a && a.plan ? await getNewestPatientEvent(db, a.plan) : null, u = e ? parseJsonOr(((await db.prepare("SELECT undo FROM events WHERE id=? AND kind='apptSet'").bind(e.id).first()) || {}).undo, null) : null;
    if (u && u.appts && u.appts[String(req.aid)] === 'set') { const x = await undoPatientEvent(db, { eid: e.id, by: req.by }); if (x && x.ok) return Object.assign(x, { noUndo: 1 }); } }
  /* … and when something else was recorded since: only what the visit itself recorded goes back (readUncoverVisitReturn), or it is refused with the reason */
  const back = req && req.aid && !req.sms && ['set', 'cancel', 'noshow'].includes(req.st) ? await readUncoverVisitReturn(db, String(req.aid)) : null; if (back && back.error) return { ok: false, error: back.error };
  const backWarn = back ? await applyUncoverVisitReturn(db, back, trimToLength(req.by, 60)) : '';
  const r = await changeAppointmentStatusWithUndo(db, req, async () => { if (req.st === 'done' && req.aid) try { const a = await db.prepare('SELECT plan, kind, doc, task FROM appts WHERE id=?').bind(String(req.aid)).first(); if (a && a.kind === 'rmv' && a.plan) { const o2 = await getRow(db, a.plan), pr2 = o2 ? parseJsonOr(o2.pros, null) : null; if (pr2 && pr2.stage !== 'fail' && findFailureAwaitingRemoval(pr2, [])) await bookReimplantAfterRemoval(db, o2, pr2, { teeth: await loadRemovalVisitTeeth(db, a.task), by: a.doc || req.doc, note: 'نوبت برداشتن ایمپلنت انجام شد' }); else await postponeReimplantTask(db, a.plan); } if (a && a.kind === 'uncover' && a.plan && Array.isArray(req.unc)) await recordUncoveredTeeth(db, a.plan, req.unc, a.doc || req.doc, closedTeethOptions(req));
    if (a && a.kind === 'uncover' && a.plan && ((Array.isArray(req.unc) && req.unc.length) || req.uncNone)) await uncoverRest(db, a.task, req.uncNone ? [] : req.unc.map(String), closedTeethOptions(req).failing);
    if (a && a.plan && ['suture', 'uncover', 'impr'].includes(a.kind)) await closeFinishedTasks(db, a.plan); /* inside the undo's snapshot */ } catch (e) { console.error('p5 appt', e && e.message); } });
  if (back && r) { if (req.st === 'set') { delete r._undo; r.noUndo = 1; } /* the visit is marked done again instead */ if (backWarn) r.warn = backWarn; }
  /* fix7b: an appointment set back to «set» reopens its follow-up task; another open task of the same kind is merged, not doubled */
  try { if (r && r.ok !== false && req && req.st === 'set' && req.aid) { const a = await db.prepare('SELECT plan, task FROM appts WHERE id=?').bind(String(req.aid)).first();
    const t = a && a.task ? await db.prepare('SELECT id, plan, kind, done, info FROM tasks WHERE id=?').bind(a.task).first() : null;
    if (t && !Number(t.done) && ['suture', 'uncover', 'impr'].includes(t.kind)) {
      const others = (await db.prepare('SELECT id, info FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>?').bind(t.plan, t.kind, t.id).all()).results, now = nowIso(), ops = [];
      for (const x of others) { const booked = await db.prepare("SELECT id FROM appts WHERE task=? AND st='set' AND COALESCE(time,'')<>''").bind(x.id).first();
        if (!isSameFollowUp(...(booked ? [t, x] : [Object.assign({ kind: t.kind }, x), t]))) continue; /* other teeth: both stay */
        if (booked) { ops.push(db.prepare("UPDATE tasks SET done=1, doneAt=?, note='نوبت دیگری برای همین کار تعیین شده' WHERE id=?").bind(now, t.id)); break; }
        ops.push(db.prepare("UPDATE tasks SET done=1, doneAt=?, note='ادغام با نوبت برگردانده‌شده' WHERE id=?").bind(now, x.id), db.prepare("UPDATE appts SET st='cancel' WHERE task=? AND st='set'").bind(x.id)); }
      if (ops.length) { ops.push(bumpQueueVersion(db)); await db.batch(ops); } } } } catch (e) { console.error('fix7b apptSet', e && e.message); }
  /* fix7c A7: the next yearly checkup is planned when this one is done */
  try {
    if (r && r.ok !== false && req.st === 'done' && req.aid) {
      const a = await db.prepare('SELECT plan, name, phone, day, task FROM appts WHERE id=?').bind(String(req.aid)).first();
      const t = a && a.task ? await db.prepare('SELECT kind FROM tasks WHERE id=?').bind(a.task).first() : null;
      if (t && t.kind === 'recall' && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='recall' AND done=0`).bind(a.plan).first()))
        await db.batch([db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',\'\',\'\',?,?)').bind(uuid(), a.plan, a.name || '', a.phone || '', 'recall', addMonths(12, isDay(a.day) ? a.day : undefined), nowIso(), 'چکاپ سالانه'), bumpQueueVersion(db)]);
    }
  } catch (e) { console.error('fix7c recall', e && e.message); }
  /* fix7e: an appointment that reopens its own task (noshow / back to set) never leaves two open tasks of the same kind */
  if (r && r.ok !== false && req && req.aid && !req.sms) { try { const a = await db.prepare('SELECT task FROM appts WHERE id=?').bind(String(req.aid)).first(); const t = a && a.task ? await db.prepare('SELECT id, plan, kind, done, info FROM tasks WHERE id=?').bind(a.task).first() : null;
    if (t && t.plan && !Number(t.done) && (await db.prepare('SELECT id, info FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>?').bind(t.plan, t.kind, t.id).all()).results.some(x => isSameFollowUp(t, x))) await db.batch([db.prepare("UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=?").bind(nowIso(), 'همین کار باز است', t.id), bumpQueueVersion(db)]); } catch (e) { console.error('fix7e appt task', e && e.message); } }
  /* pl11: «surgery only» patients get no prosthesis record / tasks */
  try { if (r && r.ok !== false && req.aid) { const a = await db.prepare('SELECT plan FROM appts WHERE id=?').bind(String(req.aid)).first(); if (a && a.plan) await clearImplantOnlyProsthesis(db, a.plan); } } catch (e) { console.error('pl11 appt', e && e.message); }
  return r;
}

/* also: what follows the change (e.g. the uncovered teeth) — inside the snapshot, so an undo puts it back too */
async function changeAppointmentStatusWithUndo(db, req, also) {
  if (req.sms) return changeAppointmentStatus(db, req);
  const a0 = await db.prepare('SELECT plan FROM appts WHERE id=?').bind(String(req.aid || '')).first();
  const before = a0 && a0.plan ? await snapshotPatientState(db, a0.plan) : null;
  const out = await changeAppointmentStatus(db, req);
  if (also && out && out.ok !== false) await also();
  if (out && out.ok && before) { const after = await snapshotPatientState(db, a0.plan); out._undo = Object.assign(diffPatientSnapshots(before, after), { plan: a0.plan }); }
  return out;
}

/* surgery appointments of a patient who left (lost / undecided) are not set back by hand (apptSet) */
const NO_REVIVAL_SURGERY_KINDS = ['surg', 'tooth', 'soft'];
