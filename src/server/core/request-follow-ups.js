/* before and after every request: the state it starts from, and the follow-ups of an action that succeeded */
async function captureStateBeforeRequest(req, env) {
  const db = env.DB, a = req && req.action;
  if (a === 'fxFile' && req.op !== 'next') { const o = await getRow(db, String(req.id || '')); return { kv: parseDigits(await kvGet(db, 'xl:fileno')), old: o ? String(((parseJsonOr(o.data, {}) || {}).h || {}).file || '') : '' }; }
  if (a === 'apptSet' && req.aid) return { ap: await db.prepare('SELECT id, plan, kind, task, day FROM appts WHERE id=?').bind(String(req.aid)).first() };
  return null;
}
/* after a request that succeeded: the follow-ups of its action (used approval, booking tasks, file counter). Its writes carry the recorder too (wrapDbWithAuthorStamp) */
async function runRequestFollowUps(out, req, env, b) {
  try {
    if (!out || typeof out !== 'object' || out.ok === false) return out;
    const db = wrapDbWithAuthorStamp(env.DB, req), a = req.action;
    if (typeof req._fx4ok === 'string' && /^fx4ok:.+:(surg|dis|deliv)$/.test(req._fx4ok)) await db.prepare('DELETE FROM kv WHERE k=?').bind(req._fx4ok).run(); /* the reception approval is used only when the step really happened */
    if (a === 'apptSet' && b && b.ap) {
      const ap = b.ap, t = ap.task ? await db.prepare('SELECT id, kind FROM tasks WHERE id=?').bind(ap.task).first() : null;
      if (t && t.kind === 'book') { const o = ap.plan ? await getRow(db, ap.plan) : null;
        const came = () => ((parseJsonOr(o.surg, null) || {}).sessions || []).some(x => x && !x.arc && (tehranDay(x.at) || '') >= String(ap.day || '')); /* operated on the day of this appointment or later */
        if (req.st === 'set' || (o && !(req.st === 'noshow' && o.queue !== 'surgery' && !came()) && (Number(o.surgN) > 0 || ['surgery', 'surgdone', 'surgpart'].includes(o.queue || '')) && !(['surgdone', 'surgpart'].includes(o.queue || '') && ['noshow', 'cancel'].includes(req.st)) /* audit2 #24: an operated / partly operated patient keeps the booking task of a missed visit */)) await db.prepare('UPDATE tasks SET done=1, doneAt=? WHERE id=?').bind(nowIso(), t.id).run(); }
      if (ap.plan) await closeFinishedTasks(db, ap.plan);
    }
    if (['sendDoc', 'prosSess', 'prosSet', 'prosAct', 'labNew', 'apptSave'].includes(a)) { const pid = String(req.id || req.plan || (req.appt && req.appt.plan) || ''); if (pid) await closeFinishedTasks(db, pid); }
    if (a === 'surgSave' && req.finish) { const id = String(req.id || ''); /* a surgery booked for another day is not needed — but the re-implant visit of a removed implant that still waits is,
        and so is one booked after the surgery ended (the same save sent again later) */
      const o = await getRow(db, id), wait = listFailuresAwaitingReimplant((o && parseJsonOr(o.pros, null)) || {}).length ? " AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.id=appts.task AND t.kind='book' AND t.info='reimp')" : '', end = String((parseJsonOr(o && o.surg, null) || {}).finishedAt || '9');
      await db.batch([db.prepare(`UPDATE appts SET st='cancel' WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft') AND COALESCE(created,'')<=?${wait}`).bind(id, tehranDay(), end), db.prepare(`UPDATE tasks SET done=1, doneAt=? WHERE plan=? AND kind='book' AND done=0 AND COALESCE(info,'') NOT IN ('cont','reimp') AND COALESCE(created,'')<=?`).bind(nowIso(), id, end), bumpQueueVersion(db)]);
      if (wait) await restoreReimplantBooking(db, id, (req.session || {}).by); }
    if (a === 'queueDelete' && req.id && !(await getRow(db, String(req.id)))) { await initNotesTable(db); await db.batch([db.prepare('DELETE FROM files WHERE plan=?').bind(String(req.id)), db.prepare('DELETE FROM fx_note WHERE plan=?').bind(String(req.id))]); }
    if (a === 'fxFile' && b && out.file) { /* a mistyped big number does not keep the counter up after it is corrected */
      const f = String(out.file), old = b.old || '';
      if (/^\d{1,7}$/.test(f) && Number(f) > b.kv) await kvSet(db, 'fx5:fileno:prev:' + f, String(b.kv)).run();
      if (old && old !== f && /^\d{1,7}$/.test(old) && Number(old) === b.kv) { const prev = parseDigits(await kvGet(db, 'fx5:fileno:prev:' + old));
        const { results } = await db.prepare("SELECT json_extract(data,'$.h.file') f FROM plans WHERE json_valid(data)").all(); let m = prev; results.forEach(r => { const n = parseDigits(r.f); if (n > m && n < 10000000) m = n; });
        if (m && m < b.kv) await kvSet(db, 'xl:fileno', String(m)).run(); }
    }
  } catch (e) { console.error('fx5After', e && e.message); }
  return out;
}
