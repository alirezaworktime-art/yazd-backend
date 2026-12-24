/* the failure of some abutments: recording it, the re-implant booking and the removal visit */
/* takes the given teeth out of a failure: the copy that holds them, or null when they are all its teeth */
function splitTeethFromFailure(f, teeth) {
  const out = (f.teeth || []).filter(k => teeth.includes(k)), rest = (f.teeth || []).filter(k => !teeth.includes(k)); if (!rest.length) return null;
  const part = T => f.map ? { map: Object.fromEntries(Object.entries(f.map).filter(([k]) => T.includes(k))) } : {}, e = Object.assign({}, f, { teeth: out }, part(out));
  Object.assign(f, { teeth: rest }, part(rest)); return e;
}
/* the removed failures still waiting for their re-implant (not a tooth made a pontic / left out, m61) */
const listFailuresAwaitingReimplant = pr => (pr.stage === 'fail' && pr.fail && pr.fail.removed ? [pr.fail] : []).concat((pr.fails || []).filter(f => f && f.cont && f.removed && !f.end && !f.pon && !f.wo));
/* toSurgery closes every booking task: the teeth still waiting get their re-implant booking again (its own due day, not before today), unless an open
   booking task or a coming surgery visit covers it (as listIdleProsthesisPatients) */
async function buildWaitingReimplantBookingOps(db, o, pr, by) {
  const L = listFailuresAwaitingReimplant(pr).sort((a, b) => String(a.due || '').localeCompare(String(b.due || ''))), td = tehranDay(); if (!L.length) return [];
  if (await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0").bind(o.id).first() || await db.prepare("SELECT id FROM appts WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft')").bind(o.id, td).first()) return [];
  return buildReimplantBookingOps(db, o, pr, L[0].months || 3, by, [...new Set(L.flatMap(f => f.teeth || []))], L[0].due && L[0].due > td ? L[0].due : td).ops;
}
async function restoreReimplantBooking(db, id, by) { const o = await getRow(db, id), pr = o ? parseJsonOr(o.pros, null) : null, ops = pr ? await buildWaitingReimplantBookingOps(db, o, pr, by) : []; if (ops.length) await db.batch([...ops, bumpQueueVersion(db)]); }
/* the open failure, waiting for removal, that the given teeth name (the page's button, the removal visit); none given (an older page): the first one */
const findFailureAwaitingRemoval = (pr, teeth) => (Array.isArray(pr.fails) ? pr.fails : []).find(f => f && f.cont && !f.end && !f.removed && (!teeth.length || (f.teeth || []).some(k => teeth.includes(k))));
const getRequestedTeeth = req => Array.isArray(req.teeth) ? req.teeth.map(String) : [];
/* the teeth a visit was booked for, from its task («برداشتن ایمپلنت») */
async function loadRemovalVisitTeeth(db, task) { const t = task ? await db.prepare("SELECT info FROM tasks WHERE id=? AND kind='pfail'").bind(String(task)).first() : null; return t ? teethOf(t.info) : []; }
/* «برداشتن ایمپلنت»: the given teeth leave the open removal tasks; a task without teeth left closes (all of them once no failure waits for removal) */
async function buildRemovalTaskUpdateOps(db, id, pr, teeth, note) {
  const last = !findFailureAwaitingRemoval(pr, []) && !(pr.stage === 'fail' && pr.fail && !pr.fail.removed); if (last) return [closeTasks(db, id, ['pfail'], note)];
  const { results } = await db.prepare("SELECT id, info FROM tasks WHERE plan=? AND kind='pfail' AND done=0").bind(id).all();
  return results.flatMap(t => { const a = teethOf(t.info), left = a.filter(k => !teeth.includes(k)); if (a.length && left.length === a.length) return [];
    return [left.length ? db.prepare('UPDATE tasks SET info=? WHERE id=?').bind(left.join(','), t.id) : db.prepare('UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=?').bind(nowIso(), trimToLength(note, 300), t.id)]; });
}
const parseReimplantMonths = v => { const n = parseInt(toEnglishDigits(v), 10); return n >= 1 && n <= 24 ? n : 3; };
function buildReimplantBookingOps(db, o, pr, months, by, teeth, due0) { /* due0: a given due day (a booking given back), else months ahead */
  const due = due0 || addMonths(months), id = uuid(), ops = [];
  ops.push(db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',?,?,?,?)').bind(id, o.id, o.name || '', trimToLength((parseJsonOr(o.data, {}).h || {}).phone, 30), 'book', due, 'کاشت دوباره' + (teeth && teeth.length ? ' — دندان ' + teeth.join('، ') : '') + ' · ' + toPersianDigits(months) + ' ماه بعد از برداشتن', trimToLength(by, 60), nowIso(), 'reimp'));
  return { ops, due };
}
/* owner, 2026-12-24: a prosthesis stopped by a failed implant stays stopped when only other teeth are implanted, and the prosthesis doctor decides:
   «go» = on with the other bases (the failure stays open and waits for its own re-implant), «stay» = stopped until that tooth is implanted again.
   pr.fail: newt = the teeth implanted since, ready = when they are ready, ask = waiting for the decision since, dec = { k, at, by, note, task (the impression it booked) } */
const FAILURE_DECISION_LABELS = { go: 'پروتز با بقیه‌ی پایه‌ها ادامه پیدا کند', stay: 'پروتز تا کاشت دوباره‌ی همان دندان متوقف بماند' };
function keepStoppedForDoctorDecision(pr, placed, ready, by) {
  const f = pr.fail, now = nowIso(); f.newt = [...new Set((f.newt || []).concat(placed))]; if (!(f.ready > ready)) f.ready = ready; if (!f.dec && !f.ask) f.ask = now;
  pr.log = (pr.log || []).concat([{ k: 'fail', at: now, by: trimToLength(by, 60), note: 'دندان ' + placed.join('، ') + ' کاشته شد؛ پروتز به‌خاطر شکست دندان ' + (f.teeth || []).join('، ') + ' متوقف ماند' + (f.ask ? '؛ منتظر تصمیم پزشک پروتز' : ' (تصمیم پزشک)') }]).slice(-80);
}
async function recordFailureDecision(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const pr = parseJsonOr(o.pros, null), f = pr && pr.stage === 'fail' && pr.fail; if (!f || !(f.ask || f.dec)) return { ok: false, error: 'پروتز این بیمار منتظر تصمیم پزشک نیست.' };
  const dec = Object.prototype.hasOwnProperty.call(FAILURE_DECISION_LABELS, req.dec) ? req.dec : ''; if (!dec) return { ok: false, error: 'تصمیم را انتخاب کنید.' };
  if (dec === 'stay' && !f.ask) return { ok: false, error: 'همین تصمیم قبلاً ثبت شده است.' };
  const note = trimToLength(String(req.note || '').trim(), 300); if (note.length < 3) return { ok: false, error: 'دلیل تصمیم را بنویسید.' };
  const now = nowIso(), by = trimToLength(req.by, 60), teeth = f.teeth || [], ops = [], txt = 'تصمیم پزشک: ' + FAILURE_DECISION_LABELS[dec] + ' — دندان ' + teeth.join('، ') + ' — ' + note;
  delete f.ask; f.dec = { k: dec, at: now, by, note };
  if (dec === 'go') {
    const s0 = getProsthesisPath(getProsthesisType(pr))[0], open = Object.assign({}, f, { cont: 1, stage: s0 });
    teeth.forEach(k => { if (pr.map && pr.map[k]) { open.map = Object.assign({}, open.map, { [k]: pr.map[k] }); delete pr.map[k]; } if (pr.ts) delete pr.ts[k]; });
    pr.fails = (pr.fails || []).concat([open]).slice(-10); delete pr.fail; delete pr.prev; delete pr.after; delete pr.wait; pr.redo = {}; pr.stage = s0; pr.at = now; pr.ready = f.ready || tehranDay();
    /* the uncovering of the new teeth leads to the impression; without one (closed with a healing, or uncovered meanwhile) the impression is booked here */
    if (!(await db.prepare("SELECT id FROM tasks WHERE plan=? AND done=0 AND kind IN ('uncover','impr')").bind(o.id).first())) {
      const tid = uuid(); open.dec.task = tid; ops.push(db.prepare('INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) VALUES (?,?,?,?,?,?,0,\'\',\'\',\'\',?,?)').bind(tid, o.id, o.name || '', trimToLength((parseJsonOr(o.data, {}).h || {}).phone, 30), 'impr', pr.ready > tehranDay() ? pr.ready : tehranDay(), now, (f.newt || []).join(','))); }
  }
  pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: txt }]).slice(-80);
  await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), ...ops, bumpQueueVersion(db)]);
  return { ok: true, pros: pr, evt: [dec === 'go' ? 'تصمیم پزشک: پروتز ادامه پیدا کند' : 'تصمیم پزشک: پروتز متوقف بماند', 'شکست دندان ' + teeth.join('، ') + ' · ' + note] };
}
/* the surgery session a decision rested on is removed, or corrected so that none of its teeth is in it: with nothing recorded for the prosthesis since the decision, it
   is stopped as it was before that session, the decision and its withdrawal stay in the history, and the impression booked by the decision goes; after later work the prosthesis goes on and only the teeth leave the
   records. cur / after / before: the prosthesis now, right after the session and before it. null = no such decision */
async function withdrawFailureDecision(db, id, cur, after, before, old, neu, by) {
  const P = parseJsonOr(cur, null), A = parseJsonOr(after, null), B = parseJsonOr(before, null), gone = Object.keys((old && old.imp) || {}).filter(k => !((neu && neu.imp) || {})[k]); if (!P || !gone.length || cur === after) return null;
  const F = (P.stage === 'fail' && P.fail ? [P.fail] : []).concat(P.fails || []).filter(f => f && !f.end && f.dec && (f.newt || []).some(k => gone.includes(k))); if (!F.length) return null;
  const T = (await db.prepare("SELECT id, info FROM tasks WHERE plan=? AND kind='impr' AND done=0").bind(id).all()).results, mine = new Set(F.map(f => f.dec.task).filter(Boolean)), ops = [], now = nowIso();
  const seen = new Set(((A || {}).log || []).map(x => JSON.stringify([x.k, x.at, x.note]))), since = (P.log || []).filter(x => !seen.has(JSON.stringify([x.k, x.at, x.note]))), only = since.length > 0 && since.every(x => String(x.note || '').startsWith('تصمیم پزشک: '));
  if (only && B && B.stage === 'fail' && F.every(f => (f.newt || []).every(k => gone.includes(k)))) {
    for (const t of T) if (mine.has(t.id)) ops.push(db.prepare('UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=?').bind(now, 'جلسه‌ی کاشتی که تصمیم بر پایه‌ی آن بود حذف یا اصلاح شد', t.id), db.prepare("UPDATE appts SET st='cancel' WHERE task=? AND st='set'").bind(t.id));
    B.log = (B.log || []).concat(since, [{ k: 'fail', at: now, by, note: 'جلسه‌ی کاشت دندان ' + gone.join('، ') + ' حذف یا اصلاح شد؛ تصمیم پزشک دیگر برقرار نیست و پروتز مثل پیش از آن جلسه متوقف است' }]).slice(-80);
    return { pros: JSON.stringify(B), ops }; }
  F.forEach(f => { f.newt = f.newt.filter(k => !gone.includes(k)); if (!f.newt.length) delete f.newt; });
  for (const t of T) if (mine.has(t.id)) ops.push(db.prepare('UPDATE tasks SET info=? WHERE id=?').bind(teethOf(t.info).filter(k => !gone.includes(k)).join(','), t.id));
  return { pros: JSON.stringify(P), ops };
}
async function recordPartialImplantFailure(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const pr = parseJsonOr(o.pros, null); if (!pr || !pr.stage) return { ok: false, error: 'مرحله‌ی پروتز این بیمار هنوز شروع نشده است.' };
  if (pr.stage === 'fail') return { ok: false, error: 'شکست ایمپلنت قبلاً ثبت شده است.' };
  const sg = parseJsonOr(o.surg, null) || {}, all = new Set(); (sg.sessions || []).forEach(s => Object.keys(s.imp || {}).forEach(k => all.add(k)));
  const teeth = (Array.isArray(req.teeth) ? req.teeth : []).slice(0, 32).map(v => trimToLength(v, 4)).filter(v => all.has(v));
  if (!teeth.length) return { ok: false, error: 'ایمپلنت(های) شکست‌خورده را انتخاب کنید.' };
  const pend = (pr.fails || []).filter(f => f.cont && !f.end).flatMap(f => f.teeth || []);
  if (teeth.some(k => pend.includes(k))) return { ok: false, error: 'برای این پایه قبلاً شکست ثبت شده است.' };
  if (teeth.length >= all.size - pend.length) return { ok: false, error: 'همه‌ی پایه‌ها انتخاب شده؛ برای شکست همه‌ی ایمپلنت‌ها گزینه‌ی «توقف تا کاشت دوباره» را بزنید.' };
  const now = nowIso(), by = trimToLength(req.by, 60), note = trimToLength(req.note, 300), months = parseReimplantMonths(req.months), ops = [];
  const f = { at: now, by, teeth, note, months, cont: 1, stage: pr.stage }; if (req.wo) f.wo = 1; /* «بدون این دندان»: no re-implant follows */
  if (req.removed && f.wo) f.removed = now;
  else if (req.removed) { f.removed = now; const r = buildReimplantBookingOps(db, o, pr, months, by, teeth); ops.push(...r.ops); f.due = r.due; }
  else ops.push(taskIns(db, o, 'pfail', tehranDay(), teeth.join(',')));
  if (pr.map) teeth.forEach(k => { if (pr.map[k]) { f.map = f.map || {}; f.map[k] = pr.map[k]; delete pr.map[k]; } });
  pr.fails = (pr.fails || []).concat([f]).slice(-10);
  pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: 'شکست ایمپلنت — دندان ' + teeth.join('، ') + (f.removed ? (f.wo ? '؛ برداشته شد؛ بدون این دندان ادامه' : '؛ برداشته شد؛ کاشت دوباره ' + toPersianDigits(months) + ' ماه بعد') : '؛ منتظر برداشتن') + (note ? ' — ' + note : '') }]).slice(-80);
  ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db));
  await db.batch(ops);
  return { ok: true, pros: pr, evt: ['شکست ایمپلنت ثبت شد (بقیه‌ی پایه‌ها ادامه می‌دهند)', ['دندان ' + teeth.join('، '), f.removed ? (f.wo ? 'ایمپلنت برداشته شد؛ بدون این دندان ادامه' : 'ایمپلنت برداشته شد؛ نوبت کاشت دوباره ' + toPersianDigits(months) + ' ماه بعد (' + f.due + ')') : 'منتظر برداشتن ایمپلنت', note, 'ایمپلنت شکست‌خورده به انبار برنمی‌گردد', 'تسویه‌ی مالی خودکار نیست؛ تصمیم با مدیر'].filter(Boolean).join(' · ')] };
}
async function bookReimplantAfterRemoval(db, o, pr, req) {
  const now = nowIso(), by = trimToLength(req.by, 60), ops = [];
  const f = findFailureAwaitingRemoval(pr, getRequestedTeeth(req));
  if (!f) return { ok: false, error: 'برداشتن این ایمپلنت قبلاً ثبت شده است.' }; f.removed = now;
  const txt = 'ایمپلنت برداشته شد؛ ' + (f.wo ? 'بدون این دندان ادامه' : 'نوبت کاشت دوباره ' + toPersianDigits(f.months || 3) + ' ماه بعد');
  if (!f.wo) { const r = buildReimplantBookingOps(db, o, pr, f.months || 3, by, f.teeth); ops.push(...r.ops); f.due = r.due; }
  ops.push(...await buildRemovalTaskUpdateOps(db, o.id, pr, f.teeth || [], trimToLength(req.note, 300) || 'ایمپلنت برداشته شد'));
  pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: txt }]).slice(-80);
  ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db));
  await db.batch(ops);
  return { ok: true, pros: pr, evt: [txt, 'دندان ' + (f.teeth || []).join('، ') + (f.due ? ' · ' + f.due : '')] };
}
/* the legacy full failure: re-implant task lands months ahead instead of today */
async function postponeReimplantTask(db, id) {
  const o = await getRow(db, id); if (!o) return; const pr = parseJsonOr(o.pros, null); if (!pr || pr.stage !== 'fail' || !pr.fail || !pr.fail.removed || pr.fail.due) return;
  const m = pr.fail.months || 3, due = addMonths(m, tehranDay(pr.fail.removed)); pr.fail.due = due;
  await db.batch([db.prepare(`UPDATE tasks SET due=?, note=? WHERE plan=? AND done=0 AND kind='book' AND info='reimp'`).bind(due, 'کاشت دوباره · ' + toPersianDigits(m) + ' ماه بعد از برداشتن', o.id), db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db)]);
}
