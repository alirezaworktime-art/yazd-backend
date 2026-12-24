/* appointments: saving one appointment and listing them */
const APPT_KINDS = ['visit', 'postop', 'surg', 'uncover', 'impr', 'tryin', 'deliv', 'suture', 'check', 'other', 'tooth', 'soft', 'rscr', 'rabt', 'chks', 'chkp', 'rpr', 'rmv', 'pother'];
const SURGERY_APPOINTMENT_KINDS = ['surg', 'uncover', 'tooth', 'soft'];

function cleanAppt(a) {
  a = a || {};
  return { plan: trimToLength(a.plan, 60), name: trimToLength(a.name, 200), phone: trimToLength(a.phone, 30), day: isDay(a.day) ? a.day : '', time: /^\d{2}:\d{2}$/.test(String(a.time || '')) ? a.time : '',
    dur: Math.max(10, Math.min(480, parseInt(a.dur, 10) || 60)), kind: APPT_KINDS.includes(a.kind) ? a.kind : 'other', doc: trimToLength(a.doc, 80), note: trimToLength(a.note, 500), by: trimToLength(a.by, 60), onl: ['1', '0'].includes(String(a.onl)) ? String(a.onl) : '' };
}
/* books or edits an appointment. Before the booking: the patient needs a name; two receptionists on one booking task are told; a surgery booking
   that makes no sense is refused or warned about. After it: the next checkup is planned when this one is done, not when it is booked, and a test /
   delivery visit booked from the calendar closes the «lab work is ready» task. */
async function apptSave(db, req) {
  /* fix7c: before */
  const t0 = nowIso(), tid = req.task ? trimToLength(req.task, 60) : '', tk = tid ? await db.prepare('SELECT kind, plan FROM tasks WHERE id=?').bind(tid).first() : null;
  const r = await (async () => {
  { const a = (req && req.appt && typeof req.appt === 'object') ? req.appt : {};
  const plan = trimToLength(a.plan, 60), o = plan ? await getRow(db, plan) : null;
  if (!trimToLength(a.name, 200)) {
    if (o && !o.name) return { ok: false, error: 'NONAME|' + o.id + '|این بیمار نام ندارد. برای گرفتن نوبت، نام بیمار لازم است؛ نام را بنویسید تا در پرونده ثبت شود.' };
    if (o && o.name) a.name = o.name;
  }
  /* own: the appointment this form is about — the one being edited, or the one an earlier press of the same new form already recorded although its answer was lost (newId) */
  const kind = String(a.kind || ''), aid = trimToLength(req.aid, 60), task = trimToLength(req.task, 60), own = aid || trimToLength(req.newId, 60);
  { const x = own ? await db.prepare('SELECT st, plan, name, day, time FROM appts WHERE id=?').bind(own).first() : null, same = !!x && (!!aid || ((x.plan || '') === plan && (x.name || '') === trimToLength(a.name, 200)));
    req._own = same ? own : ''; if (x && !same) req.newId = '';
    if (same && (x.st === 'cancel' || x.st === 'noshow') && !req.revive) return { ok: false, error: 'REVIVE|نوبت ' + formatJalaliDate(x.day) + (x.time ? ' ساعت ' + x.time : '') + (x.st === 'cancel' ? ' لغو شده است.' : ' «نیامد» خورده است.') + ' با ذخیره‌ی این فرم دوباره برقرار شود؟' }; }
  if (task && !aid) {
    const ex = await db.prepare(`SELECT id, day, time FROM appts WHERE task=? AND st='set'`).bind(task).first();
    /* audit2 #28: an automatic placeholder (no time yet) is not a colleague's booking: the booking below reuses it */
    if (ex && ex.id !== req._own && ex.time && (ex.day !== String(a.day || '') || ex.time !== String(a.time || ''))) return { ok: false, error: 'همکارتان همین حالا برای این بیمار نوبت داده است: ' + formatJalaliDate(ex.day) + ' ساعت ' + ex.time + '. اگر باید جابه‌جا شود، از تقویم همان نوبت را ویرایش کنید.', aid: ex.id };
    if (!ex) { const tk = await db.prepare('SELECT kind, done, plan FROM tasks WHERE id=?').bind(task).first();
      if (tk && Number(tk.done) && tk.kind === 'book') { const fu = await db.prepare(`SELECT id, day, time FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft') ORDER BY day LIMIT 1`).bind(tk.plan, tehranDay()).first();
        if (fu) return { ok: false, error: 'برای این بیمار نوبت جراحی داده شده است: ' + formatJalaliDate(fu.day) + (fu.time ? ' ساعت ' + fu.time : '') + '. اگر باید جابه‌جا شود، از تقویم همان نوبت را ویرایش کنید.', aid: fu.id }; } }
  }
  if (o && SURGERY_BOOKING_KINDS.includes(kind) && !req.force) {
    let why = getSurgeryBookingBlock(o); if (why === 'surgery' && o.queue === 'surgdone') why = '';
    if (why && why !== 'gone') return { ok: false, needForce: 1, error: 'FORCE|' + SURGERY_BOOKING_BLOCK_TEXT[why] + ' با وجود این نوبت جراحی ثبت شود؟' };
  } }
  /* appointments */
  const a = cleanAppt(req.appt);
  if (!a.name) return { ok: false, error: 'بیمار را انتخاب کنید.' };
  if (!a.day) return { ok: false, error: 'تاریخ نوبت را درست وارد کنید.' };
  if (!a.time) return { ok: false, error: 'ساعت نوبت را انتخاب کنید.' };
  let id = trimToLength(req.aid, 60) || req._own; const ops = [];
  if (!id && req.task) { const ex = await db.prepare(`SELECT id FROM appts WHERE task=? AND st='set'`).bind(trimToLength(req.task, 60)).first(); if (ex) id = ex.id; }
  const old8 = id ? await db.prepare('SELECT id, day FROM appts WHERE id=?').bind(id).first() : null;
  if (old8)
    ops.push(db.prepare(`UPDATE appts SET day=?, time=?, dur=?, kind=?, doc=?, note=?, phone=?, onl=?, st=CASE WHEN st IN ('cancel','noshow') THEN 'set' ELSE st END, sms=CASE WHEN day=? AND time=? THEN sms ELSE '' END, ref=CASE WHEN day=? THEN ref ELSE NULL END, refBy=CASE WHEN day=? THEN refBy ELSE NULL END WHERE id=?`).bind(a.day, a.time, a.dur, a.kind, a.doc, a.note, a.phone, a.onl, a.day, a.time, a.day, a.day, id));
  else ops.push(db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,onl,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id || trimToLength(req.newId, 60) || uuid(), a.plan, a.name, a.phone, a.day, a.time, a.dur, a.kind, a.doc, a.note, 'set', '', nowIso(), a.by, a.onl, req.task ? trimToLength(req.task, 60) : null));
  if (req.task) ops.push(db.prepare('UPDATE tasks SET done=1, doneAt=?, note=?, by=? WHERE id=? AND done=0').bind(nowIso(), 'نوبت داده شد: ' + a.day + ' ' + a.time, a.by, trimToLength(req.task, 60)));
  ops.push(bumpQueueVersion(db));
  await db.batch(ops);
  if (old8 && old8.day !== a.day) await clearProsthesisReferral(db, id);
  if (req.task) { const tk = await db.prepare('SELECT * FROM tasks WHERE id=?').bind(trimToLength(req.task, 60)).first();
    if (tk && tk.kind === 'recall' && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='recall' AND done=0`).bind(tk.plan).first()))
      await taskIns(db, { id: tk.plan, name: tk.name, data: '{}' }, 'recall', addMonths(12, isDay(a.day) ? a.day : undefined), 'چکاپ سالانه', tk.phone).run(); } /* audit2 #30: taskIns takes the plan's current mobile */
  if (a.plan) { if (['surg', 'tooth', 'soft'].includes(a.kind)) await db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE plan=? AND done=0 AND kind='book'`).bind(nowIso(), 'نوبت داده شد: ' + a.day + ' ' + a.time, a.plan).run();
    else await db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE plan=? AND done=0 AND kind='reno' AND info=?`).bind(nowIso(), 'نوبت داده شد: ' + a.day + ' ' + a.time, a.plan, a.kind).run();
    /* the task a missed appointment of this kind opened again closes with the new one, wherever it was given */
    await db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE plan=? AND done=0 AND note=? AND EXISTS (SELECT 1 FROM appts m WHERE m.task=tasks.id AND m.kind=? AND (m.st='noshow' OR m.id=?))`).bind(nowIso(), 'نوبت داده شد: ' + a.day + ' ' + a.time, a.plan, MISSED_VISIT_NOTE, a.kind, id || '').run(); }
  const day = await db.prepare(`SELECT COUNT(*) AS n FROM appts WHERE day=? AND kind='surg' AND st<>'cancel'`).bind(a.day).first();
  return { ok: true, surgCount: day ? day.n : 0 };
  })();
  /* fix7c: after */
  if (!r || r.ok === false) return r;
  const a = req.appt || {}, plan = trimToLength(a.plan, 60), ops = [];
  if (tk && tk.kind === 'recall') ops.push(db.prepare(`DELETE FROM tasks WHERE plan=? AND kind='recall' AND done=0 AND created>=? AND id<>?`).bind(tk.plan, t0, tid));
  if (plan && ['tryin', 'rscr', 'rabt', 'deliv'].includes(a.kind) && isDay(a.day) && a.day >= tehranDay()) ops.push(closeTasks(db, plan, ['labready'], 'نوبت داده شد: ' + a.day + ' ' + (a.time || '')));
  if (ops.length) { ops.push(bumpQueueVersion(db)); await db.batch(ops); }
  return r;
}
/* pok = 1: the appointment's patient has a confirmed plan on the site (a paper file alone is not one); read with the row, never stored */
const APPT_COLS = `*, (SELECT 1 FROM plans p WHERE p.id=appts.plan AND p.status IN ('confirmed','modified') AND json_valid(p.data) AND (json_extract(p.data,'$.arc') IS NULL OR json_extract(p.data,'$.fx4c') IS NOT NULL)) pok`;
async function apptList(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-7), to = isDay(req.to) ? req.to : addDays(60);
  const { results } = await db.prepare(`SELECT ${APPT_COLS} FROM appts WHERE day>=? AND day<=? ORDER BY day, time`).bind(from, to).all();
  return { ok: true, items: results };
}
