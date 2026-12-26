/* undo of the newest change of a patient: snapshot before and after, and putting it back */
/* snapshot around a mutation, so it can be undone as a whole */
async function snapshotPatientState(db, plan) {
  const [o, t, a, l, h] = await db.batch([db.prepare('SELECT pros, queue, surgAt, surg FROM plans WHERE id=?').bind(plan), db.prepare('SELECT id, done, doneAt FROM tasks WHERE plan=?').bind(plan), db.prepare('SELECT id, st FROM appts WHERE plan=?').bind(plan), db.prepare('SELECT id, st, data FROM labs WHERE plan=?').bind(plan), db.prepare('SELECT v FROM kv WHERE k=?').bind('m53impr:' + plan)]), unr = await loadPlanUncoverRecords(db, plan);
  const pr = o.results[0] ? parseJsonOr(o.results[0].pros, null) : null, o0 = o.results[0], sg = o0 ? parseJsonOr(o0.surg, null) || {} : null;
  /* audit2 #15: the plan's place (queue, surgAt and the two surg keys cancelSurgeryToday changes), so an undo puts the patient back where he was */
  const q = o0 ? JSON.stringify([o0.queue || '', o0.surgAt || '', sg.fx7back === undefined ? null : sg.fx7back, sg.finished === undefined ? null : sg.finished]) : '';
  return { q, unr: Object.fromEntries(unr.map(r => [r.tooth + '|' + r.life, r])), held: (h.results[0] || {}).v || '', pros: pr ? JSON.stringify(Object.assign({}, pr, { log: undefined })) : '', labd: Object.fromEntries(l.results.map(x => [x.id, x.data || ''])), stage: pr ? pr.stage : null, tasks: Object.fromEntries(t.results.map(x => [x.id, [x.done, x.doneAt]])), appts: Object.fromEntries(a.results.map(x => [x.id, x.st])), labs: Object.fromEntries(l.results.map(x => [x.id, x.st])) };
}
function diffPatientSnapshots(b, a) {
  const u = { newTasks: Object.keys(a.tasks).filter(k => !(k in b.tasks)), newAppts: Object.keys(a.appts).filter(k => !(k in b.appts)), tasks: {}, appts: {}, labs: {}, stage: b.stage !== a.stage ? b.stage : undefined, pros: b.pros !== undefined && b.pros !== a.pros ? b.pros : undefined, labd: {}, q: b.q !== undefined && a.q !== undefined && b.q !== a.q ? b.q : undefined };
  if (b.held !== undefined && b.held !== a.held) { u.held = b.held; u.held1 = a.held; } /* the held impression (prosthesis/impression-hold-until-surgery-ends.js) */
  /* the healings closed (or taken back) on the uncovery day: their share records, kept apart from pros («فقط پایه» clears pros) */
  { const lost = (x, y) => Object.keys(x || {}).filter(k => JSON.stringify(x[k]) !== JSON.stringify((y || {})[k])).map(k => x[k]), del = lost(a.unr, b.unr), add = lost(b.unr, a.unr); if (del.length || add.length) u.unr = { del, add }; }
  if (u.q !== undefined) u.q1 = a.q; /* audit2 review: the place right after the change — an undo restores it only while it is still so */
  for (const k in b.labd || {}) if (a.labd && k in a.labd && b.labd[k] !== a.labd[k]) u.labd[k] = b.labd[k];
  for (const k in b.tasks) if (k in a.tasks && (b.tasks[k][0] !== a.tasks[k][0])) u.tasks[k] = b.tasks[k];
  for (const k in b.appts) if (k in a.appts && b.appts[k] !== a.appts[k]) u.appts[k] = b.appts[k];
  for (const k in b.labs) if (k in a.labs && b.labs[k] !== a.labs[k]) u.labs[k] = b.labs[k];
  return u;
}
/* undoes a change; only the newest change of a patient can be undone */
async function undoPatientEvent(db, req) {
  {
    const e = await db.prepare('SELECT id, plan, undone FROM events WHERE id=?').bind(String(req.eid || '')).first();
    if (e && e.plan && !e.undone) { const nw = await getNewestPatientEvent(db, e.plan); if (nw && nw.id !== e.id) return { ok: false, error: 'بعد از این مورد تغییر دیگری برای همین بیمار ثبت شده است؛ فقط آخرین تغییر را می‌شود برگرداند.' }; } }
  const e = await db.prepare('SELECT * FROM events WHERE id=?').bind(String(req.eid || '')).first();
  if (!e || !e.undo) return { ok: false, error: 'این مورد قابل برگرداندن نیست.' };
  if (e.undone) return { ok: false, error: 'قبلاً برگردانده شده است.' };
  if (Date.now() - Date.parse(e.at) > 864e5) return { ok: false, error: 'بیش از یک روز گذشته؛ دیگر قابل برگرداندن نیست.' };
  const u = parseJsonOr(e.undo, null); if (!u) return { ok: false, error: 'اطلاعات برگرداندن ناقص است.' };
  if (typeof u.q === 'string' && u.q && typeof u.q1 === 'string' && (await snapshotPatientState(db, u.plan)).q !== u.q1) return { ok: false, error: PATIENT_MOVED_UNDO_ERROR };
  { const shut = await closedUncoveryUndoError(db, u); if (shut) return { ok: false, error: shut }; }
  const ops = await buildUndoOps(db, u, req.by, e.at);
  /* audit2 review: the «returned to booking» line written inside the same change (cancelSurgeryToday) is undone with it */
  if (typeof u.q === 'string' && u.q) ops.push(db.prepare("UPDATE events SET undone=1 WHERE plan=? AND kind='fx5sc' AND undone=0 AND at>=? AND at<=?").bind(u.plan, new Date(Date.parse(e.at) - 5000).toISOString(), e.at));
  ops.push(db.prepare('UPDATE events SET undone=1 WHERE id=?').bind(e.id), bumpQueueVersion(db), bumpLabVersion(db));
  await db.batch(ops); await rebuildInvoiceAfterUncoverUndo(db, u.plan, ops, req.by);
  const warn = u.unr && (u.unr.del || []).length ? await heldHealingShareWarning(db, u.plan, u.unr.del[0].day) : '';
  return { ok: true, title: e.title, id: u.plan, ...(warn ? { warn } : {}) };
}
const PATIENT_MOVED_UNDO_ERROR = 'جای بیمار در کارتابل‌ها بعد از این تغییر عوض شده است؛ برگرداندن ممکن نیست.';
/* an undone uncovering is not paid: its share record went with it (buildUndoOps), and that day's automatic invoice is made again */
async function rebuildInvoiceAfterUncoverUndo(db, plan, ops, by) { if (ops.uncDay) try { await rebuildAutoInvoice(db, plan, ops.uncDay, trimToLength(by, 60)); await settlePostedDiscount(db, plan, by, ''); } catch (e) { console.error('undo uncovery share', e && e.message); } }
/* the uncovered marks of the prosthesis record cur that the record before the change (pb) did not have: [[tooth, {at, by}]] */
const listMarksAfterSnapshot = (cur, pb) => Object.entries((cur && cur.unc) || {}).filter(([k, x]) => x && x.at && ((pb && pb.unc && pb.unc[k]) || {}).at !== x.at);
/* an undo that would take back (or bring back) a doctor's share of closed healings on a day of the closed accounting period: that day's invoice stays as it is, so the share
   record must stay with it — else the healings closed again are paid a second time. Refused, as every other correction of such a day (correctClosedHealings). '' = may go on */
async function closedUncoveryUndoError(db, u) {
  const R = await loadPlanUncoverRecords(db, u.plan), has = r => R.some(x => x.tooth === r.tooth && x.life === r.life), days = new Set(); /* only what the undo really moves (buildUndoOps) */
  if (u.unr) { (u.unr.del || []).filter(has).forEach(r => days.add(r.day)); (u.unr.add || []).filter(r => !has(r)).forEach(r => days.add(r.day)); }
  if (u.pros !== undefined && u.pros !== null) { const o = await getRow(db, u.plan); for (const [k, x] of listMarksAfterSnapshot(o && parseJsonOr(o.pros, null), u.pros ? parseJsonOr(u.pros, null) : null)) R.filter(r => r.tooth === k && String(r.at || '') >= x.at).forEach(r => days.add(r.day)); }
  for (const day of days) if (await isDayInClosedPeriod(db, day)) return 'سهم پزشک این آنکاوری (' + formatJalaliDateOrText(day) + ') در دوره‌ی بسته‌ی حسابداری ثبت شده است؛ با حسابدار هماهنگ کنید. چیزی عوض نشد.';
  return ''; }
/* the statements that put back what a snapshot diff (diffPatientSnapshots) recorded; at = when the change was made */
async function buildUndoOps(db, u, by, at) {
  const ops = [];
  for (const id of u.newTasks || []) ops.push(db.prepare('DELETE FROM tasks WHERE id=?').bind(id));
  for (const id of u.newAppts || []) ops.push(db.prepare('DELETE FROM appts WHERE id=?').bind(id));
  for (const id in u.tasks || {}) ops.push(db.prepare('UPDATE tasks SET done=?, doneAt=? WHERE id=?').bind(u.tasks[id][0], u.tasks[id][1] || '', id));
  for (const id in u.appts || {}) ops.push(db.prepare('UPDATE appts SET st=? WHERE id=?').bind(u.appts[id], id));
  for (const id in u.labs || {}) ops.push(db.prepare('UPDATE labs SET st=?, upd=? WHERE id=?').bind(u.labs[id], nowIso(), id));
  for (const id in u.labd || {}) ops.push(db.prepare('UPDATE labs SET data=? WHERE id=?').bind(u.labd[id], id));
  if (typeof u.held === 'string' && ((await kvGet(db, 'm53impr:' + u.plan)) || '') === u.held1) ops.push(u.held ? kvSet(db, 'm53impr:' + u.plan, u.held) : db.prepare('DELETE FROM kv WHERE k=?').bind('m53impr:' + u.plan));
  if (u.unr) { await initUncoverShareRecords(db); (u.unr.del || []).forEach(r => { ops.uncDay = r.day; ops.push(db.prepare('DELETE FROM unc_rec WHERE plan=? AND tooth=? AND life=?').bind(u.plan, r.tooth, r.life)); });
    (u.unr.add || []).forEach(r => { ops.uncDay = r.day; ops.push(db.prepare('INSERT OR IGNORE INTO unc_rec (plan, tooth, life, day, by, src, at, svc) VALUES (?,?,?,?,?,?,?,?)').bind(u.plan, r.tooth, r.life, r.day, r.by || '', r.src || 'unc', r.at || '', r.svc || '')); }); }
  if (u.pros !== undefined && u.pros !== null) { const o = await getRow(db, u.plan); const cur = o ? parseJsonOr(o.pros, null) : null, pb = u.pros ? parseJsonOr(u.pros, null) : null;
    for (const [k, x] of listMarksAfterSnapshot(cur, pb)) {
      await initUncoverShareRecords(db); ops.uncDay = tehranDay(x.at); ops.push(db.prepare('DELETE FROM unc_rec WHERE plan=? AND tooth=? AND at>=?').bind(u.plan, k, x.at)); }
    if (pb && o) { pb.log = ((cur && cur.log) || []).concat([{ k: pb.stage, at: nowIso(), by: trimToLength(by, 60), note: 'برگردانده شد' }]).slice(-80); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pb), u.plan)); }
    else if (!pb && o) ops.push(db.prepare('UPDATE plans SET pros=NULL WHERE id=?').bind(u.plan)); }
  else if (u.stage !== undefined && u.stage !== null) { const o = await getRow(db, u.plan); const pr = o ? parseJsonOr(o.pros, null) : null; if (pr) { pr.log = (pr.log || []).filter(x => !(x.k === pr.stage && Date.parse(x.at) >= Date.parse(at) - 5000)); pr.stage = u.stage; pr.at = nowIso(); pr.log.push({ k: u.stage, at: pr.at, by: trimToLength(by, 60), note: 'برگردانده شد' }); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), u.plan)); } }
  if (typeof u.q === 'string' && u.q) { /* audit2 #15: queue, surgAt and surg.fx7back / surg.finished as they were */
    const [q, sat, back, fin] = parseJsonOr(u.q, []) || [], o = await getRow(db, u.plan);
    const cq = o ? (() => { const g = parseJsonOr(o.surg, null) || {}; return JSON.stringify([o.queue || '', o.surgAt || '', g.fx7back === undefined ? null : g.fx7back, g.finished === undefined ? null : g.finished]); })() : '';
    if (o && typeof q === 'string' && (typeof u.q1 !== 'string' || cq === u.q1)) { /* audit2 review: not over a later change of the place */
      const sg0 = parseJsonOr(o.surg, null), sg = sg0 || {}; if (back === null) delete sg.fx7back; else sg.fx7back = back; if (fin === null) delete sg.finished; else sg.finished = fin;
      ops.push(db.prepare('UPDATE plans SET queue=?, surgAt=?, surg=? WHERE id=?').bind(q, sat || '', !sg0 && !Object.keys(sg).length ? o.surg : JSON.stringify(sg), u.plan)); } } /* no surg data before: kept as it was (NULL stays NULL) */
  return ops;
}

/* history: only the newest change of a patient can be undone */
async function getNewestPatientEvent(db, plan) { return db.prepare(`SELECT id FROM events WHERE plan=? AND undone=0 AND kind<>'evUndo' ORDER BY at DESC, rowid DESC LIMIT 1`).bind(plan).first(); }
