/* ---- fix7a (owner, 2026-11-04): patient journey, admission → consultant outcome → surgery booking (review rv1 A1–A13, walker W3/W10; decisions R3 R4 R5 R8).
   Wrappers only (no edits of older lines): queue, bookLost, bookUndo, undecided, undecidedSet, checkUndecidedAllowed, queueReopen, toSurgery, findPaymentGateStep,
   confirm, describePatientEvent, routeEarlyActions (new actions markPatientLeft / returnPlanToDoctor / saveMissingPatientName + online-form claim). ---- */
const SURGERY_BOOKING_KINDS = ['surg', 'tooth', 'soft'];
const DOCTOR_CONSULTANT_QUEUES = ['waiting', 'reviewing', 'consult', 'consulting'];
const isPlanConfirmed = o => !!o && (o.status === 'confirmed' || o.status === 'modified');
const isProsthesisOnly = o => { try { return !!((parseJsonOr(o.data, {}) || {}).h || {}).pOnly; } catch (e) { return false; } };
/* R5: a surgery booking only makes sense for a confirmed, active patient */
function getSurgeryBookingBlock(o) {
  if (!o) return 'gone';
  const q = o.queue || '';
  if (q === 'lost') return 'lost';
  if (q === 'undecided') return 'undecided';
  if (q === 'surgery' || q === 'surgdone') return 'surgery';
  if (!isPlanConfirmed(o)) return 'unconfirmed';
  if (isProsthesisOnly(o)) return 'ponly';
  return '';
}
const SURGERY_BOOKING_BLOCK_TEXT = { lost: 'این بیمار انصراف داده است (بایگانی).', undecided: 'این بیمار هنوز تصمیم نگرفته است (پیگیری مردد).', unconfirmed: 'طرح درمان این بیمار هنوز تأیید نشده است.', ponly: 'این بیمار «فقط پروتز» است و جراحی ندارد.', surgery: 'این بیمار همین حالا در جراحی است یا جراحی‌اش انجام شده است.' };
async function cancelOpenSurgeryAppointments(db, planId, from) { /* every still-open surgery appointment (past ones too: A4/A11) */
  const r = await db.prepare(`SELECT id FROM appts WHERE plan=? AND st='set' AND kind IN ('surg','tooth','soft')${from ? ' AND day<?' : ''}`).bind(...(from ? [planId, from] : [planId])).all();
  const ids = r.results.map(x => x.id);
  if (ids.length) await db.batch(ids.map(id => db.prepare(`UPDATE appts SET st='cancel' WHERE id=? AND st='set'`).bind(id)));
  return ids;
}
async function logAutomaticEvent(db, plan, role, title, detail) {
  await db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), plan, nowIso(), 'خودکار', role || '', 'fx7a', 'plan', trimToLength(title, 200), trimToLength(detail || '', 500)).run();
}
/* R3 / A1: «جراحی امروز» (consultant, no time) that did not happen → the next day an automatic booking task «جراحی امروز انجام نشد» */
async function processMissedSameDaySurgeries(db) {
  const td = tehranDay();
  const r = await db.prepare(`SELECT a.id, a.plan, a.day, a.phone, p.queue, p.status FROM appts a JOIN plans p ON p.id=a.plan WHERE a.kind='surg' AND a.st='set' AND a.time='' AND a.note='جراحی خارج نوبت' AND a.day<? AND a.day>=?`).bind(td, addDays(-60)).all();
  if (!r.results.length) return;
  for (const a of r.results) {
    const o = await getRow(db, a.plan); if (!o) continue;
    const q = o.queue || '';
    if (q === 'surgery' || q === 'surgdone' || q === 'surgpart') { await db.prepare(`UPDATE appts SET st='done' WHERE id=? AND st='set'`).bind(a.id).run(); continue; }
    const ok = (q === '' || q === 'done') && isPlanConfirmed(o) && !isProsthesisOnly(o);
    const ops = [db.prepare(`UPDATE appts SET st=? WHERE id=? AND st='set'`).bind(ok ? 'noshow' : 'cancel', a.id)];
    if (ok && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(o.id).first())) ops.push(taskIns(db, o, 'book', td, 'tnd', a.phone || undefined));
    ops.push(bumpQueueVersion(db)); await db.batch(ops);
    if (ok) await logAutomaticEvent(db, o.id, '', 'جراحی امروز انجام نشد', 'روز ' + a.day + ' «جراحی امروز» داشت ولی به جراح ارجاع نشد؛ کار نوبت‌دهی جراحی برای پذیرش ساخته شد.');
  }
}
/* A9: «فکر می‌کند» only for a plan the patient has not signed (or a changed plan waiting for a new signature) */
/* undecided (consultant) and «بیمار رفت»: no surgery booking stays open (W10) */
async function cancelUndecidedSurgeryBookings(db, id, lost) {
  const ca = await cancelOpenSurgeryAppointments(db, id, '');
  await db.batch([closeTasks(db, id, lost ? ['book', 'reno', 'impr', 'labready', 'uncover'] : ['book'], lost ? 'انصراف قطعی' : 'بیمار مردد شد'), bumpQueueVersion(db)]);
  return ca;
}
/* A11: reopening for the plan doctor also closes past still-open surgery appointments */
/* A7a: a prosthesis-only patient is never referred to surgery */
/* A12: the payment question is not asked when the referral itself is impossible (lost, prosthesis-only, not confirmed, still in a cartable) */
/* A13: confirming the same plan twice (two tabs, double tap) is not an «edit» */
/* R4: reception «بیمار رفت» — a patient in the plan doctor's or the consultant's cartable becomes undecided with a phone follow-up tomorrow */
async function markPatientLeft(db, req, role) {
  if (role !== 'staff' && role !== 'consultant') return { ok: false, error: 'این کار با ورود منشی است.' };
  const o = await getRow(db, trimToLength(req.id, 60)); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const q = o.queue || '';
  if (!DOCTOR_CONSULTANT_QUEUES.includes(q)) return { ok: false, error: 'این بیمار دیگر در کارتابل پزشک یا مشاور نیست؛ صفحه را تازه کنید.' };
  const now = nowIso(), note = trimToLength(req.note, 500), by = trimToLength(req.by, 60);
  const lost = Object.assign(parseJsonOr(o.lost, {}) || {}, { r: 'بیمار رفت', note, at: now, by, left: q });
  const r = await db.prepare(`UPDATE plans SET queue='undecided', lost=? WHERE id=? AND queue=?`).bind(JSON.stringify(lost), o.id, q).run();
  if (!r.meta.changes) return { ok: false, error: 'وضعیت این بیمار همین حالا عوض شد؛ صفحه را تازه کنید.' };
  await db.batch([closeTasks(db, o.id, ['fol1', 'fol4', 'fol3'], 'جایگزین شد'), taskIns(db, o, 'fol1', addDays(1), 'بیمار رفت'), taskIns(db, o, 'fol4', addDays(28), 'بیمار رفت'), bumpQueueVersion(db)]);
  await cancelUndecidedSurgeryBookings(db, o.id);
  return { ok: true, id: o.id, from: q };
}
/* R8: consultant «برگشت به پزشک طرح درمان» with a required note */
async function returnPlanToDoctor(db, req, role) {
  if (role !== 'consultant') return { ok: false, error: 'این کار با ورود مشاور است.' };
  const note = trimToLength(req.note, 500).trim(); if (note.length < 3) return { ok: false, error: 'توضیح برای پزشک طرح درمان را بنویسید.' };
  const o = await getRow(db, trimToLength(req.id, 60)); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (!['consult', 'consulting'].includes(o.queue || '')) return { ok: false, error: 'این بیمار در کارتابل مشاور نیست؛ صفحه را تازه کنید.' };
  const now = nowIso(), back = { note, at: now, by: trimToLength(req.by, 60) || 'مشاور' };
  const r = await db.prepare(`UPDATE plans SET queue='waiting', queuedAt=?, updatedAt=?, data=json_set(json_set(data,'$.fx7back',json(?)),'$.updatedAt',?) WHERE id=? AND queue IN ('consult','consulting') AND json_valid(data)`).bind(now, now, JSON.stringify(back), now, o.id).run();
  if (!r.meta.changes) return { ok: false, error: 'وضعیت این بیمار همین حالا عوض شد؛ صفحه را تازه کنید.' };
  await bumpQueueVersion(db).run();
  return { ok: true, id: o.id };
}
/* nameless patients: the name is written into the file before a booking */
async function saveMissingPatientName(db, req, role) {
  if (role !== 'staff' && role !== 'consultant') return { ok: false, error: 'ثبت نام بیمار با ورود منشی یا مشاور است.' };
  const name = trimToLength(String(req.name || '').trim(), 200); if (name.length < 2) return { ok: false, error: 'نام بیمار را بنویسید.' };
  const o = await getRow(db, trimToLength(req.id, 60)); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.name) return { ok: true, id: o.id, name: o.name, same: 1 };
  const r = await db.prepare(`UPDATE plans SET name=?, data=json_set(data,'$.h.name',?) WHERE id=? AND COALESCE(name,'')='' AND json_valid(data)`).bind(name, name, o.id).run();
  if (!r.meta.changes) { const o2 = await getRow(db, o.id); return { ok: true, id: o.id, name: (o2 && o2.name) || name }; }
  await db.batch([db.prepare(`UPDATE tasks SET name=? WHERE plan=? AND COALESCE(name,'')=''`).bind(name, o.id), db.prepare(`UPDATE appts SET name=? WHERE plan=? AND COALESCE(name,'')=''`).bind(name, o.id), bumpQueueVersion(db)]);
  return { ok: true, id: o.id, name };
}
/* A8: one filled online form = one file (atomic claim before queueAdd) */
async function claimOnlineIntake(db, req) {
  const tok = String(req.intake || ''); if (!tok) return null;
  if (!req.id) req.id = uuid();
  const id = trimToLength(req.id, 60);
  const c = await db.prepare(`UPDATE intake SET plan=? WHERE tok=? AND st='filled' AND COALESCE(plan,'')=''`).bind(id, tok).run();
  if (c.meta.changes) return null;
  const r = await db.prepare('SELECT st, plan FROM intake WHERE tok=?').bind(tok).first();
  if (r && r.plan === id) return null; /* the same receptionist's retry */
  if (!r) return { ok: false, error: 'این فرم آنلاین پیدا نشد؛ صفحه را تازه کنید.' };
  if (r.st === 'new') return { ok: false, error: 'بیمار هنوز این فرم را نفرستاده است.' };
  if (r.plan && (await getRow(db, r.plan))) return { ok: false, error: 'این فرم را همکارتان همین حالا پذیرش کرد؛ بیمار در صف هست.', id: r.plan };
  return { ok: false, error: 'این فرم حذف یا بسته شده است؛ صفحه را تازه کنید.' };
}


