/* «ادامه درمان»: the stage of every implant tooth, the next step, and the decision after a failure */
/* ---------- owner, 2026-11-23: prosthesis «ادامه درمان» — a stage for every implant tooth, the next step (→ a booking task for reception),
   failure with four choices (referral to the surgeon / stop / pontic / without the tooth). The session itself, the failure (op fail, cont) and
   the removal stay with prosSess and prosAct; this action keeps what they don't:
   op ts   {id, ts:{tooth:stage}, by}        stages per tooth (pros.ts); the patient's stage = the earliest live tooth
   op next {id, st, days|day, note, by}      pros.nxt + a «نوبت دوباره» task (info = appointment kind) for reception; the open one is replaced
   op hold {id, teeth, note, by}             failure → the surgeon examines first: pros.hold; task «معاینه‌ی جراح» (reno / check)
   op dec  {id, dec:'ok'|'stop'|'pon'|'wo', removed, months, note, by}   the surgeon's decision; stop/pon/wo record the failure (prosAct) first, then the hold clears
   op pon  {id, teeth, by}                   after a «continue» failure: those teeth become pontics in the base-pontic map ---------- */
const NEXT_STEP_APPOINTMENT_KINDS = { impr: 'impr', rabt: 'rabt', frame: 'tryin', tryin: 'tryin', rscr: 'rscr', deliv: 'deliv', chk: 'chkp', jig: 'tryin', bite: 'tryin' };
const NEXT_STEP_LABELS = { impr: 'قالب‌گیری', rabt: 'تست اباتمنت', frame: 'تست فریم', tryin: 'تست رزین', rscr: 'تست رزین پیچ‌شونده', deliv: 'تحویل روکش', chk: 'چکاپ', jig: 'تست جیگ', bite: 'موم و بایت' };
function listImplantedTeeth(o) { const sg = parseJsonOr(o.surg, null) || {}, all = new Set(); (sg.sessions || []).forEach(s => Object.keys(s.imp || {}).forEach(k => all.add(k))); return [...all]; }
function getAbandonedImplantTeeth(pr) { const g = new Set(); (pr.fails || []).filter(f => f && f.cont && !f.end).forEach(f => (f.teeth || []).forEach(k => g.add(k))); return g; }
/* audit2 #17: the stage of every live tooth as it stands now — a tooth behind the patient's stage (moved on elsewhere: lab ready, prosSet,
   an appointment, a lab order) counts at the patient's stage; syncToothStages keeps pros.ts in step where the stage moves outside m61 */
/* audit2 review: live = implants really in place that carry the prosthesis — the last record of every tooth (as splitRemovedAndKeptImplants): a fixture removed on a
   surgery day and not placed again is out, so is a pontic of the map and anything that is not a tooth key */
function listLiveImplantTeeth(o, pr) { const g = getAbandonedImplantTeeth(pr), map = (pr && pr.map) || {}, sg = parseJsonOr(o.surg, null) || {}, st = {};
  (sg.sessions || []).forEach(s => Object.keys((s && s.imp) || {}).forEach(k => { const m = s.imp[k] || {}; st[k] = !(m.rs === 'fail' && !Number(m.rep)); }));
  return Object.keys(st).filter(k => st[k] && /^[UL][RL][1-8]$/.test(k) && !g.has(k) && map[k] !== 'p'); }
function getToothStages(pr, live) { const P = getProsthesisPath(getProsthesisType(pr)), si = P.indexOf(pr.stage), ts = {}; live.forEach(k => { let v = (pr.ts || {})[k]; if (!P.includes(v) || (si >= 0 && P.indexOf(v) < si)) v = pr.stage; ts[k] = v; }); return ts; }
/* prev: the stage before this move. Forward: the teeth behind come up to it. Backward (the lab sends the work back, an earlier stage set): the teeth
   from the new stage up to prev come down with it; «تحویل شد» teeth and teeth further ahead stay */
function syncToothStages(pr, prev) { if (!pr || !pr.ts || typeof pr.ts !== 'object') return pr; const P = getProsthesisPath(getProsthesisType(pr)), si = P.indexOf(pr.stage); if (si < 0) return pr; const pi = P.indexOf(prev);
  Object.keys(pr.ts).forEach(k => { const ti = P.indexOf(pr.ts[k]); if (ti < si || (pi > si && ti <= pi && pr.ts[k] !== 'done')) pr.ts[k] = pr.stage; }); return pr; }
/* audit2 #18: a crown delivery on some live teeth while others are still behind: only those teeth become «تحویل شد»; the patient stays at the
   tooth furthest behind; only the lab orders whose implant teeth are all delivered close. false = the whole prosthesis is delivered (prosSet done).
   pt: the session's teeth (a = abutment); without them, the teeth at «تحویل» in pros.ts. */
async function recordPartialDelivery(db, o, pr, pt, by, note) {
  const live = listLiveImplantTeeth(o, pr); if (!live.length) return false;
  const ts = getToothStages(pr, live), P = getProsthesisPath(getProsthesisType(pr));
  let got = pt && typeof pt === 'object' ? Object.keys(pt).filter(k => pt[k] === 'a' && live.includes(k)) : [];
  if (!got.length) { if (!pr.ts || typeof pr.ts !== 'object') return false; got = live.filter(k => ts[k] === 'deliv'); if (!got.length) return false; }
  const map = pr.map || {}, ab = Object.keys(map).filter(k => map[k] === 'a' && live.includes(k)); if (pt && typeof pt === 'object' && ab.length && ab.every(k => got.includes(k))) return false; /* every abutment of the map delivered */
  const rest = live.filter(k => !got.includes(k) && ts[k] !== 'done'); if (!rest.length) return false;
  const now = nowIso(), old = pr.stage; got.forEach(k => { ts[k] = 'done'; }); pr.ts = ts;
  const low = getEarliestToothStage(pr, ts, live); if (low && low !== 'done' && low !== old && P.includes(low)) { pr.stage = low; pr.at = now; delete pr.wait; if (low !== 'lab') delete pr.after; }
  const done = new Set(live.filter(k => ts[k] === 'done')), ops = [], closed = [];
  const { results: L } = await db.prepare(`SELECT id, no, data, log FROM labs WHERE plan=? AND st NOT IN ('done','cancel')`).bind(o.id).all();
  (L || []).forEach(l => { const T = ((parseJsonOr(l.data, {}) || {}).teeth || []).filter(k => live.includes(k)); if (!T.length || !T.every(k => done.has(k))) return;
    const lg = parseJsonOr(l.log, []) || []; lg.push({ st: 'done', at: now, by, note: 'تحویل روکش دندان ' + T.join('، '), lab: 0 });
    ops.push(db.prepare(`UPDATE labs SET st='done', upd=?, log=? WHERE id=? AND st NOT IN ('done','cancel')`).bind(now, JSON.stringify(lg.slice(-80)), l.id)); closed.push(l.no); });
  if (ops.length) ops.push(bumpLabVersion(db));
  pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: 'تحویل روکش دندان ' + got.join('، ') + '؛ هنوز تحویل نشده: ' + rest.map(k => k + ' ' + (PROSTHESIS_STAGE_LABELS[ts[k]] || ts[k])).join('، ') + (old !== pr.stage ? ' · مرحله‌ی بیمار: ' + (PROSTHESIS_STAGE_LABELS[pr.stage] || pr.stage) : '') + (closed.length ? ' · سفارش لابراتوار ' + closed.join('، ') + ' بسته شد' : '') + (note ? ' — ' + trimToLength(note, 200) : '') }]).slice(-80);
  ops.unshift(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id)); ops.push(bumpQueueVersion(db));
  await db.batch(ops);
  return true;
}
function getEarliestToothStage(pr, ts, live) { const P = getProsthesisPath(getProsthesisType(pr)), S = live.map(k => ts[k] || pr.stage).filter(s => P.includes(s)); if (!S.length) return pr.stage; return S.sort((a, b) => P.indexOf(a) - P.indexOf(b))[0]; }
async function replaceProsthesisBookingTask(db, o, due, ak, note, by) { /* without a kind: only the open one closes */
  await db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=CASE WHEN note='' THEN 'جایگزین شد' ELSE note END WHERE plan=? AND kind='reno' AND done=0 AND info IN ('impr','rabt','tryin','rscr','deliv','chkp','check')`).bind(nowIso(), o.id).run();
  if (!ak) return;
  await db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',?,?,?,?)')
    .bind(uuid(), o.id, o.name || '', trimToLength((parseJsonOr(o.data, {}).h || {}).phone, 30), 'reno', due, trimToLength(note, 300), trimToLength(by, 60), nowIso(), ak).run();
}
async function runContinueTreatmentOp(db, req, role) {
  const op = String(req.op || ''), o = await getRow(db, String(req.id || ''));
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const pr = parseJsonOr(o.pros, null); if (!pr || !pr.stage) return { ok: false, error: 'مرحله‌ی پروتز این بیمار هنوز شروع نشده است.' };
  const by = trimToLength(req.by, 60) || 'پزشک', now = nowIso(), P = getProsthesisPath(getProsthesisType(pr));
  const save = async (logNote) => { if (logNote) pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: logNote }]).slice(-80); await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db)]); };
  if (op === 'ts') {
    if (['fail', 'pause'].includes(pr.stage)) return { ok: true, stage: pr.stage };
    /* audit2 #17/#19: the stored stages are read as they stand now (getToothStages); the patient's stage moves only when this request changed a tooth, never to
       «تحویل شد» (that is the delivery work's, with its payment gate, lab orders and recall), and every move of it is logged */
    /* ts0: the stages the page showed when it opened — a value sent back unchanged is no change, even when the stage moved meanwhile (audit2 review) */
    const live = listLiveImplantTeeth(o, pr), base = getToothStages(pr, live), ts = Object.assign({}, base), inp = req.ts && typeof req.ts === 'object' ? req.ts : {}, t0 = req.ts0 && typeof req.ts0 === 'object' ? req.ts0 : {};
    for (const k of live) { const v = String(inp[k] || ''); if (!v || !P.includes(v) || v === ts[k] || v === (pr.ts || {})[k] || v === String(t0[k] || '')) continue; /* the old stored value sent back (a page opened before the stage moved): no change */
      if (v === 'done') return { ok: false, error: '«تحویل شد» برای دندان ' + k + ' را با کار امروز «تحویل روکش» ثبت کنید.' }; ts[k] = v; }
    const ch = live.filter(k => ts[k] !== base[k]), old = pr.stage;
    let ns = old; if (ch.length && old !== 'done') { const low = getEarliestToothStage(pr, ts, live); if (low && low !== 'done' && P.includes(low)) ns = low; }
    const same = Object.keys(ts).length === Object.keys(pr.ts || {}).length && Object.keys(ts).every(k => (pr.ts || {})[k] === ts[k]);
    if (same && ns === old) return { ok: true, stage: pr.stage, ts };
    pr.ts = ts; if (ns !== old) { pr.stage = ns; pr.at = now; delete pr.wait; if (ns !== 'lab') delete pr.after; }
    await save(ch.length || ns !== old ? 'مرحله‌ی دندان‌ها: ' + live.map(k => k + ' ' + (PROSTHESIS_STAGE_LABELS[ts[k]] || ts[k])).join('، ') + (old !== pr.stage ? ' · مرحله‌ی بیمار: ' + (PROSTHESIS_STAGE_LABELS[pr.stage] || pr.stage) : '') : '');
    return { ok: true, stage: pr.stage, ts };
  }
  if (op === 'next') {
    const st = String(req.st || ''); if (!NEXT_STEP_APPOINTMENT_KINDS[st]) return { ok: false, error: 'مرحله‌ی بعد را انتخاب کنید.' };
    if (req.day && !isDay(req.day)) return { ok: false, error: 'تاریخ مرحله‌ی بعد درست نیست.' };
    const days = Math.max(0, Math.min(400, parseInt(toEnglishDigits(req.days), 10) || 0)), day = isDay(req.day) ? req.day : addDays(days || 14);
    pr.nxt = { st, day, at: now, by, note: trimToLength(req.note, 200) };
    /* the same visit is already booked for an hour: on or after the doctor's date it is this step; earlier, the task asks reception to move it.
       An impression visit booked for some teeth only (a later implant) is not the impression of the others */
    const ts = getToothStages(pr, listLiveImplantTeeth(o, pr)), W = Object.keys(ts).filter(k => P.indexOf(ts[k]) <= P.indexOf('impr')), mine = x => { const T = teethOf(x.info).filter(k => /^[UL][RL][1-8]$/.test(k)); return st !== 'impr' || !T.length || W.every(k => T.includes(k)); };
    const B = (await db.prepare(`SELECT a.day, t.info FROM appts a LEFT JOIN tasks t ON t.id=a.task AND t.kind='impr' WHERE a.plan=? AND a.st='set' AND a.kind=? AND a.day>? AND COALESCE(a.time,'')<>'' ORDER BY a.day`).bind(o.id, NEXT_STEP_APPOINTMENT_KINDS[st], tehranDay()).all()).results.filter(mine).map(x => x.day), cov = B.find(d => d >= day), has = cov || B[B.length - 1] || '';
    await replaceProsthesisBookingTask(db, o, day, cov ? '' : NEXT_STEP_APPOINTMENT_KINDS[st], 'مرحله‌ی بعد پروتز: ' + NEXT_STEP_LABELS[st] + (has ? ' — نوبت ' + formatJalaliDate(has) + ' از قبل دارد؛ جابه‌جا شود' : '') + (req.note ? ' — ' + trimToLength(req.note, 200) : ''), by);
    await save('مرحله‌ی بعد: ' + NEXT_STEP_LABELS[st] + ' — ' + formatJalaliDate(day));
    return Object.assign({ ok: true, nxt: pr.nxt }, has ? { has } : {});
  }
  if (op === 'hold') {
    const all = listImplantedTeeth(o), teeth = (Array.isArray(req.teeth) ? req.teeth : []).map(v => trimToLength(v, 4)).filter(k => all.includes(k));
    if (!teeth.length) return { ok: false, error: 'دندانِ ایمپلنتِ مشکل‌دار را انتخاب کنید.' };
    pr.hold = { k: 'surg', teeth, at: now, by, note: trimToLength(req.note, 300) }; delete pr.nxt;
    await replaceProsthesisBookingTask(db, o, tehranDay(), 'check', 'معاینه‌ی جراح — مشکل ایمپلنت دندان ' + teeth.join('، ') + (req.note ? ' — ' + trimToLength(req.note, 200) : ''), by);
    await save('ارجاع به جراح برای معاینه — دندان ' + teeth.join('، ') + (req.note ? ' — ' + trimToLength(req.note, 200) : '') + '؛ پروتز منتظر نظر جراح');
    return { ok: true, hold: pr.hold };
  }
  if (op === 'dec') {
    const h = pr.hold; if (!h) return { ok: false, error: 'این بیمار منتظر معاینه‌ی جراح نیست.' };
    const dec = ['ok', 'stop', 'pon', 'wo'].includes(req.dec) ? req.dec : ''; if (!dec) return { ok: false, error: 'تصمیم را انتخاب کنید.' };
    const L = { ok: 'مشکلی ندارد؛ پروتز ادامه می‌دهد', stop: 'توقف پروتز تا کاشت دوباره', pon: 'به جایش پونتیک و ادامه', wo: 'بدون این دندان ادامه' };
    /* audit2 #31: the failure first — the hold, the decision in the history and the «معاینه‌ی جراح» task change only when it was recorded.
       audit2 review: retry-safe — a failure already recorded for these teeth since the referral (a retry after a later part failed) is not recorded
       again; the hold, the pontic map, the history and the task then change in one write */
    let warn = '';
    if (dec !== 'ok') {
      const cov = T => h.teeth.every(k => T.includes(k)), since = f => String((f && f.at) || '') >= String(h.at || '');
      const rec = () => dec === 'stop' ? !!(pr.stage === 'fail' && pr.fail && since(pr.fail) && cov(pr.fail.teeth || []))
        : cov((pr.fails || []).filter(f => f && f.cont && !f.end && since(f)).flatMap(f => f.teeth || []));
      const reload = async () => { const p2 = parseJsonOr((await getRow(db, o.id)).pros, null) || {}; Object.keys(pr).forEach(k => { delete pr[k]; }); Object.assign(pr, p2); };
      if (!rec()) {
        const live = listLiveImplantTeeth(o, pr); if ((dec === 'pon' || dec === 'wo') && live.length && live.every(k => h.teeth.includes(k))) return { ok: false, error: 'همه‌ی ایمپلنت‌های این بیمار در این ارجاع هستند؛ «توقف پروتز تا کاشت دوباره» را بزنید.' };
        const r = await runCheckedProsthesisAction(db, { id: o.id, op: 'fail', teeth: h.teeth, cont: dec === 'stop' ? 0 : 1, wo: dec === 'wo' ? 1 : 0, removed: !!req.removed, months: req.months, note: trimToLength(req.note, 300) || L[dec], by });
        await reload(); if (!rec()) return r && r.ok === false ? r : { ok: false, error: 'شکست ایمپلنت ثبت نشد.' };
        if (r && r.ok === false) warn = r.error || '';
      } else if (dec === 'stop' && req.removed && !(pr.fail && pr.fail.removed)) {
        const r = await runCheckedProsthesisAction(db, { id: o.id, op: 'reimp', by, note: 'ایمپلنت همان روز برداشته شد' }); await reload(); if (r && r.ok === false) warn = r.error || '';
      }
      /* audit2 review: «بدون این دندان» — the failure waits for no re-implant (as f.pon for «پونتیک»): not listed / re-booked for it */
      if (dec === 'wo') (pr.fails || []).forEach(f => { if (f && f.cont && !f.end && (f.teeth || []).some(k => h.teeth.includes(k))) f.wo = 1; });
      if (dec !== 'stop' && pr.ts && typeof pr.ts === 'object') h.teeth.forEach(k => { delete pr.ts[k]; }); /* the failed teeth leave the stages */
      if (dec === 'pon') { pr.map = pr.map && typeof pr.map === 'object' ? pr.map : {}; h.teeth.forEach(k => { pr.map[k] = 'p'; }); (pr.fails || []).forEach(f => { if (f && f.cont && !f.end && (f.teeth || []).some(k => h.teeth.includes(k))) f.pon = 1; }); }
    }
    /* the visit booked for this examination is over; other check-ups stay */
    const CT = new Set((await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='reno' AND info='check' AND created>=?`).bind(o.id, String(h.at || '')).all()).results.map(x => x.id)), V = await buildAppointmentClosingOps(db, o.id, ['check'], a => CT.has(a.task) || String(a.created || '') >= String(h.at || ''));
    pr.hold = null; delete pr.hold; pr.holds = (pr.holds || []).concat([Object.assign({}, h, { end: now, dec, decBy: by })]).slice(-10);
    pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: 'نظر جراح (' + by + '): ' + L[dec] + ' — دندان ' + h.teeth.join('، ') + (req.note ? ' — ' + trimToLength(req.note, 200) : '') + (V.txt ? ' · ' + V.txt : '') }].concat(dec === 'pon' ? [{ k: pr.stage, at: now, by, note: 'دندان ' + h.teeth.join('، ') + ' در طرح پونتیک شد' }] : [])).slice(-80);
    await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), db.prepare(`UPDATE tasks SET done=1, doneAt=?, note='جراح معاینه کرد' WHERE plan=? AND kind='reno' AND info='check' AND done=0`).bind(now, o.id), ...V.ops, bumpQueueVersion(db)]);
    return warn ? { ok: true, dec, warn } : { ok: true, dec };
  }
  if (op === 'pon') {
    const teeth = (Array.isArray(req.teeth) ? req.teeth : []).map(v => trimToLength(v, 4)).filter(Boolean); if (!teeth.length) return { ok: true };
    pr.map = pr.map && typeof pr.map === 'object' ? pr.map : {}; teeth.forEach(k => { pr.map[k] = 'p'; });
    (pr.fails || []).forEach(f => { if (f && f.cont && !f.end && (f.teeth || []).some(k => teeth.includes(k))) f.pon = 1; });
    await save('دندان ' + teeth.join('، ') + ' در طرح پونتیک شد');
    return { ok: true, map: pr.map };
  }
  return { ok: false, error: 'درخواست درست نیست.' };
}
