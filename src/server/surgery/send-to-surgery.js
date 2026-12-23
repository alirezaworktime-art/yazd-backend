/* sends a patient to the surgery cartable and remembers where he came from (surg.fx7back). Each part reads the row again by itself. */
async function toSurgery(db, id) {
  /* fix7b: where the patient is now, and today's surgery appointments */
  const o0 = await getRow(db, id), pq = o0 ? (o0.queue || '') : null, sg0 = o0 ? (parseJsonOr(o0.surg, null) || {}) : {};
  const ap = o0 ? (await db.prepare("SELECT id FROM appts WHERE plan=? AND day=? AND st='set' AND kind IN ('surg','tooth','soft')").bind(o0.id, tehranDay()).all()).results.map(x => x.id) : [];
  /* fix7a A7a: a prosthesis-only patient is never referred to surgery */
  const o7 = await getRow(db, id);
  if (o7 && isProsthesisOnly(o7) && o7.queue !== 'surgery') return { ok: false, error: 'این بیمار «فقط پروتز» است (ایمپلنت جای دیگر کاشته شده)؛ ارجاع به جراحی ندارد. برای کار پروتز از «ارجاع به پزشک…» قالب‌گیری یا مرحله‌ی پروتز را بزنید.' };
  /* the base */
  const o = await getRow(db, id);
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.queue === 'lost') return { ok: false, error: 'بیمار انصراف داده است' };
  if (o.status !== 'confirmed' && o.status !== 'modified') return { ok: false, error: 'فقط طرح درمانِ تأییدشده به جراحی فرستاده می‌شود.' };
  if (o.queue !== 'surgery') { /* a patient who is already in the surgery room is left as is */
    if (!o.sign) return { ok: false, error: 'رضایت‌نامه‌ی این بیمار امضا نشده؛ اول مشاور امضا بگیرد.' };
    if (!['', 'done', 'surgdone', 'surgpart'].includes(o.queue || '')) return { ok: false, error: 'این بیمار هنوز در کارتابل پزشک طرح درمان یا مشاور است.' };
    const sg = parseJsonOr(o.surg, null) || { sessions: [] };
    sg.finished = false;
    await db.batch([db.prepare(`UPDATE plans SET queue='surgery', surgAt=?, surg=? WHERE id=? AND COALESCE(queue,'')=?`).bind(nowIso(), JSON.stringify(sg), o.id, o.queue || ''), db.prepare(`UPDATE tasks SET done=1, doneAt=? WHERE plan=? AND kind='book' AND done=0`).bind(nowIso(), o.id),
      db.prepare(`UPDATE appts SET st='done' WHERE plan=? AND day=? AND st='set' AND kind IN ('surg','tooth','soft')`).bind(o.id, tehranDay()), bumpQueueVersion(db)]);
  }
  /* fix7b: remember where the patient came from when sent to the surgeon */
  if (o0 && pq !== 'surgery') {
    const back = { q: pq, fin: !!sg0.finished, at: nowIso(), ap: ap.slice(0, 20) };
    await db.prepare("UPDATE plans SET surg=json_set(CASE WHEN json_valid(surg) THEN surg ELSE '{}' END,'$.fx7back',json(?)) WHERE id=? AND queue='surgery'").bind(JSON.stringify(back), o0.id).run();
  }
  return { ok: true };
}

/* R1 / A1 / A4: remember where the patient came from when sent to the surgeon */
/* cancelSurgeryToday (the fix7b version, the only one that ever ran) is defined once in finance/054 */
/* A7: the approximate uncovering date follows the surgeon's 3 / 4 months — now inside cov_ready (014-surgery-day.js) */
/* A3: a prosthesis record without a stage (uncovering recorded before the last session) does not stop the prosthesis start */
async function stashUnstartedProsthesis(db, o) { const p = o && o.pros ? parseJsonOr(o.pros, null) : null; if (!o || !o.pros || (p && p.stage)) return null; await db.prepare('UPDATE plans SET pros=NULL WHERE id=?').bind(o.id).run(); return p || {}; }
async function restoreStashedProsthesis(db, id, stash, ok) {
  const o = await getRow(db, id); const p = o && o.pros ? parseJsonOr(o.pros, null) : null;
  if (ok && p && p.stage) { if (stash.unc) p.unc = Object.assign({}, stash.unc, p.unc || {}); p.log = (Array.isArray(stash.log) ? stash.log : []).concat(p.log || []).slice(-80); await db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(p), id).run(); }
  else if (!p) await db.prepare('UPDATE plans SET pros=? WHERE id=? AND pros IS NULL').bind(JSON.stringify(stash), id).run();
}
