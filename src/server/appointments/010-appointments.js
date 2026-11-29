/* ---- appointments ---- */
function cleanAppt(a) {
  a = a || {};
  return { plan: tcut(a.plan, 60), name: tcut(a.name, 200), phone: tcut(a.phone, 30), day: isDay(a.day) ? a.day : '', time: /^\d{2}:\d{2}$/.test(String(a.time || '')) ? a.time : '',
    dur: Math.max(10, Math.min(480, parseInt(a.dur, 10) || 60)), kind: APPT_KINDS.includes(a.kind) ? a.kind : 'other', doc: tcut(a.doc, 80), note: tcut(a.note, 500), by: tcut(a.by, 60), onl: ['1', '0'].includes(String(a.onl)) ? String(a.onl) : '' };
}
async function apptSave(db, req) {
  const a = cleanAppt(req.appt);
  if (!a.name) return { ok: false, error: 'بیمار را انتخاب کنید.' };
  if (!a.day) return { ok: false, error: 'تاریخ نوبت را درست وارد کنید.' };
  if (!a.time) return { ok: false, error: 'ساعت نوبت را انتخاب کنید.' };
  let id = tcut(req.aid, 60); const ops = [];
  if (!id && req.task) { const ex = await db.prepare(`SELECT id FROM appts WHERE task=? AND st='set'`).bind(tcut(req.task, 60)).first(); if (ex) id = ex.id; }
  const old8 = id ? await db.prepare('SELECT id, day FROM appts WHERE id=?').bind(id).first() : null; /* sec8 P2 */
  if (old8)
    ops.push(db.prepare(`UPDATE appts SET day=?, time=?, dur=?, kind=?, doc=?, note=?, phone=?, onl=?, st=CASE WHEN st IN ('cancel','noshow') THEN 'set' ELSE st END, sms=CASE WHEN day=? AND time=? THEN sms ELSE '' END, ref=CASE WHEN day=? THEN ref ELSE NULL END, refBy=CASE WHEN day=? THEN refBy ELSE NULL END WHERE id=?`).bind(a.day, a.time, a.dur, a.kind, a.doc, a.note, a.phone, a.onl, a.day, a.time, a.day, a.day, id));
  else ops.push(db.prepare('INSERT INTO appts (id,plan,name,phone,day,time,dur,kind,doc,note,st,sms,created,by,onl,task) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id || uuid(), a.plan, a.name, a.phone, a.day, a.time, a.dur, a.kind, a.doc, a.note, 'set', '', nowIso(), a.by, a.onl, req.task ? tcut(req.task, 60) : null));
  if (req.task) ops.push(db.prepare('UPDATE tasks SET done=1, doneAt=?, note=?, by=? WHERE id=? AND done=0').bind(nowIso(), 'نوبت داده شد: ' + a.day + ' ' + a.time, a.by, tcut(req.task, 60)));
  ops.push(bump(db));
  await db.batch(ops);
  if (old8 && old8.day !== a.day) await l3ClearAppt(db, id); /* sec8 P2 */
  if (req.task) { const tk = await db.prepare('SELECT * FROM tasks WHERE id=?').bind(tcut(req.task, 60)).first();
    if (tk && tk.kind === 'recall' && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='recall' AND done=0`).bind(tk.plan).first()))
      await db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',\'\',\'\',?,?)').bind(uuid(), tk.plan, tk.name, tk.phone, 'recall', addMonths(12, isDay(a.day) ? a.day : undefined), nowIso(), 'چکاپ سالانه').run(); }
  if (a.plan) { if (['surg', 'tooth', 'soft'].includes(a.kind)) await db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE plan=? AND done=0 AND kind='book'`).bind(nowIso(), 'نوبت داده شد: ' + a.day + ' ' + a.time, a.plan).run();
    else await db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE plan=? AND done=0 AND kind='reno' AND info=?`).bind(nowIso(), 'نوبت داده شد: ' + a.day + ' ' + a.time, a.plan, a.kind).run(); }
  const day = await db.prepare(`SELECT COUNT(*) AS n FROM appts WHERE day=? AND kind='surg' AND st<>'cancel'`).bind(a.day).first();
  return { ok: true, surgCount: day ? day.n : 0 };
}
async function apptSet0(db, req) {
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
  if (a && a.plan && st === 'cancel' && !a.task && BK.includes(a.kind) && !(await db.prepare(`SELECT id FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft') AND id<>?`).bind(a.plan, tehranDay(), id).first())) {
    const pq = await db.prepare('SELECT queue FROM plans WHERE id=?').bind(a.plan).first();
    if (pq && !['lost', 'undecided'].includes(pq.queue || '') && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(a.plan).first())) await taskIns(db, { id: a.plan, name: a.name, data: '{}' }, 'book', tehranDay(), pq.queue === 'surgpart' ? 'cont' : 'cancel', a.phone).run();
  }
  if (a && a.plan && st === 'noshow' && !a.task) {
    const po = { id: a.plan, name: a.name, data: '{}' };
    if (BK.includes(a.kind)) { if (!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(a.plan).first())) await taskIns(db, po, 'book', tehranDay(), 'noshow', a.phone).run(); }
    else if (!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='reno' AND done=0 AND info=?`).bind(a.plan, a.kind).first())) await taskIns(db, po, 'reno', tehranDay(), a.kind, a.phone).run();
  }
  if (a && a.plan && st === 'done') await pr2ApptDone(db, a, id, doc);
  await bump(db).run();
  return { ok: true };
}
async function apptList(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-7), to = isDay(req.to) ? req.to : addDays(60);
  const { results } = await db.prepare('SELECT * FROM appts WHERE day>=? AND day<=? ORDER BY day, time').bind(from, to).all();
  return { ok: true, items: results };
}

