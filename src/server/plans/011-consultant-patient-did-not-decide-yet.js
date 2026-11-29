/* ---- consultant: patient did not decide yet ---- */
async function undecided(db, req) {
  const r0 = await save(db, req.record);
  if (!r0.ok) return r0;
  const o = await getRow(db, r0.id);
  const reason = tcut(req.reason, 40), note = tcut(req.note, 500), now = nowIso();
  const lost = Object.assign(parse(o.lost, {}) || {}, { r: reason, note, at: now, by: tcut(req.by, 60) });
  const ops = [db.prepare(`UPDATE plans SET queue='undecided', lost=? WHERE id=?`).bind(JSON.stringify(lost), o.id), closeTasks(db, o.id, ['fol1', 'fol4', 'fol3'], 'جایگزین شد'),
    taskIns(db, o, 'fol1', addDays(7), reason), taskIns(db, o, 'fol4', addDays(28), reason), bump(db)];
  await db.batch(ops);
  return { ok: true, id: o.id };
}
async function bookLost(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (!['', 'done'].includes(o.queue || '')) return { ok: false, error: 'این بیمار در کارتابل است؛ از آنجا تعیین تکلیف کنید.' };
  const lost = parse(o.lost, {}) || {}; lost.closed = nowIso(); lost.cr = 'نوبت جراحی نگرفت'; lost.by = tcut(req.by, 60);
  lost.ca = (await db.prepare(`SELECT id FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft')`).bind(o.id, tehranDay()).all()).results.map(x => x.id);
  await db.batch([db.prepare(`UPDATE plans SET queue='lost', lost=? WHERE id=? AND (queue IS NULL OR queue IN ('','done'))`).bind(JSON.stringify(lost), o.id), closeTasks(db, o.id, ['book'], 'انصراف؛ نوبت نگرفت'), db.prepare(`UPDATE appts SET st='cancel' WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft')`).bind(o.id, tehranDay()), bump(db)]);
  return { ok: true };
}
async function bookUndo(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const lost = parse(o.lost, {}) || {};
  if (o.queue !== 'lost' || lost.cr !== 'نوبت جراحی نگرفت' || !lost.closed || Date.now() - Date.parse(lost.closed) > 864e5) return { ok: false, error: 'این انصراف دیگر قابل برگرداندن نیست.' };
  const ca = Array.isArray(lost.ca) ? lost.ca.slice(0, 20) : []; delete lost.closed; delete lost.cr; delete lost.ca;
  await db.batch([...ca.map(x => db.prepare(`UPDATE appts SET st='set' WHERE id=? AND st='cancel'`).bind(String(x))), db.prepare(`UPDATE plans SET queue='done', lost=? WHERE id=? AND queue='lost'`).bind(Object.keys(lost).length ? JSON.stringify(lost) : null, o.id), db.prepare(`UPDATE tasks SET done=0, doneAt='', note='' WHERE plan=? AND kind='book' AND note='انصراف؛ نوبت نگرفت'`).bind(o.id), bump(db)]);
  return { ok: true };
}
async function undecidedSet0(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.queue !== 'undecided') return { ok: false, error: 'این بیمار دیگر در فهرست «تصمیم نگرفت» نیست؛ صفحه را تازه کنید.' };
  const lost = parse(o.lost, {}) || {};
  if (req.to === 'back') {
    const tdx = tehranDay(), hasB = await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0`).bind(o.id).first();
    await db.batch([db.prepare(`UPDATE plans SET queue='done', doneAt=?, doneDay=? WHERE id=?`).bind(nowIso(), tdx, o.id), closeTasks(db, o.id, ['fol1', 'fol4', 'fol3'], 'بیمار تلفنی پذیرفت'), ...(hasB ? [] : [taskIns(db, o, 'book', tdx, 'نوبت جراحی (بیمار تلفنی پذیرفت)')]), bump(db)]);
    return { ok: true };
  }
  if (req.to === 'lost') {
    lost.closed = nowIso(); lost.cr = tcut(req.reason, 40) || lost.r || ''; lost.cnote = tcut(req.note, 500);
    await db.batch([db.prepare(`UPDATE plans SET queue='lost', lost=? WHERE id=?`).bind(JSON.stringify(lost), o.id), closeTasks(db, o.id, ['fol1', 'fol4', 'fol3'], 'انصراف قطعی'), bump(db)]);
    return { ok: true };
  }
  return { ok: false, error: 'عملیات نامعتبر' };
}

