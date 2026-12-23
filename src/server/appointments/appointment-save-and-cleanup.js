/* ---- appointments ---- */
function cleanAppt(a) {
  a = a || {};
  return { plan: tcut(a.plan, 60), name: tcut(a.name, 200), phone: tcut(a.phone, 30), day: isDay(a.day) ? a.day : '', time: /^\d{2}:\d{2}$/.test(String(a.time || '')) ? a.time : '',
    dur: Math.max(10, Math.min(480, parseInt(a.dur, 10) || 60)), kind: APPT_KINDS.includes(a.kind) ? a.kind : 'other', doc: tcut(a.doc, 80), note: tcut(a.note, 500), by: tcut(a.by, 60), onl: ['1', '0'].includes(String(a.onl)) ? String(a.onl) : '' };
}
/* apptSave — layers in run order: fix7c (prosthesis/066: A7 the next checkup is planned when this one is done, not when it is booked; A8 a test / delivery visit
   booked from the calendar closes «ready») → fix7a (plans/064: nameless (name required, way to add it), A3 two receptionists on one booking task, R5 warning
   before a surgery booking that makes no sense) → appointments (the booking itself). fix7c's «after» part runs after every return of the two inner parts. */
async function apptSave(db, req) {
  /* fix7c: before */
  const t0 = nowIso(), tid = req.task ? tcut(req.task, 60) : '', tk = tid ? await db.prepare('SELECT kind, plan FROM tasks WHERE id=?').bind(tid).first() : null;
  const r = await (async () => {
  /* fix7a */
  { const a = (req && req.appt && typeof req.appt === 'object') ? req.appt : {};
  const plan = tcut(a.plan, 60), o = plan ? await getRow(db, plan) : null;
  if (!tcut(a.name, 200)) {
    if (o && !o.name) return { ok: false, error: 'NONAME|' + o.id + '|این بیمار نام ندارد. برای گرفتن نوبت، نام بیمار لازم است؛ نام را بنویسید تا در پرونده ثبت شود.' };
    if (o && o.name) a.name = o.name;
  }
  /* own: the appointment this form is about — the one being edited, or the one an earlier press of the same new form already recorded although its answer was lost (newId) */
  const kind = String(a.kind || ''), aid = tcut(req.aid, 60), task = tcut(req.task, 60), own = aid || tcut(req.newId, 60);
  { const x = own ? await db.prepare('SELECT st, plan, name, day, time FROM appts WHERE id=?').bind(own).first() : null, same = !!x && (!!aid || ((x.plan || '') === plan && (x.name || '') === tcut(a.name, 200)));
    req._own = same ? own : ''; if (x && !same) req.newId = '';
    if (same && (x.st === 'cancel' || x.st === 'noshow') && !req.revive) return { ok: false, error: 'REVIVE|نوبت ' + pr2J(x.day) + (x.time ? ' ساعت ' + x.time : '') + (x.st === 'cancel' ? ' لغو شده است.' : ' «نیامد» خورده است.') + ' با ذخیره‌ی این فرم دوباره برقرار شود؟' }; }
  if (task && !aid) {
    const ex = await db.prepare(`SELECT id, day, time FROM appts WHERE task=? AND st='set'`).bind(task).first();
    /* audit2 #28: an automatic placeholder (no time yet) is not a colleague's booking: the booking below reuses it */
    if (ex && ex.id !== req._own && ex.time && (ex.day !== String(a.day || '') || ex.time !== String(a.time || ''))) return { ok: false, error: 'همکارتان همین حالا برای این بیمار نوبت داده است: ' + pr2J(ex.day) + ' ساعت ' + ex.time + '. اگر باید جابه‌جا شود، از تقویم همان نوبت را ویرایش کنید.', aid: ex.id };
    if (!ex) { const tk = await db.prepare('SELECT kind, done, plan FROM tasks WHERE id=?').bind(task).first();
      if (tk && Number(tk.done) && tk.kind === 'book') { const fu = await db.prepare(`SELECT id, day, time FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft') ORDER BY day LIMIT 1`).bind(tk.plan, tehranDay()).first();
        if (fu) return { ok: false, error: 'برای این بیمار نوبت جراحی داده شده است: ' + pr2J(fu.day) + (fu.time ? ' ساعت ' + fu.time : '') + '. اگر باید جابه‌جا شود، از تقویم همان نوبت را ویرایش کنید.', aid: fu.id }; } }
  }
  if (o && FX7A_BK.includes(kind) && !req.force) {
    let why = fx7aNoBook(o); if (why === 'surgery' && o.queue === 'surgdone') why = '';
    if (why && why !== 'gone') return { ok: false, needForce: 1, error: 'FORCE|' + FX7A_WHY[why] + ' با وجود این نوبت جراحی ثبت شود؟' };
  } }
  /* appointments */
  const a = cleanAppt(req.appt);
  if (!a.name) return { ok: false, error: 'بیمار را انتخاب کنید.' };
  if (!a.day) return { ok: false, error: 'تاریخ نوبت را درست وارد کنید.' };
  if (!a.time) return { ok: false, error: 'ساعت نوبت را انتخاب کنید.' };
  let id = tcut(req.aid, 60) || req._own; const ops = [];
  if (!id && req.task) { const ex = await db.prepare(`SELECT id FROM appts WHERE task=? AND st='set'`).bind(tcut(req.task, 60)).first(); if (ex) id = ex.id; }
  const old8 = id ? await db.prepare('SELECT id, day FROM appts WHERE id=?').bind(id).first() : null; /* sec8 P2 */
  if (old8)
    ops.push(db.prepare(`UPDATE appts SET day=?, time=?, dur=?, kind=?, doc=?, note=?, phone=?, onl=?, st=CASE WHEN st IN ('cancel','noshow') THEN 'set' ELSE st END, sms=CASE WHEN day=? AND time=? THEN sms ELSE '' END, ref=CASE WHEN day=? THEN ref ELSE NULL END, refBy=CASE WHEN day=? THEN refBy ELSE NULL END WHERE id=?`).bind(a.day, a.time, a.dur, a.kind, a.doc, a.note, a.phone, a.onl, a.day, a.time, a.day, a.day, id));
  else ops.push(db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,onl,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id || tcut(req.newId, 60) || uuid(), a.plan, a.name, a.phone, a.day, a.time, a.dur, a.kind, a.doc, a.note, 'set', '', nowIso(), a.by, a.onl, req.task ? tcut(req.task, 60) : null));
  if (req.task) ops.push(db.prepare('UPDATE tasks SET done=1, doneAt=?, note=?, by=? WHERE id=? AND done=0').bind(nowIso(), 'نوبت داده شد: ' + a.day + ' ' + a.time, a.by, tcut(req.task, 60)));
  ops.push(bump(db));
  await db.batch(ops);
  if (old8 && old8.day !== a.day) await l3ClearAppt(db, id); /* sec8 P2 */
  if (req.task) { const tk = await db.prepare('SELECT * FROM tasks WHERE id=?').bind(tcut(req.task, 60)).first();
    if (tk && tk.kind === 'recall' && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='recall' AND done=0`).bind(tk.plan).first()))
      await taskIns(db, { id: tk.plan, name: tk.name, data: '{}' }, 'recall', addMonths(12, isDay(a.day) ? a.day : undefined), 'چکاپ سالانه', tk.phone).run(); } /* audit2 #30: taskIns takes the plan's current mobile */
  if (a.plan) { if (['surg', 'tooth', 'soft'].includes(a.kind)) await db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE plan=? AND done=0 AND kind='book'`).bind(nowIso(), 'نوبت داده شد: ' + a.day + ' ' + a.time, a.plan).run();
    else await db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE plan=? AND done=0 AND kind='reno' AND info=?`).bind(nowIso(), 'نوبت داده شد: ' + a.day + ' ' + a.time, a.plan, a.kind).run(); }
  const day = await db.prepare(`SELECT COUNT(*) AS n FROM appts WHERE day=? AND kind='surg' AND st<>'cancel'`).bind(a.day).first();
  return { ok: true, surgCount: day ? day.n : 0 };
  })();
  /* fix7c: after */
  if (!r || r.ok === false) return r;
  const a = req.appt || {}, plan = tcut(a.plan, 60), ops = [];
  if (tk && tk.kind === 'recall') ops.push(db.prepare(`DELETE FROM tasks WHERE plan=? AND kind='recall' AND done=0 AND created>=? AND id<>?`).bind(tk.plan, t0, tid));
  if (plan && ['tryin', 'rscr', 'rabt', 'deliv'].includes(a.kind) && isDay(a.day) && a.day >= tehranDay()) ops.push(closeTasks(db, plan, ['labready'], 'نوبت داده شد: ' + a.day + ' ' + (a.time || '')));
  if (ops.length) { ops.push(bump(db)); await db.batch(ops); }
  return r;
}
/* apptSet0 — layers in run order: m38 (appointments/147: a surgery appointment marked «نیامد» / «لغو» while its patient still waits in the surgery cartable
   takes the patient back to booking) → fix7a (plans/064: R5 / A4 / A5 / W3b / W3c — noshow, cancel or «set again» never creates or reopens a booking task for a
   patient who does not need one) → appointments (the status change itself). The «after» parts of fix7a and m38 run after every return of the inner part. */
async function apptSet0(db, req) {
  /* fix7a: before */
  const id = String((req && req.aid) || '');
  const a = !req || req.sms || !id ? null : await db.prepare('SELECT plan, kind FROM appts WHERE id=?').bind(id).first();
  const before = a && a.plan ? new Set((await db.prepare(`SELECT id FROM tasks WHERE plan=? AND done=0 AND kind IN ('book','reno')`).bind(a.plan).all()).results.map(x => x.id)) : null;
  const out = await (async () => {
  /* appointments */
  const id = String(req.aid || '');
  if (req.sms) { const r = await db.prepare('UPDATE appts SET sms=? WHERE id=?').bind(nowIso(), id).run(); if (!r.meta.changes) return { ok: false, error: 'این نوبت پیدا نشد.' }; await bump(db).run(); return { ok: true }; }
  const st = ['set', 'done', 'cancel', 'noshow'].includes(req.st) ? req.st : '';
  if (!st) return { ok: false, error: 'وضعیت نامعتبر است.' };
  if (st === 'done') { const a0 = await db.prepare('SELECT plan, kind FROM appts WHERE id=?').bind(id).first(); if (a0 && a0.plan && ['surg', 'tooth', 'soft'].includes(a0.kind)) { const pq = await db.prepare('SELECT queue FROM plans WHERE id=?').bind(a0.plan).first(); if (pq && !['surgery', 'surgpart', 'surgdone'].includes(pq.queue || '')) return { ok: false, error: 'برای نوبت جراحی از «ارجاع به جراح» استفاده کنید' }; } }
  const doc = tcut(req.doc, 80);
  const r = await (doc ? db.prepare('UPDATE appts SET st=?, doc=? WHERE id=?').bind(st, doc, id) : db.prepare('UPDATE appts SET st=? WHERE id=?').bind(st, id)).run();
  if (!r.meta.changes) return { ok: false, error: 'این نوبت پیدا نشد.' };
  const a = await db.prepare('SELECT plan, name, phone, kind, task, doc FROM appts WHERE id=?').bind(id).first();
  if (a && a.task) await db.prepare('UPDATE tasks SET done=?, doneAt=? WHERE id=?').bind(st === 'done' ? 1 : 0, st === 'done' ? nowIso() : '', a.task).run();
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
    else if (!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='reno' AND done=0 AND info=?`).bind(a.plan, a.kind).first())) await taskIns(db, po, 'reno', tehranDay(), a.kind, a.phone).run();
  }
  if (a && a.plan && st !== 'done' && (PR2_APK.includes(a.kind) || a.kind === 'uncover')) await pr2StoppedVisit(db, a);
  if (a && a.plan && st === 'done') await pr2ApptDone(db, Object.assign(a, { unc: req.unc }), id, doc);
  await bump(db).run();
  return { ok: true };
  })();
  /* fix7a: after */
  if (out && out.ok !== false && a && a.plan) {
    try { const o = await getRow(db, a.plan); let why = fx7aNoBook(o); if (why === 'ponly') why = ''; /* prosthesis-only: reno for its prosthesis visits stays */
      if (why === 'surgery' && o.queue === 'surgdone') why = ''; /* audit2 #24: as in apptSave — a re-implant / extra surgery of an operated patient keeps its booking task */
      if (why) { const kinds = why === 'lost' ? ['book', 'reno'] : ['book'];
        const nw = (await db.prepare(`SELECT id, kind FROM tasks WHERE plan=? AND done=0 AND kind IN (${kinds.map(() => '?').join(',')})`).bind(a.plan, ...kinds).all()).results.filter(x => !before.has(x.id) || ['lost', 'undecided'].includes(why) && x.kind === 'book');
        if (nw.length) await db.batch([...nw.map(x => db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=? AND done=0`).bind(nowIso(), 'نوبت‌دهی لازم نیست: ' + (FX7A_WHY[why] || ''), x.id)), bump(db)]); }
    } catch (e) { console.error('fx7a apptSet', e && e.message); }
  }
  /* m38: after */
  try { if (out && out.ok !== false && req && !req.sms && (req.st === 'noshow' || req.st === 'cancel')) {
    const aid = String(req.aid || ''), a = aid ? await db.prepare('SELECT plan, kind FROM appts WHERE id=?').bind(aid).first() : null;
    if (a && a.plan && ['surg', 'tooth', 'soft'].includes(a.kind)) { const o = await getRow(db, a.plan);
      if (o && o.queue === 'surgery') { const back = (parse(o.surg, null) || {}).fx7back;
        if (back && Array.isArray(back.ap) && back.ap.map(String).includes(aid)) {
          const r = await fx5SurgCancel(db, { id: o.id, reason: req.st === 'noshow' ? 'بیمار نیامد (نوبت جراحی «نیامد» ثبت شد)' : 'نوبت جراحی لغو شد', by: req.by, _user: req._user }, 'staff');
          if (r && r.ok) out.m38back = r.back; else console.error('m38 apptSet back', r && r.error); } } } } }
  catch (e) { console.error('m38 apptSet', e && e.message); }
  return out;
}
/* pok = 1: the appointment's patient has a confirmed plan on the site (a paper file alone is not one); read with the row, never stored */
const APPT_COLS = `*, (SELECT 1 FROM plans p WHERE p.id=appts.plan AND p.status IN ('confirmed','modified') AND json_valid(p.data) AND (json_extract(p.data,'$.arc') IS NULL OR json_extract(p.data,'$.fx4c') IS NOT NULL)) pok`;
async function apptList(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-7), to = isDay(req.to) ? req.to : addDays(60);
  const { results } = await db.prepare(`SELECT ${APPT_COLS} FROM appts WHERE day>=? AND day<=? ORDER BY day, time`).bind(from, to).all();
  return { ok: true, items: results };
}

