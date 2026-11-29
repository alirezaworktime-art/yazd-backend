/* ---- m18 (owner, 2026-11-12, from the flow audit of m17): (1) booking-type tasks are no longer closed by a bare «انجام شد»: the task closes with an appointment, or with «بیمار نمی‌آید» + reason (then the patient is listed in «بازگشت بیماران» at once), or is moved to a later day (suture / uncover can also be closed as «بیمار آمد؛ انجام شد»); (2) a confirmed plan the doctor changes before surgery goes to the consultant's inbox by itself; (3) «بازگشت بیماران» is not limited to one year and 600 rows; (4) the «وصول مانده» task closes by itself when the balance is paid ---- */
const M18_BOOK = ['book', 'reno', 'impr', 'uncover', 'suture', 'labready', 'pfail', 'repair'], M18_NO = 'بیمار نمی‌آید: ';
/* taskDone — layers in run order: m18 (here: booking-type tasks) → fix7e (inventory/079: undo of a duplicate / a surgery booking) → fix7b W4 (surgery/065: undo of a follow-up) → lab7 (lab/037: the task itself) */
async function taskDone(db, req) {
  /* m18: a booking-type task closes with an appointment, «بیمار نمی‌آید» + reason, a later day, or (suture / uncover) «بیمار آمد؛ انجام شد» */
  { const t = await db.prepare('SELECT id, plan, kind, done, due FROM tasks WHERE id=?').bind(String((req && req.id) || '')).first();
    if (t && !t.done && M18_BOOK.includes(t.kind)) {
      if (req.how === 'later') { const n = Math.round(Number(req.days)); if (!(n >= 1 && n <= 90)) return { ok: false, error: 'روز پیگیری را انتخاب کنید (۱ تا ۹۰ روز بعد).' };
        const due = addDays(n); await db.batch([db.prepare('UPDATE tasks SET due=? WHERE id=? AND done=0').bind(due, t.id), bump(db)]); return { ok: true, later: due }; }
      if (req.how === 'no') { const why = tcut(req.why, 150).trim(); if (why.length < 3) return { ok: false, error: 'دلیل نیامدن بیمار را بنویسید.' }; req = Object.assign({}, req, { note: M18_NO + why }); }
      else if (!(req.how === 'did' && (t.kind === 'suture' || t.kind === 'uncover'))) /* «did»: the visit really happened */
        return { ok: false, error: 'این کار با «انجام شد» بسته نمی‌شود تا بیمار گم نشود: نوبت بدهید، یا «بیمار نمی‌آید» را با دلیل ثبت کنید، یا روز پیگیری را عوض کنید. (اگر این پیام را می‌بینید صفحه را تازه کنید.)' };
    } }
  /* fix7e: undo of a done task — not when the same kind is already open for the patient (duplicate), and a surgery booking is not reopened for a patient who is in / past surgery */
  if (req && req.undo) {
    const t = await db.prepare('SELECT id, plan, kind, done FROM tasks WHERE id=?').bind(String(req.id || '')).first();
    if (t && t.plan && Number(t.done)) {
      if (await db.prepare('SELECT id FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>?').bind(t.plan, t.kind, t.id).first()) return { ok: false, error: 'همین کار برای این بیمار باز است؛ برگرداندن لازم نیست.' };
      if (['fol1', 'fol4', 'fol3'].includes(t.kind)) { const o = await getRow(db, t.plan); if (o && o.queue !== 'undecided') return { ok: false, error: 'بیمار دیگر در فهرست «مردد» نیست؛ پیگیری مردد دوباره باز نمی‌شود.' }; }
      if (t.kind === 'book') { const o = await getRow(db, t.plan); if (o && ['surgery', 'surgpart', 'surgdone'].includes(o.queue || '')) return { ok: false, error: 'بیمار به جراحی ارجاع شده یا جراحی شده است؛ نوبت‌دهی جراحی دوباره باز نمی‌شود.' }; }
    }
  }
  /* fix7b W4: «undo» of a closed follow-up does not create a second open one of the same kind */
  if (req && req.undo) { const t = await db.prepare('SELECT plan, kind, due FROM tasks WHERE id=?').bind(String(req.id || '')).first();
    if (t && t.plan && ['numb', 'week', 'suture', 'uncover', 'impr'].includes(t.kind)) { const sameDay = t.kind === 'numb' || t.kind === 'week';
      const ex = await db.prepare('SELECT id FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>?' + (sameDay ? ' AND due=?' : '')).bind(...[t.plan, t.kind, String(req.id || '')].concat(sameDay ? [t.due] : [])).first();
      if (ex) return { ok: false, error: 'برای این بیمار همین کار یک مورد باز دیگر دارد؛ برگرداندن لازم نیست.' }; } }
  /* lab7: the task itself */
  if (req.undo) { const t0 = await db.prepare('SELECT plan FROM tasks WHERE id=?').bind(String(req.id || '')).first(); if (t0 && t0.plan) { const pq = await db.prepare('SELECT queue FROM plans WHERE id=?').bind(t0.plan).first(); if (pq && pq.queue === 'lost') return { ok: false, error: 'بیمار انصراف داده؛ از «برگرداندن انصراف» استفاده کنید' }; } }
  const r = await db.prepare(`UPDATE tasks SET done=?, doneAt=?, note=?, by=? WHERE id=?`).bind(req.undo ? 0 : 1, req.undo ? '' : nowIso(), tcut(req.note, 300), tcut(req.by, 60), String(req.id || '')).run();
  if (!r.meta.changes) return { ok: false, error: 'این مورد پیدا نشد.' };
  const tk = await db.prepare('SELECT * FROM tasks WHERE id=?').bind(String(req.id || '')).first();
  await db.prepare(`UPDATE appts SET st=? WHERE task=? AND st IN ('set','done')`).bind(req.undo ? 'set' : 'done', String(req.id || '')).run();
  if (tk && tk.kind === 'fol4' && !req.undo) { const po = await getRow(db, tk.plan); if (po && po.queue === 'undecided' && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='fol3' AND done=0`).bind(tk.plan).first())) await taskIns(db, po, 'fol3', addDays(60), (parse(po.lost, {}) || {}).r || '').run(); }
  if (tk && tk.kind === 'recall' && !req.undo && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='recall' AND done=0`).bind(tk.plan).first()))
    await db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',\'\',\'\',?,?)').bind(uuid(), tk.plan, tk.name, tk.phone, 'recall', addMonths(12, isDay(tk.due) && tk.due > addMonths(-1) ? tk.due : undefined), nowIso(), 'چکاپ سالانه').run();
  await bump(db).run();
  return { ok: true };
}
/* (2) the doctor (or anyone) changes the treatments or the total of a confirmed plan before surgery → the consultant confirms it again */
{ const _s = save; save = async function (db, rec, extra) { const r = await _s.apply(this, arguments);
  try { if (r && r.ok && !r.stale && !extra && r.status === 'modified') { const o = await getRow(db, r.id), d = o ? (parse(o.data, {}) || {}) : {};
    if (o && d.fx4chg && (!o.queue || o.queue === 'done') && !Number(o.surgN)) { await db.batch([db.prepare("UPDATE plans SET queue='consult', consultAt=? WHERE id=?").bind(nowIso(), o.id), bump(db)]); r.toConsult = 1; } } } catch (e) { }
  return r; }; }
/* (3) patients whose booking task was closed with «بیمار نمی‌آید» and who got no task or appointment since */
{ const _w = winback; winback = async function (db) { const r = await _w.apply(this, arguments);
  try { if (r && r.ok && Array.isArray(r.items)) {
    const rows = (await db.prepare(`SELECT t.plan, t.name, t.phone, t.kind, t.info, t.doneAt, t.note FROM tasks t JOIN plans p ON p.id=t.plan WHERE t.done=1 AND t.note LIKE ? AND COALESCE(p.queue,'')<>'lost' AND NOT EXISTS (SELECT 1 FROM tasks x WHERE x.plan=t.plan AND x.created>t.doneAt) AND NOT EXISTS (SELECT 1 FROM appts a WHERE a.plan=t.plan AND a.created>t.doneAt) ORDER BY t.doneAt DESC`).bind(M18_NO + '%').all()).results;
    const sn = (await db.prepare('SELECT plan, kind FROM wb WHERE until > ?').bind(nowIso()).all()).results, skip = new Set(sn.map(x => x.plan + '|' + x.kind)), have = new Set(r.items.map(x => x.id));
    for (const t of rows) { const kind = (t.kind === 'book' || t.kind === 'reno') && t.info !== 'reimp' && t.info !== 'cont' ? 'nosurg' : 'pros'; /* re-implant / unfinished surgery: the patient was operated, not «جراحی نکرده» */ if (have.has(t.plan) || skip.has(t.plan + '|' + kind)) continue; have.add(t.plan);
      r.items.push({ kind, id: t.plan, name: t.name || '', phone: t.phone || '', since: t.doneAt || '', info: String(t.note || '').slice(M18_NO.length) }); }
    r.items.sort((a, b) => String(b.since).localeCompare(String(a.since))); r.total = Math.max(Number(r.total) || 0, r.items.length); } } catch (e) { }
  return r; }; }
/* (4) «وصول مانده» closes when nothing is left to collect (cheques in hand count as paid, as everywhere) */
{ const _p = payAdd; payAdd = async function (db, req) { const r = await _p.apply(this, arguments);
  try { if (r && r.ok && req && req.id) { const tk = await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='collect' AND done=0").bind(String(req.id)).all();
    if (tk.results.length) { const o = await getRow(db, req.id), b = o ? await fx4Bal(db, o) : null;
      if (b && b.rest <= 0) { const now = nowIso(); await db.batch([...tk.results.map(t => db.prepare("UPDATE tasks SET done=1, doneAt=?, note=?, by=? WHERE id=? AND done=0").bind(now, 'مانده پرداخت شد', tcut((req.pay || {}).by, 60), t.id)), bump(db)]); r.collectClosed = tk.results.length; } } } } catch (e) { }
  return r; }; }

