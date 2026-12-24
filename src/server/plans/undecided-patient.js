/* the patient who has not decided yet, who declines for good («انصراف») or comes back */
/* consultation outcome «سایر» (req.out 'other'): the typed text is required; reception's follow-ups (fol1 / fol4) carry «سایر: <text>» */
async function markPatientUndecided(db, req) {
  const other = req.out === 'other';
  if (other && !trimToLength(req.note, 500)) return { ok: false, error: 'متن «سایر» را بنویسید.' };
  const r0 = await savePlan(db, req.record);
  if (!r0.ok) return r0;
  const o = await getRow(db, r0.id);
  const reason = other ? 'سایر' : trimToLength(req.reason, 40), note = trimToLength(req.note, 500), now = nowIso(), info = other ? 'سایر: ' + note : reason;
  const lost = Object.assign(parseJsonOr(o.lost, {}) || {}, { r: reason, note, at: now, by: trimToLength(req.by, 60) }); if (other) lost.o = 'other'; else delete lost.o;
  const ops = [db.prepare(`UPDATE plans SET queue='undecided', lost=? WHERE id=?`).bind(JSON.stringify(lost), o.id), closeTasks(db, o.id, ['fol1', 'fol4', 'fol3'], 'جایگزین شد'),
    taskIns(db, o, 'fol1', addDays(7), info), taskIns(db, o, 'fol4', addDays(28), info), bumpQueueVersion(db)];
  await db.batch(ops);
  /* no surgery booking stays open; its failure is only logged */
  if (o.id) { try { await cancelUndecidedSurgeryBookings(db, o.id); } catch (e) { console.error('fx7a undecided', e && e.message); } }
  return { ok: true, id: o.id };
}
async function bookLost(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (!['', 'done'].includes(o.queue || '')) return { ok: false, error: 'این بیمار در کارتابل است؛ از آنجا تعیین تکلیف کنید.' };
  const lost = parseJsonOr(o.lost, {}) || {}; lost.closed = nowIso(); lost.cr = 'نوبت جراحی نگرفت'; lost.by = trimToLength(req.by, 60);
  lost.ca = (await db.prepare(`SELECT id FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft')`).bind(o.id, tehranDay()).all()).results.map(x => x.id);
  await db.batch([db.prepare(`UPDATE plans SET queue='lost', lost=? WHERE id=? AND (queue IS NULL OR queue IN ('','done'))`).bind(JSON.stringify(lost), o.id), closeTasks(db, o.id, ['book'], 'انصراف؛ نوبت نگرفت'), db.prepare(`UPDATE appts SET st='cancel' WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft')`).bind(o.id, tehranDay()), bumpQueueVersion(db)]);
  /* past surgery appointments too; A7b prosthesis-only patient: impression task and prosthesis row closed (bookUndo brings them back); failures only logged */
  try { const o2 = await getRow(db, req.id); if (!o2 || o2.queue !== 'lost') return { ok: true };
    const lost2 = parseJsonOr(o2.lost, {}) || {}; const past = await cancelOpenSurgeryAppointments(db, o2.id, tehranDay());
    if (past.length) lost2.ca = (Array.isArray(lost2.ca) ? lost2.ca : []).concat(past).slice(0, 20);
    const tk = (await db.prepare(`SELECT id FROM tasks WHERE plan=? AND done=0 AND kind IN ('impr','reno','labready','uncover')`).bind(o2.id).all()).results.map(x => x.id);
    const tN = nowIso(); /* audit2 G1 review: one time for the closed tasks and the pause, so that coming back (doneAt >= pause.at) always opens them again */
    const ops = tk.map(x => db.prepare(`UPDATE tasks SET done=1, doneAt=?, note='انصراف؛ نوبت نگرفت' WHERE id=?`).bind(tN, x));
    if (tk.length) lost2.f7t = tk.slice(0, 40);
    const pr = parseJsonOr(o2.pros, null);
    if (pr && isProsthesisOnly(o2) && !['done', 'pause'].includes(pr.stage)) { lost2.f7p = o2.pros; const now = tN; pr.prev = pr.stage; pr.pause = { at: now, by: trimToLength(req.by, 60), stop: now, stopBy: trimToLength(req.by, 60), note: 'انصراف بیمار «فقط پروتز»' }; pr.stage = 'pause'; pr.at = now; (pr.log = pr.log || []).push({ k: 'pause', at: now, by: trimToLength(req.by, 60) || 'منشی', note: 'بیمار «فقط پروتز» انصراف داد؛ درمان پروتز ادامه نمی‌یابد' }); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o2.id)); }
    ops.push(db.prepare('UPDATE plans SET lost=? WHERE id=?').bind(JSON.stringify(lost2), o2.id), bumpQueueVersion(db));
    await db.batch(ops);
  } catch (e) { console.error('fx7a bookLost', e && e.message); }
  return { ok: true };
}
async function bookUndo(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const lost = parseJsonOr(o.lost, {}) || {};
  if (o.queue !== 'lost' || lost.cr !== 'نوبت جراحی نگرفت' || !lost.closed || Date.now() - Date.parse(lost.closed) > 864e5) return { ok: false, error: 'این انصراف دیگر قابل برگرداندن نیست.' };
  const l0 = parseJsonOr(o.lost, {}) || {}; /* fix7a: the lost record as it was before the undo (f7t / f7p) */
  const ca = Array.isArray(lost.ca) ? lost.ca.slice(0, 20) : []; delete lost.closed; delete lost.cr; delete lost.ca;
  await db.batch([...ca.map(x => db.prepare(`UPDATE appts SET st='set' WHERE id=? AND st='cancel'`).bind(String(x))), db.prepare(`UPDATE plans SET queue='done', lost=? WHERE id=? AND queue='lost'`).bind(Object.keys(lost).length ? JSON.stringify(lost) : null, o.id), db.prepare(`UPDATE tasks SET done=0, doneAt='', note='' WHERE plan=? AND kind='book' AND note='انصراف؛ نوبت نگرفت'`).bind(o.id), bumpQueueVersion(db)]);
  /* tasks and the prosthesis row closed by bookLost come back; failures only logged */
  try { const ops = [];
    (Array.isArray(l0.f7t) ? l0.f7t : []).slice(0, 40).forEach(x => ops.push(db.prepare(`UPDATE tasks SET done=0, doneAt='', note='' WHERE id=? AND plan=? AND note='انصراف؛ نوبت نگرفت'`).bind(String(x), o.id)));
    if (l0.f7p) ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(String(l0.f7p), o.id));
    const o1 = await getRow(db, o.id), l1 = o1 ? (parseJsonOr(o1.lost, {}) || {}) : {}; delete l1.f7t; delete l1.f7p;
    ops.push(db.prepare('UPDATE plans SET lost=? WHERE id=?').bind(Object.keys(l1).length ? JSON.stringify(l1) : null, o.id), bumpQueueVersion(db)); await db.batch(ops);
  } catch (e) { console.error('fx7a bookUndo', e && e.message); }
  return { ok: true };
}
async function applyUndecidedDecision(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.queue !== 'undecided') return { ok: false, error: 'این بیمار دیگر در فهرست «تصمیم نگرفت» نیست؛ صفحه را تازه کنید.' };
  const lost = parseJsonOr(o.lost, {}) || {};
  if (req.to === 'back') {
    const tdx = tehranDay(), hasB = await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(o.id).first();
    await db.batch([db.prepare(`UPDATE plans SET queue='done', doneAt=?, doneDay=? WHERE id=?`).bind(nowIso(), tdx, o.id), closeTasks(db, o.id, ['fol1', 'fol4', 'fol3'], 'بیمار تلفنی پذیرفت'), ...(hasB ? [] : [taskIns(db, o, 'book', tdx, 'نوبت جراحی (بیمار تلفنی پذیرفت)')]), bumpQueueVersion(db)]);
    return { ok: true };
  }
  if (req.to === 'lost') {
    lost.closed = nowIso(); lost.cr = trimToLength(req.reason, 40) || lost.r || ''; lost.cnote = trimToLength(req.note, 500);
    await db.batch([db.prepare(`UPDATE plans SET queue='lost', lost=? WHERE id=?`).bind(JSON.stringify(lost), o.id), closeTasks(db, o.id, ['fol1', 'fol4', 'fol3'], 'انصراف قطعی'), bumpQueueVersion(db)]);
    return { ok: true };
  }
  return { ok: false, error: 'عملیات نامعتبر' };
}

/* a treated patient is not «undecided»: that would take the debt out of every list */
/* refused for a patient whose treatment started and for a confirmed and signed plan */
async function checkUndecidedAllowed(db, req) {
  const id = req.record && req.record.id; if (!id) return null;
  { const o = await getRow(db, String(id)); if (o && isTreatmentStarted(o)) return { ok: false, error: 'این بیمار درمان را شروع کرده است؛ «بیمار مردد است» برای او ممکن نیست. برای درمان تازه طرح جدید بسازید.' }; }
  const o = await getRow(db, String(id)); if (!o) return null;
  if (o.status === 'confirmed' || (o.status === 'modified' && !(parseJsonOr(o.data, {}) || {}).fx4chg)) return { ok: false, error: 'طرح این بیمار تأیید و امضا شده است؛ «بیمار مردد است» برای او ممکن نیست. اگر منصرف شده، از صف نوبت‌دهی «انصراف داد» را بزنید.' };
  return null;
}
