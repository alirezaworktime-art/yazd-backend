/* ---- fix7e (2026-11-04): walker rv5 on the fix7d chain — task undo, prosthesis-only flag on re-referral, reviving a lost patient's surgery booking, stock move count.
   No wrapper is left here: every part is inside the single definition of its function (queueReopen and confirm in prosthesis/042, apptSet in surgery/024, taskDone in
   appointments/130, recordStockMove in 016). ---- */
const NO_REVIVAL_SURGERY_KINDS = ['surg', 'tooth', 'soft'];
/* fix7e: undo of a done task (duplicate / surgery booking) — merged into taskDone (appointments/130) */
/* fix7e: «ارسال به پزشک» keeps «فقط پروتز» for a patient whose prosthesis case started without surgery here (the reception form does not re-tick it) */
/* queueReopen: this fix7e part is inside the single definition (prosthesis/042) */
/* fix7e: a cancelled / missed surgery appointment of a patient who left (lost / undecided) is not set back by hand */
/* apptSet: both fix7e parts (the refusal, and never two open tasks of the same kind) are inside the single definition (surgery/024) */
/* fix7e: the stock-move count check (recordStockMove) is now inside recordStockMove in inv2 (016) */
/* fix7e: the consultant confirms (again) a plan of a patient who is already in the surgery room — no surgery booking task / «surgery today» appointment */
/* confirm: this fix7e part is inside the single definition (prosthesis/042) */

/* ---- m18 (owner, 2026-11-12, from the flow audit of m17): (1) booking-type tasks are no longer closed by a bare «انجام شد»: the task closes with an appointment, or with «بیمار نمی‌آید» + reason (then the patient is listed in «بازگشت بیماران» at once), or is moved to a later day (suture / uncover can also be closed as «بیمار آمد؛ انجام شد»); (2) a confirmed plan the doctor changes before surgery goes to the consultant's inbox by itself; (3) «بازگشت بیماران» is not limited to one year and 600 rows; (4) the «وصول مانده» task closes by itself when the balance is paid ---- */
const BOOKING_TASK_KINDS = ['book', 'reno', 'impr', 'uncover', 'suture', 'labready', 'pfail', 'repair'], PATIENT_NOT_COMING_PREFIX = 'بیمار نمی‌آید: ';
/* taskDone — layers in run order: m18 (here: booking-type tasks) → fix7e (inventory/079: undo of a duplicate / a surgery booking) → fix7b W4 (surgery/065: undo of a follow-up) → lab7 (lab/037: the task itself) */
async function taskDone(db, req) {
  /* m18: a booking-type task closes with an appointment, «بیمار نمی‌آید» + reason, a later day, or (suture / uncover) «بیمار آمد؛ انجام شد» */
  { const t = await db.prepare('SELECT id, plan, kind, done, due FROM tasks WHERE id=?').bind(String((req && req.id) || '')).first();
    if (t && !t.done && BOOKING_TASK_KINDS.includes(t.kind)) {
      if (req.how === 'later') { const n = Math.round(Number(req.days)); if (!(n >= 1 && n <= 90)) return { ok: false, error: 'روز پیگیری را انتخاب کنید (۱ تا ۹۰ روز بعد).' };
        const due = addDays(n); await db.batch([db.prepare('UPDATE tasks SET due=? WHERE id=? AND done=0').bind(due, t.id),
          db.prepare(`UPDATE appts SET day=? WHERE task=? AND st='set' AND COALESCE(time,'')=''`).bind(due, t.id) /* audit2 #16: the automatic visit (no time yet) moves with it */, bumpQueueVersion(db)]); return { ok: true, later: due }; }
      if (req.how === 'no') { const why = trimToLength(req.why, 150).trim(); if (why.length < 3) return { ok: false, error: 'دلیل نیامدن بیمار را بنویسید.' }; req = Object.assign({}, req, { note: PATIENT_NOT_COMING_PREFIX + why }); }
      else if (!(req.how === 'did' && (t.kind === 'suture' || t.kind === 'uncover'))) /* «did»: the visit really happened */
        return { ok: false, error: 'این کار با «انجام شد» بسته نمی‌شود تا بیمار گم نشود: نوبت بدهید، یا «بیمار نمی‌آید» را با دلیل ثبت کنید، یا روز پیگیری را عوض کنید. (اگر این پیام را می‌بینید صفحه را تازه کنید.)' };
    } }
  /* fix7e: undo of a done task — not when the same kind is already open for the patient (duplicate), and a surgery booking is not reopened for a patient who is in / past surgery */
  if (req && req.undo) {
    const t = await db.prepare('SELECT id, plan, kind, done, info FROM tasks WHERE id=?').bind(String(req.id || '')).first();
    if (t && t.plan && Number(t.done)) {
      if ((await db.prepare('SELECT id, info FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>?').bind(t.plan, t.kind, t.id).all()).results.some(x => isSameFollowUp(t, x) || sharesTeeth(t, x))) return { ok: false, error: 'همین کار برای این بیمار باز است؛ برگرداندن لازم نیست.' };
      if (['fol1', 'fol4', 'fol3'].includes(t.kind)) { const o = await getRow(db, t.plan); if (o && o.queue !== 'undecided') return { ok: false, error: 'بیمار دیگر در فهرست «مردد» نیست؛ پیگیری مردد دوباره باز نمی‌شود.' }; }
      if (t.kind === 'book') { const o = await getRow(db, t.plan); if (o && ['surgery', 'surgpart', 'surgdone'].includes(o.queue || '')) return { ok: false, error: 'بیمار به جراحی ارجاع شده یا جراحی شده است؛ نوبت‌دهی جراحی دوباره باز نمی‌شود.' }; }
    }
  }
  /* fix7b W4: «undo» of a closed follow-up does not create a second open one of the same kind */
  if (req && req.undo) { const t = await db.prepare('SELECT plan, kind, due, info FROM tasks WHERE id=?').bind(String(req.id || '')).first();
    if (t && t.plan && ['numb', 'week', 'suture', 'uncover', 'impr'].includes(t.kind)) { const sameDay = t.kind === 'numb' || t.kind === 'week';
      const ex = (await db.prepare('SELECT id, info FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>?' + (sameDay ? ' AND due=?' : '')).bind(...[t.plan, t.kind, String(req.id || '')].concat(sameDay ? [t.due] : [])).all()).results.some(x => isSameFollowUp(t, x) || sharesTeeth(t, x));
      if (ex) return { ok: false, error: 'برای این بیمار همین کار یک مورد باز دیگر دارد؛ برگرداندن لازم نیست.' }; } }
  /* audit2 #16 / #21: an undo puts back exactly what the close changed (recorded below); later changes are not overwritten */
  const tid = String(req.id || ''), UK = 'm18u:' + tid, t1 = await db.prepare('SELECT plan, kind, done, doneAt, info, name, phone FROM tasks WHERE id=?').bind(tid).first();
  let rec = req.undo && t1 && Number(t1.done) ? parseJsonOr(await kvGet(db, UK), null) : null;
  if (rec && rec.doneAt !== String(t1.doneAt || '')) { rec = null; await db.prepare('DELETE FROM kv WHERE k=?').bind(UK).run(); } /* audit2 review: a record of an earlier close (the task was reopened another way since) is not this close's */
  if (rec && rec.u) { const u = rec.u, cs = await snapshotPatientState(db, t1.plan);
    /* audit2 review: the prosthesis record and the patient's place are put back only while they are exactly as this close left them */
    if (u.pros !== undefined && u.pros !== null && typeof rec.p1 === 'string' && cs.pros !== rec.p1) return { ok: false, error: 'پرونده‌ی پروتز بیمار بعد از این تغییر کرده است؛ برگرداندن ممکن نیست.' };
    if (typeof u.q === 'string' && u.q && cs.q !== (typeof u.q1 === 'string' ? u.q1 : cs.q)) return { ok: false, error: PATIENT_MOVED_UNDO_ERROR };
    for (const x of u.newTasks || []) { const n = await db.prepare('SELECT done FROM tasks WHERE id=?').bind(x).first(); if (n && Number(n.done)) return { ok: false, error: 'کار بعدیِ این مورد هم انجام شده است؛ برگرداندن ممکن نیست.' }; }
    for (const x of u.newAppts || []) { const n = await db.prepare("SELECT st, COALESCE(time,'') time FROM appts WHERE id=?").bind(x).first(); if (n && (n.st !== 'set' || n.time)) return { ok: false, error: 'برای مرحله‌ی بعد نوبت داده شده است؛ برگرداندن ممکن نیست.' }; }
    if (u.pros !== undefined && u.pros !== null) { const o = await getRow(db, t1.plan), pr = o ? parseJsonOr(o.pros, null) : null; if ((pr ? pr.stage : null) !== rec.stage) return { ok: false, error: 'مرحله‌ی پروتز بیمار بعد از این عوض شده است؛ برگرداندن ممکن نیست.' }; } }
  const snap0 = !req.undo && t1 && t1.plan && !Number(t1.done) ? await snapshotPatientState(db, t1.plan) : null;
  const day0 = snap0 ? Object.fromEntries((await db.prepare('SELECT id, day FROM appts WHERE task=?').bind(tid).all()).results.map(x => [x.id, x.day])) : {};
  /* lab7: the task itself */
  if (req.undo) { const t0 = await db.prepare('SELECT plan FROM tasks WHERE id=?').bind(String(req.id || '')).first(); if (t0 && t0.plan) { const pq = await db.prepare('SELECT queue FROM plans WHERE id=?').bind(t0.plan).first(); if (pq && pq.queue === 'lost') return { ok: false, error: 'بیمار انصراف داده؛ از «برگرداندن انصراف» استفاده کنید' }; } }
  const r = await db.prepare(`UPDATE tasks SET done=?, doneAt=?, note=?, by=? WHERE id=?`).bind(req.undo ? 0 : 1, req.undo ? '' : nowIso(), trimToLength(req.note, 300), trimToLength(req.by, 60), String(req.id || '')).run();
  if (!r.meta.changes) return { ok: false, error: 'این مورد پیدا نشد.' };
  const tk = await db.prepare('SELECT * FROM tasks WHERE id=?').bind(String(req.id || '')).first();
  if (req.undo) {
    if (rec && rec.u) { const u = rec.u, cur = new Map((await db.prepare('SELECT id, st, day FROM appts WHERE plan=?').bind(t1.plan).all()).results.map(x => [x.id, x]));
      for (const k of Object.keys(u.appts || {})) { const c = cur.get(k); if (!c || c.st !== (rec.ast || {})[k]) delete u.appts[k]; } /* changed again since: left as it is */
      const cs = await snapshotPatientState(db, t1.plan); /* audit2 review: the same for tasks and lab orders */
      for (const k of Object.keys(u.tasks || {})) if (!rec.tst || !(k in cs.tasks) || String(cs.tasks[k][0]) !== String(rec.tst[k])) delete u.tasks[k];
      for (const k of Object.keys(u.labs || {})) if (!rec.lst || cs.labs[k] !== rec.lst[k]) delete u.labs[k];
      for (const k of Object.keys(u.labd || {})) if (!rec.ldt || cs.labd[k] !== rec.ldt[k]) delete u.labd[k];
      const ops = await buildUndoOps(db, u, req.by, rec.at);
      for (const k in rec.days || {}) { const c = cur.get(k); if (c && c.day === (rec.dnew || {})[k]) ops.push(db.prepare('UPDATE appts SET day=? WHERE id=?').bind(rec.days[k], k)); }
      ops.push(db.prepare('DELETE FROM kv WHERE k=?').bind(UK)); await db.batch(ops); await rebuildInvoiceAfterUncoverUndo(db, t1.plan, ops, req.by); }
    else await db.prepare(`UPDATE appts SET st='set' WHERE task=? AND st='done'`).bind(tid).run(); /* closed before this record existed */
  } else if (req.how === 'no') await db.prepare(`UPDATE appts SET st='cancel' WHERE task=? AND st='set'`).bind(tid).run(); /* audit2 #16: the patient is not coming: the visit did not happen */
  else if (req.how === 'did') { /* audit2 #16: the visit happened today — an automatic visit of a later day is not left «done» in the future */
    const td = tehranDay(); await db.prepare(`UPDATE appts SET st='done', day=CASE WHEN day>? THEN ? ELSE day END WHERE task=? AND st='set'`).bind(td, td, tid).run();
    if (tk && tk.kind === 'uncover' && tk.plan) { /* audit2 #21: the same follow-up as a done uncovering appointment (apptSet): prosthesis heal → impression with its task and visit, the uncovered teeth, the tidy */
      const ap = await db.prepare(`SELECT id, doc FROM appts WHERE task=? AND st='done' ORDER BY day DESC LIMIT 1`).bind(tid).first(), by = trimToLength(req.by, 60);
      try { await handleCompletedAppointment(db, { plan: tk.plan, name: tk.name, phone: tk.phone, kind: 'uncover', doc: (ap && ap.doc) || '', task: tid }, ap ? ap.id : '', by);
        await recordUncoveredTeeth(db, tk.plan, String(tk.info || '').split(',').map(x => x.trim()).filter(Boolean), (ap && ap.doc) || by); await closeFinishedTasks(db, tk.plan); } catch (e) { console.error('taskDone uncover', e && e.message); } } }
  else await db.prepare(`UPDATE appts SET st='done' WHERE task=? AND st='set'`).bind(tid).run();
  if (snap0) { const snap1 = await snapshotPatientState(db, t1.plan), u = Object.assign(diffPatientSnapshots(snap0, snap1), { plan: t1.plan }); delete u.tasks[tid];
    const tst = {}, lst = {}, ldt = {}; for (const k in u.tasks) tst[k] = snap1.tasks[k][0]; for (const k in u.labs) lst[k] = snap1.labs[k]; for (const k in u.labd) ldt[k] = snap1.labd[k];
    const days = {}, dnew = {}; if (req.how === 'did') for (const x of (await db.prepare('SELECT id, day FROM appts WHERE task=?').bind(tid).all()).results) { const p = day0[x.id]; if (p && p !== x.day) { days[x.id] = p; dnew[x.id] = x.day; } }
    if (u.newTasks.length || u.newAppts.length || Object.keys(u.tasks).length || Object.keys(u.appts).length || Object.keys(u.labs).length || Object.keys(u.labd).length || u.pros !== undefined || u.q !== undefined || u.held !== undefined || Object.keys(days).length) {
      const pr = await getRow(db, t1.plan), ps = pr ? parseJsonOr(pr.pros, null) : null, ast = {}; for (const k in u.appts) ast[k] = snap1.appts[k];
      await db.batch([kvSet(db, UK, JSON.stringify({ at: nowIso(), doneAt: String((tk && tk.doneAt) || ''), u, ast, tst, lst, ldt, p1: snap1.pros, days, dnew, stage: ps ? ps.stage : null })), db.prepare("DELETE FROM kv WHERE k LIKE 'm18u:%' AND t<?").bind(Date.now() - 60 * 864e5)]); }
    else await db.prepare('DELETE FROM kv WHERE k=?').bind(UK).run(); /* audit2 review: nothing to put back for this close — an older record does not survive it */ }
  if (tk && tk.kind === 'fol4' && !req.undo) { const po = await getRow(db, tk.plan); if (po && po.queue === 'undecided' && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='fol3' AND done=0`).bind(tk.plan).first())) await taskIns(db, po, 'fol3', addDays(60), (parseJsonOr(po.lost, {}) || {}).r || '').run(); }
  if (tk && tk.kind === 'recall' && !req.undo && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='recall' AND done=0`).bind(tk.plan).first()))
    await taskIns(db, { id: tk.plan, name: tk.name, data: '{}' }, 'recall', addMonths(12, isDay(tk.due) && tk.due > addMonths(-1) ? tk.due : undefined), 'چکاپ سالانه', tk.phone).run(); /* audit2 #30: taskIns takes the plan's current mobile */
  await bumpQueueVersion(db).run();
  return { ok: true };
}
/* (2) the doctor (or anyone) changes the treatments or the total of a confirmed plan before surgery → the consultant confirms it again */
/* save: this m18 (2) part is inside the single definition (prosthesis/042) */
/* (3) patients whose booking task was closed with «بیمار نمی‌آید» and who got no task or appointment since */
/* winback: this m18 (3) part is inside the single definition (prosthesis/042) */
/* (4) «وصول مانده» closes when nothing is left to collect (cheques in hand count as paid, as everywhere) */
/* this is the m18 part of the single addPayment definition (finance/006) */
