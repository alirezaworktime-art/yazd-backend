/* the automatic follow-up tick: patients who are stuck, overdue cheques and approvals, checkups */
/* ---------- owner, 2026-11-18: gaps of the patient flow that make a task by themselves:
   (1) a patient still «منتظر پزشک / نزد پزشک / منتظر مشاور» from an earlier day → reception task «stuckq» (once a week while it lasts);
   (2) a patient sent to the surgery room on an earlier day with no session recorded → reception task «stucks»;
   (3) a surgery session that is not the last one: the impression task / appointment is held (kv m53impr:<id>) and comes back, with all the
       teeth, when the surgery is finished or stopped;
   (4) prosthesis work recorded while the surgery is not settled or not discharged (last 60 days) → reception task «nodis»;
   (5) open «numb / week / suture» follow-ups are closed when prosthesis work starts, or when they are 30 (suture: 60) days overdue.
   Tasks (1), (2), (4) close by themselves when the patient has moved on. The tick runs with reception's queue, at most once a minute. ---------- */
const STUCK_PATIENT_REASONS = { waiting: 'منتظر پزشک مانده', reviewing: 'پزشک پرونده را باز کرده ولی طرح را نفرستاده', consult: 'منتظر مشاور مانده', consulting: 'نزد مشاور مانده؛ ثبت نهایی یا «تصمیم نگرفت» نخورده', surgery: 'جلسه‌ی جراحی ثبت نشده' };
let LAST_FOLLOW_UP_RUN_AT = 0;

/* tick */
/* the automatic follow-ups of the patients: three parts, in this order, each with its own change counter */
async function runAutomaticFollowUps(db) {
  /* m53a: stuck patients (stuckq / stucks), tasks that closed by themselves, overdue follow-ups */
  {
  const td = tehranDay(), cut = new Date(td + 'T00:00:00+03:30').toISOString(), now = nowIso(), wk = new Date(Date.parse(cut) - 7 * 864e5).toISOString();
  let ch = 0; const run = async st => { const r = await st.run(); ch += (r && r.meta && r.meta.changes) || 0; };
  const Q = (await db.prepare(`SELECT id, name, data, queue FROM plans WHERE (queue IN ('waiting','reviewing') AND COALESCE(queuedAt,'')<>'' AND queuedAt<?) OR (queue IN ('consult','consulting') AND COALESCE(NULLIF(consultAt,''),queuedAt,'')<>'' AND COALESCE(NULLIF(consultAt,''),queuedAt)<?) OR (queue='surgery' AND COALESCE(surgAt,'')<>'' AND surgAt<?) LIMIT 300`).bind(cut, cut, cut).all()).results;
  if (Q.length) { const H = new Set((await db.prepare(`SELECT plan, kind FROM tasks WHERE kind IN ('stuckq','stucks') AND (done=0 OR created>=?)`).bind(wk).all()).results.map(t => t.kind + '|' + t.plan));
    for (const o of Q) { const kind = o.queue === 'surgery' ? 'stucks' : 'stuckq'; if (H.has(kind + '|' + o.id)) continue; await run(taskIns(db, o, kind, td, STUCK_PATIENT_REASONS[o.queue] || '')); } }
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='stuckq' AND plan NOT IN (SELECT id FROM plans WHERE queue IN ('waiting','reviewing','consult','consulting'))`).bind(now, AUTO_CLOSE_MOVED_ON_NOTE));
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='stucks' AND plan NOT IN (SELECT id FROM plans WHERE queue='surgery')`).bind(now, AUTO_CLOSE_MOVED_ON_NOTE));
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='nodis' AND plan NOT IN (SELECT id FROM plans WHERE COALESCE(settle,'')='pending' OR (surg IS NOT NULL AND json_valid(surg) AND COALESCE(json_extract(surg,'$.dis'),'')=''))`).bind(now, AUTO_CLOSE_MOVED_ON_NOTE));
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND ((kind IN ('numb','week') AND due<?) OR (kind='suture' AND due<?))`).bind(now, AUTO_CLOSE_OVERDUE_NOTE, addDays(-30), addDays(-60)));
  if (ch) await db.batch([db.prepare(`UPDATE appts SET st='cancel' WHERE st='set' AND kind='suture' AND task IN (SELECT id FROM tasks WHERE done=1 AND kind='suture' AND note=?)`).bind(AUTO_CLOSE_OVERDUE_NOTE), bumpQueueVersion(db)]);
  }
  /* m53b: «nodis» 60 days after the last surgery day; «pweek» 30 days overdue */
  {
  const now = nowIso(); let ch = 0; const run = async st => { const r = await st.run(); ch += (r && r.meta && r.meta.changes) || 0; };
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='nodis' AND plan IN (SELECT id FROM plans WHERE COALESCE(settle,'')<>'pending' AND surg IS NOT NULL AND json_valid(surg) AND COALESCE(json_extract(surg,'$.lastDay'),'')<>'' AND json_extract(surg,'$.lastDay')<?)`).bind(now, 'خودکار: بیش از ۶۰ روز از جراحی گذشت', addDays(-60)));
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='pweek' AND due<?`).bind(now, AUTO_CLOSE_OVERDUE_NOTE, addDays(-30)));
  if (ch) await db.batch([bumpQueueVersion(db)]);
  }
  /* audit2 #34: an impression held for an unfinished surgery (m53a (3)) does not wait for ever: once it is due, a patient still «ادامه‌ی جراحی» with no booking
     task and no surgery visit booked (the «ادامه‌ی جراحی» task was closed with «بیمار نمی‌آید») gets that booking task once more — reception books the next
     session or presses «ادامه نمی‌دهد», which stops the surgery and brings the impression back */
  {
  const td = tehranDay(); let ch = 0; const CS = new Set(await loadClosedFileIds(db));
  const H = (await db.prepare(`SELECT k, v FROM kv WHERE k LIKE 'm53impr:%' LIMIT 300`).all()).results;
  for (const x of H) { const k = parseJsonOr(x.v, null), id = String(x.k).slice(8); if (!k || !k.due || k.due > td || k.ask || CS.has(id)) continue;
    const o = await db.prepare('SELECT id, name, data, queue FROM plans WHERE id=?').bind(id).first(); if (!o || o.queue !== 'surgpart') continue;
    if (await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0").bind(id).first() || await db.prepare("SELECT id FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft')").bind(id, td).first()) continue;
    await db.batch([taskIns(db, o, 'book', td, 'cont'), kvSet(db, x.k, JSON.stringify(Object.assign({}, k, { ask: td })))]); ch++; }
  if (ch) await db.batch([bumpQueueVersion(db)]);
  }
  /* m54a: W1 cheque past due (chqdue), W3 payok open 3 days (payokl), closed files */
  {
  const td = tehranDay(), now = nowIso(); let ch = 0; const run = async st => { const r = await st.run(); ch += (r && r.meta && r.meta.changes) || 0; };
  const wk = new Date(Date.now() - 7 * 864e5).toISOString(), d3 = new Date(Date.now() - 3 * 864e5).toISOString();
  /* closed files: back in a queue → open again; otherwise only money reminders (W1, W3) are made for them — audit2 #10 */
  let CL = await loadClosedFileIds(db); if (CL.length) { const back = (await db.prepare(`SELECT id FROM plans WHERE queue IN ('waiting','reviewing','consult','consulting','surgery') AND id IN (${CL.map(() => '?').join(',')})`).bind(...CL).all()).results.map(x => x.id);
    /* audit2 review: through reopenClosedFile, so what the close shut is put back (in a queue: not the booking work queueReopen / toSurgery close) and a history line is written */
    for (const id of back) { if (await reopenClosedFile(db, id, '', 'system', 'بیمار دوباره در صف است')) ch++; else { await db.batch([kvSet(db, 'm54closed', JSON.stringify((await loadClosedFileIds(db)).filter(x => x !== id)))]); await makeReopenedDiscountExact(db, id); ch++; } }
    if (back.length) CL = await loadClosedFileIds(db); }
  /* audit2 #26: a closed file whose checkup («recall») falls due opens again, so the yearly chain goes on; only a checkup due after the close day (one already
     overdue when the file was closed does not undo the close at once); only the mark comes back, not booking work for long-past appointments */
  if (CL.length) { const due = [];
    for (const x of (await db.prepare(`SELECT plan, MAX(due) d FROM tasks WHERE kind='recall' AND done=0 AND due<=? AND plan IN (SELECT value FROM json_each(?)) GROUP BY plan`).bind(td, JSON.stringify(CL)).all()).results) {
      const c = parseJsonOr(await kvGet(db, 'm54c:' + x.plan), null); if (c && x.d > (tehranDay(c.at) || '')) due.push(x.plan); }
    for (const id of due) if (await reopenClosedFile(db, id, '', 'system', 'زمان چکاپ رسید', 'mark')) ch++;
    if (due.length) CL = await loadClosedFileIds(db); }
  /* audit2 #10 review: a close made before #10 closed the file's money tasks too; once (kv m54mt10) each such task the close left as it was is put back open,
     with reopenClosedFile's guards (no payokl; no payok already allowed; no chqdue without an overdue cheque; no collect with nothing owed; no paylost unless
     addLostPatientPaymentTask's condition holds; none of which an open one of the same kind exists). The file stays closed; its list loses the tasks put back (a close from before the list is found by its time and note, so it needs no change);
     one history line per file. Before W1 / W3, so they see the open tasks. */
  if (CL.length && !(await kvGet(db, 'm54mt10'))) {
    for (const id of CL) {
      const cur = parseJsonOr(await kvGet(db, 'm54c:' + id), null); if (!cur) continue;
      const settle = ((await db.prepare('SELECT settle FROM plans WHERE id=?').bind(id).first()) || {}).settle || '', legacy = !Array.isArray(cur.t);
      const T = legacy ? (await db.prepare("SELECT id FROM tasks WHERE plan=? AND done=1 AND doneAt=? AND note LIKE 'پرونده بسته شد:%'").bind(id, String(cur.at || '')).all()).results.map(x => [x.id, '', cur.at]) : cur.t;
      const got = new Set();
      for (const x of T) { if (!Array.isArray(x) || !x[0]) continue; const tk = await db.prepare('SELECT id, kind, info, due FROM tasks WHERE id=? AND plan=?').bind(String(x[0]), id).first(); if (!tk || !isMoneyTask(tk.kind, settle)) continue;
        if (MONEY_TASK_KINDS.includes(tk.kind) ? await isMoneyTaskObsolete(db, id, tk, td) : await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind=? AND done=0 AND id<>? AND COALESCE(info,'')=?").bind(id, tk.kind, tk.id, tk.info || '').first()) continue;
        const r = await db.prepare("UPDATE tasks SET done=0, doneAt='', note=? WHERE id=? AND plan=? AND done=1 AND doneAt=?").bind(trimToLength(x[1] || '', 500), tk.id, id, x[2] || cur.at).run();
        if (r && r.meta && r.meta.changes) got.add(String(tk.id)); }
      if (!got.size) continue;
      await db.batch([...(legacy ? [] : [kvSet(db, 'm54c:' + id, JSON.stringify(Object.assign({}, cur, { t: cur.t.filter(x => !(Array.isArray(x) && got.has(String(x[0])))) })))]),
        prepareFileEventInsert(db, id, '', 'system', 'm54Close', 'کارهای مالی پرونده‌ی بسته دوباره باز شد', got.size + ' کار مالی باز شد؛ پرونده بسته می‌ماند')]); ch++; }
    await db.batch([kvSet(db, 'm54mt10', JSON.stringify({ at: now }))]); }
  const cq = (await db.prepare(`SELECT plan, COUNT(*) n, MIN(due) d FROM pays WHERE kind='chq' AND st='wait' AND COALESCE(due,'')<>'' AND due<? GROUP BY plan LIMIT 300`).bind(addDays(-3)).all()).results; /* audit2 #10: closed files too */
  if (cq.length) { const H = new Set((await db.prepare(`SELECT plan FROM tasks WHERE kind='chqdue' AND (done=0 OR created>=?)`).bind(wk).all()).results.map(t => t.plan));
    for (const c of cq) { if (H.has(c.plan)) continue; const o = await db.prepare('SELECT id, name, data FROM plans WHERE id=?').bind(c.plan).first(); if (o) await run(taskIns(db, o, 'chqdue', td, c.n + ' چک · قدیمی‌ترین سررسید ' + c.d)); } }
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='chqdue' AND plan NOT IN (SELECT plan FROM pays WHERE kind='chq' AND st='wait' AND COALESCE(due,'')<>'' AND due<?)`).bind(now, AUTO_CLOSE_MOVED_ON_NOTE, td));
  const pk = (await db.prepare(`SELECT t.plan, t.created FROM tasks t WHERE t.kind='payok' AND t.done=0 AND t.created<? AND NOT EXISTS (SELECT 1 FROM tasks x WHERE x.plan=t.plan AND x.kind='payokl' AND x.created>=t.created) LIMIT 100`).bind(d3).all()).results; /* audit2 #10: closed files too */
  for (const t of pk) { const o = await db.prepare('SELECT id, name, data FROM plans WHERE id=?').bind(t.plan).first(); if (o) await run(taskIns(db, o, 'payokl', td, 'از ' + tehranDay(Date.parse(t.created)) + ' مانده است')); }
  await run(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE done=0 AND kind='payokl' AND plan NOT IN (SELECT plan FROM tasks WHERE kind='payok' AND done=0)`).bind(now, AUTO_CLOSE_MOVED_ON_NOTE));
  if (ch) await db.batch([bumpQueueVersion(db)]);
  }
}
