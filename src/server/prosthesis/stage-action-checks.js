/* checks and follow-ups around the prosthesis actions (repair, failure, pause, resume, stop) */
/* one prosthesis action: the checks, partial failures (cont), then every other op in runProsthesisAction */
async function runCheckedProsthesisAction(db, req) {
  /* fix7c: R6 a clinical decision by reception / consultant needs the doctor's name; W9 an in-flight case off its path goes to the resin test */
  const op = String(req.op || '');
  if (['staff', 'consultant'].includes(req._role) && CLINICAL_RESULT_OPS.includes(op)) {
    const doc = trimToLength(String(req.doc || '').trim(), 50); if (doc.length < 2) return { ok: false, error: 'نام پزشکی را که این تصمیم را گرفت انتخاب کنید.' };
    const who = trimToLength(req.by, 40); req.by = doc + (who && who !== doc ? ' (ثبت: ' + who + ')' : '');
  }
  let p0 = null;
  if (['ok', 'redo', 'skip'].includes(op)) {
    const o = await getRow(db, req.id); p0 = o ? parseJsonOr(o.pros, null) : null;
    if (p0 && PROSTHESIS_TEST_STAGES.includes(p0.stage) && !getProsthesisPath(getProsthesisType(p0)).includes(p0.stage)) {
      const was = p0.stage; p0.stage = 'tryin'; p0.log = (p0.log || []).concat([{ k: 'tryin', at: nowIso(), by: trimToLength(req.by, 60), note: 'مرحله‌ی «' + getProsthesisStageLabel(was) + '» در مسیر «' + PROSTHESIS_TYPE_LABELS[getProsthesisType(p0)] + '» نیست؛ تست رزین' }]).slice(-80);
      await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(p0), o.id), bumpQueueVersion(db)]);
    }
  }
  /* failure of some abutments while the rest goes on (cont), removal of those (reimp), months until the re-implant */
  let r;
  pa5: {
    if (op === 'fdec') { r = await recordFailureDecision(db, req); break pa5; }
    if (op === 'fail' && req.cont) { r = await recordPartialImplantFailure(db, req); break pa5; }
    if (op === 'reimp') { const o = await getRow(db, req.id); const pr = o ? parseJsonOr(o.pros, null) : null; const T = getRequestedTeeth(req), W = (pr && pr.fail && pr.fail.teeth) || [];
      if (pr && (pr.stage !== 'fail' ? findFailureAwaitingRemoval(pr, []) : T.length && (findFailureAwaitingRemoval(pr, T) || (W.length && !W.some(k => T.includes(k)))) /* named, and not the failure that stopped the prosthesis */)) { r = await bookReimplantAfterRemoval(db, o, pr, req); break pa5; } }
    if (op === 'fail') { const r1 = await runProsthesisAction(db, Object.assign({}, req)); if (r1 && r1.ok && req.months) { const o = await getRow(db, req.id), pr = o ? parseJsonOr(o.pros, null) : null; if (pr && pr.fail) { pr.fail.months = parseReimplantMonths(req.months); await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db)]); } }
      if (r1 && r1.ok && req.removed) { const r2 = await runProsthesisAction(db, { id: req.id, op: 'reimp', by: req.by, note: 'ایمپلنت همان روز برداشته شد' }); if (r2 && r2.ok === false) { r = r2; break pa5; } } r = r1; break pa5; }
    r = await runProsthesisAction(db, req);
  }
  /* fix7c B2: the piece the lab made meanwhile */
  if (r && r.ok && op === 'ok' && p0 && p0.pend) {
    const o = await getRow(db, req.id), p = parseJsonOr(o.pros, null) || {}, pd = p.pend || p0.pend, now = nowIso();
    const l = await db.prepare('SELECT id, st, log FROM labs WHERE id=?').bind(String(pd.lid || '')).first();
    if (p.stage === 'lab' && l && ['ready', 'done'].includes(l.st) && getProsthesisPath(getProsthesisType(p)).includes(pd.to)) {
      const ops = [];
      if (l.st === 'done') { const lg = (parseJsonOr(l.log, []) || []).filter(g => !(g.st === 'done' && g.at >= now.slice(0, 16))); ops.push(db.prepare(`UPDATE labs SET st='ready', log=? WHERE id=?`).bind(JSON.stringify(lg.slice(-80)), l.id), bumpLabVersion(db)); }
      p.stage = pd.to; p.at = now; delete p.after; delete p.pend; p.log = (p.log || []).concat([{ k: pd.to, at: now, by: trimToLength(req.by, 60), note: 'کار بعدی از قبل آماده بود' }]).slice(-80);
      ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(p), o.id));
      if (!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='labready' AND done=0`).bind(o.id).first())) ops.push(taskIns(db, o, 'labready', tehranDay(), 'کار لابراتوار آماده است|' + (STAGE_APPOINTMENT_KINDS[pd.to] || 'tryin') + '|' + pd.to));
      ops.push(bumpQueueVersion(db)); await db.batch(ops); r.pros = p;
    } else if (p.pend) { delete p.pend; await db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(p), o.id).run(); }
  }
  return r;
}
/* a prosthesis action with what goes around it; the action itself is runProsthesisActionWithUndo.
   Ops with a part of their own here: «doc» (answered here alone), «stop» (the open balance), «reimp» / «fail» + removed (date of the re-implant),
   «resume» («lab work is ready» task), «pause» / «resume» / «stop» (note on the open lab orders). */
async function prosAct(db, req) {
  /* m22 (3): hand the prosthesis over to another doctor */
  if (req && req.op === 'doc') {
    const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
    const pr = parseJsonOr(o.pros, null); if (!pr || !pr.stage) return { ok: false, error: 'برای این بیمار پرونده‌ی پروتز باز نشده است.' };
    const doc = trimToLength(String(req.doc || '').trim(), 80), why = trimToLength(String(req.note || '').trim(), 200), by = trimToLength(req.by, 60) || '';
    if (doc.length < 2) return { ok: false, error: 'پزشک تازه را انتخاب کنید.' };
    const h = (parseJsonOr(o.data, {}) || {}).h || {}, from = (pr.pdoc && pr.pdoc.name) || h.doc || '';
    if (from === doc) return { ok: false, error: 'پروتز این بیمار همین حالا با «' + doc + '» است.' };
    if (why.length < 3) return { ok: false, error: 'دلیل واگذاری را بنویسید.' };
    const now = nowIso(); pr.pdoc = { name: doc, from, at: now, by, note: why };
    pr.pdocs = (Array.isArray(pr.pdocs) ? pr.pdocs : []).concat([pr.pdoc]).slice(-20);
    pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: 'واگذاری ادامه‌ی پروتز' + (from ? ' از «' + from + '»' : '') + ' به «' + doc + '» — ' + why }]).slice(-80);
    await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db)]);
    return { ok: true, pros: pr, evt: ['واگذاری پروتز به پزشک دیگر', (from ? from + ' ← ' : '') + doc + ' · ' + why] };
  }
  /* ex1: «stop» while the patient still owes for work already done — asks first (EX1|…), then goes on with the manager's / reception's answer */
  const stop = String(req.op || '') === 'stop'; let oStop = null; req._ex1owe = 0; req._ex1parts = null;
  if (stop) { oStop = await getRow(db, req.id);
    if (oStop) { const pr = parseJsonOr(oStop.pros, null); if (pr && pr.stage === 'pause' && !(pr.pause && pr.pause.stop)) { const owe = await getOwedForDoneWork(db, oStop); if (owe > 0) { const parts = await describeOwedByPart(db, oStop, owe); if (!isValidBalanceDecision(req.ex1)) return { ok: false, error: 'EX1|' + owe + '|' + (oStop.name || '') + (parts.text ? '|' + parts.text : '') }; req._ex1owe = owe; req._ex1parts = parts; } } } }
  /* pl11: a «surgery only» patient has no prosthesis here */
  try { const o = await getRow(db, String((req && req.id) || '')); if (o && isImplantOnly(o)) return { ok: false, error: 'این بیمار «فقط ایمپلنت» است؛ پروتز در جای دیگر انجام می‌شود.' }; } catch (e) { }
  /* the action itself */
  const r = await runProsthesisActionWithUndo(db, req); if (r && r.ok && (req.op === 'reimp' || (req.op === 'fail' && req.removed))) await postponeReimplantTask(db, String(req.id || '')).catch(e => console.error('p5 due', e && e.message));
  /* ex1: the balance is waived or a «collect» task is left */
  if (stop && r && r.ok && req._ex1owe) await applyBalanceDecision(db, oStop, req, 'ادامه ندادن درمان پروتز').catch(e => console.error('ex1 apply', e && e.message));
  /* m22 (5): «resume» with a lab piece already ready → the «lab work is ready» task */
  try { if (r && r.ok && req && req.op === 'resume') { const o = await getRow(db, String(req.id || '')), pr = o ? parseJsonOr(o.pros, null) : null;
    if (o && pr && (PROSTHESIS_TEST_STAGES.includes(pr.stage) || pr.stage === 'deliv') && (await listOpenLabOrders(db, o.id)).some(l => l.st === 'ready') && !(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='labready' AND done=0").bind(o.id).first()))
      await db.batch([taskIns(db, o, 'labready', tehranDay(), 'کار لابراتوار آماده است|' + (STAGE_APPOINTMENT_KINDS[pr.stage] || 'tryin') + '|' + pr.stage), bumpQueueVersion(db)]); } } catch (e) { console.error('m22 resume', e && e.message); }
  /* m23 (1): pause / resume / stop is noted on the open lab orders */
  try { const op = req && req.op; if (r && r.ok && (op === 'pause' || op === 'resume' || op === 'stop')) { const plan = String(req.id || ''), now = nowIso(), by = trimToLength(req.by, 60) || '', ops = [];
    const o = await getRow(db, plan), ps = o ? ((parseJsonOr(o.pros, null) || {}).pause || {}) : {};
    const txt = op === 'pause' ? 'پروتز بیمار متوقف شد' + (ps.until ? '؛ تماس دوباره ' + formatJalaliDate(ps.until) : '') + (ps.note ? ' — ' + ps.note : '') + ' (ساخت به تشخیص لابراتوار)' : op === 'stop' ? 'بیمار درمان پروتز را ادامه نمی‌دهد' : 'درمان پروتز بیمار ادامه پیدا کرد';
    for (const l of (await db.prepare("SELECT id, st, log FROM labs WHERE plan=?").bind(plan).all()).results) { if (!UNFINISHED_LAB_STATUSES.includes(l.st)) continue; const log = parseJsonOr(l.log, []) || []; log.push({ st: '', at: now, by, note: txt, lab: 0 }); ops.push(db.prepare('UPDATE labs SET log=? WHERE id=?').bind(JSON.stringify(log.slice(-80)), l.id)); }
    ops.push(bumpLabVersion(db)); await db.batch(ops); } } catch (e) { console.error('m23 pause', e && e.message); }
  return r;
}
