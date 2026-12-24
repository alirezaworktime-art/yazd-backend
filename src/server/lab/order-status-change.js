/* changing the status of a lab order, with its checks and its effect on the prosthesis case */
/* writes the new status / note of the order and moves the prosthesis case with it */
async function saveLabStatus(db, req, role) {
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first();
  if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const st = LAB_ORDER_STATUSES.includes(req.st) ? req.st : '';
  const LABOK = { recv: 1, making: 1, ready: 1 }, CLINOK = { redo: 1, done: 1, cancel: 1, new: 1 };
  if (st && (role === 'lab' ? !LABOK[st] : !CLINOK[st])) return { ok: false, error: 'این تغییر وضعیت برای شما مجاز نیست.' };
  if (role === 'lab' && (l.st === 'done' || l.st === 'cancel')) return { ok: false, error: 'این سفارش بسته شده است.' };
  const changed = !!st && st !== l.st;
  const note = trimToLength(req.note, 500);
  if (!st && !note) return { ok: true };
  if (role === 'lab' && (st === 'recv' || st === 'making')) return { ok: false, error: 'برای شروع کار از «دریافت و شروع کار» استفاده کنید.' };
  if (role === 'lab' && st === 'ready' && l.st !== 'making') return { ok: false, error: 'این کار در حال ساخت نیست؛ برای کار برگشتی اول «دریافت و شروع کار» را بزنید.' };
  if (role === 'lab' && st === 'ready') { const S = await listLabSteps(db, l.id), me = await getLabActor(db, req); if (!S.length) return { ok: false, error: 'اول «دریافت و شروع کار» را بزنید.' }; if (!me.recep && !me.sup) return { ok: false, error: 'ارسال با حساب پذیرش یا سرپرست لابراتوار است.' }; if (!S.every(isLabStepFinished) && !me.sup) return { ok: false, error: 'همه‌ی مراحل ساخت هنوز انجام نشده است.' }; }
  if (st === 'redo' && role !== 'lab' && changed) { await (await prepareLabReturnInsert(db, l, 'client_return', await listLabSteps(db, l.id), null, note, req.by)).run(); }
  const now = nowIso(), log = parseJsonOr(l.log, []);
  log.push({ st: st || '', at: now, by: trimToLength(req.by, 60) || (role === 'lab' ? 'لابراتوار' : ''), note, lab: role === 'lab' ? 1 : 0 });
  const ops = [db.prepare('UPDATE labs SET st=?, upd=?, log=?, due=? WHERE id=?').bind(st || l.st, now, JSON.stringify(log.slice(-80)), (role !== 'lab' && isDay(req.due)) ? req.due : l.due, l.id), bumpLabVersion(db), bumpQueueVersion(db)];
  const o = await getRow(db, l.plan);
  if (o && changed && (o.pros || role !== 'lab')) {
    const pr = parseJsonOr(o.pros, null) || { log: [] }; pr.log = pr.log || [];
    if (pr.stage === 'done' || pr.stage === 'fail') { await db.batch(ops); return { ok: true }; }
    const lf = (parseJsonOr(l.data, {}) || {}).for; const to = st === 'ready' ? (lf === 'abut' ? 'rabt' : LAB_ORDER_PURPOSES.includes(lf) ? lf : 'tryin') : st === 'redo' ? 'lab' : '';
    if (pr.stage === 'pause') { if (st === 'ready') { pr.prev = to; ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id)); } await db.batch(ops); return { ok: true }; }
    if (st === 'redo' && role !== 'lab' && PROSTHESIS_TEST_STAGES.includes(pr.stage)) { pr.redo = pr.redo || {}; const rn = (Number(pr.redo[pr.stage]) || 0) + 1; pr.redo[pr.stage] = rn; pr.after = pr.stage; const ld = parseJsonOr(l.data, {}) || {}; ld.redo = rn; ld.redoFor = pr.stage; ld.for = ld.for === 'abut' ? 'abut' : pr.stage; if (note) ld.redoNote = note; ops.push(db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(ld), l.id)); }
    if (st === 'ready') delete pr.after; if (to) delete pr.wait;
    if (to && pr.stage !== to) { const pv = pr.stage; pr.stage = to; pr.at = now; syncToothStages(pr, pv); pr.log.push({ k: to, at: now, by: role === 'lab' ? 'لابراتوار' : trimToLength(req.by, 60), note: st === 'ready' ? 'کار از لابراتوار آماده شد' : 'برگشت به لابراتوار برای اصلاح' }); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id)); }
    if (st === 'ready' && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='labready' AND done=0`).bind(o.id).first())) ops.push(taskIns(db, o, 'labready', tehranDay(), 'کار لابراتوار آماده است|' + (STAGE_APPOINTMENT_KINDS[to] || 'tryin') + '|' + to));
  }
  await db.batch(ops);
  return { ok: true };
}
/* what the status change must not do to the case: the lab's own work never moves it, a temporary keeps the stage, a piece that is ready while a test
   decision is pending waits, a stage off the patient's path becomes «تست رزین»; a return / cancel closes «کار لابراتوار آماده است» */
async function changeLabStatus(db, req, role) {
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first();
  if (!l || !l.plan) return saveLabStatus(db, req, role);
  const d = parseJsonOr(l.data, {}) || {}, o0 = await getRow(db, l.plan), p0s = o0 ? o0.pros : null, p0 = parseJsonOr(p0s, null), t0 = nowIso();
  const st = LAB_ORDER_STATUSES.includes(req.st) ? req.st : '', changed = !!st && st !== l.st;
  const r = await saveLabStatus(db, req, role);
  if (!r || r.ok === false || !changed || !o0) return r;
  const o1 = await getRow(db, l.plan), p1 = parseJsonOr(o1 && o1.pros, null), ops = [];
  if (d.byLab) { /* the lab's own work never moves the clinic's prosthesis */
    if ((o1.pros || null) !== (p0s || null)) ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(p0s || null, l.plan));
    ops.push(db.prepare(`DELETE FROM tasks WHERE plan=? AND kind='labready' AND done=0 AND created>=?`).bind(l.plan, t0));
  } else if (d.for === 'tmp') { /* the temporary keeps the stage; its «ready» asks for the temporary delivery */
    if (p0 && p1) { const q = p0; q.log = (p1.log || []).filter(g => !(g.at >= t0 && g.k !== q.stage)).concat(st === 'ready' ? [{ k: q.stage, at: nowIso(), by: role === 'lab' ? 'لابراتوار' : trimToLength(req.by, 60), note: 'پروتز موقت از لابراتوار آماده شد' }] : []).slice(-80); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(q), l.plan)); }
    if (st === 'ready' && p0 && TEMPORARY_PROSTHESIS_STAGES.includes(p0.stage)) ops.push(db.prepare(`UPDATE tasks SET info=? WHERE plan=? AND kind='labready' AND done=0`).bind('کار لابراتوار آماده است (پروتز موقت)|deliv|tmpx', l.plan));
    else ops.push(db.prepare(`DELETE FROM tasks WHERE plan=? AND kind='labready' AND done=0 AND created>=?`).bind(l.plan, t0));
  } else {
    if (role !== 'lab' && (st === 'redo' || st === 'cancel') && !(await db.prepare(`SELECT id FROM labs WHERE plan=? AND st='ready' LIMIT 1`).bind(l.plan).first()))
      ops.push(closeTasks(db, l.plan, ['labready'], st === 'redo' ? 'برگشت به لابراتوار برای اصلاح' : 'سفارش لابراتوار لغو شد'));
    if (p1 && st === 'ready') {
      let ch = false;
      if (p0 && p0.wait && PROSTHESIS_TEST_STAGES.includes(p0.stage) && p1.stage !== p0.stage) { p1.pend = { lid: l.id, to: p1.stage }; p1.stage = p0.stage; p1.at = p0.at; p1.wait = p0.wait; p1.log = (p1.log || []).concat([{ k: p0.stage, at: nowIso(), by: 'لابراتوار', note: 'کار بعدی (' + getProsthesisStageLabel(p1.pend.to) + ') آماده شد؛ بعد از ثبت نتیجه‌ی تست' }]).slice(-80); ch = true; }
      if (PROSTHESIS_TEST_STAGES.includes(p1.stage) && !getProsthesisPath(getProsthesisType(p1)).includes(p1.stage)) { const was = p1.stage; p1.stage = 'tryin'; p1.log = (p1.log || []).concat([{ k: 'tryin', at: nowIso(), by: 'لابراتوار', note: 'مرحله‌ی «' + getProsthesisStageLabel(was) + '» در مسیر «' + PROSTHESIS_TYPE_LABELS[getProsthesisType(p1)] + '» نیست؛ تست رزین' }]).slice(-80); ch = true; }
      if (ch) ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(p1), l.plan));
    }
  }
  if (ops.length) { ops.push(bumpQueueVersion(db)); await db.batch(ops); }
  return r;
}
/* the clinic cancelled the order or took a ready one back: the case and its «کار لابراتوار آماده است» task follow. l0 = the order before the change */
async function followClinicCancelOrReopen(db, req, role, r, l0) {
  try { if (r && r.ok && l0 && l0.plan && role !== 'lab' && req.st && req.st !== l0.st && (req.st === 'cancel' || req.st === 'new')) {
    const o = await getRow(db, l0.plan), pr = o ? parseJsonOr(o.pros, null) : null;
    if (o && pr && pr.stage && !['done', 'fail', 'pause'].includes(pr.stage)) { const now = nowIso(), by = trimToLength(req.by, 60) || '', ops = [];
      if (req.st === 'new' && l0.st === 'ready') { /* the work went back to the lab: the patient is not waiting for a try-in any more */
        const lf = (parseJsonOr(l0.data, {}) || {}).for, to = lf === 'abut' ? 'rabt' : LAB_ORDER_PURPOSES.includes(lf) ? lf : 'tryin';
        if (pr.stage === to) { pr.after = to; pr.stage = 'lab'; pr.at = now; delete pr.wait; pr.log = (pr.log || []).concat([{ k: 'lab', at: now, by, note: 'سفارش آماده به لابراتوار برگشت؛ نوبت تست لازم نیست' }]).slice(-80); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id)); }
        if (!(await listOpenLabOrders(db, o.id)).some(x => x.st === 'ready')) ops.push(closeTasks(db, o.id, ['labready'], 'سفارش به لابراتوار برگشت'));
      }
      if (req.st === 'cancel' && pr.stage === 'lab' && !(await listOpenLabOrders(db, o.id)).length) { /* nothing is being made: the doctor has to order again */
        pr.log = (pr.log || []).concat([{ k: 'lab', at: now, by, note: 'سفارش لابراتوار لغو شد؛ سفارش تازه لازم است' }]).slice(-80); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id));
      }
      if (ops.length) { ops.push(bumpQueueVersion(db)); await db.batch(ops); } } } } catch (e) { console.error('m22 labSet', e && e.message); }
}
/* a change by the clinic: a delivery date in the past needs a confirmation; «اصلاح» on an order the lab has not started is an edit of the order, not a
   return. Gives the answer when the request ends here, else null. */
async function checkClinicLabChange(db, req) {
  let l0 = null; try { l0 = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); } catch (e) { }
  if (l0 && isDay(req.due) && req.due !== l0.due) { const e = checkPastDueDate(req); if (e) return e; }
  if (l0 && req.st === 'redo' && (l0.st === 'new' || l0.st === 'recv') && !(await listLabSteps(db, l0.id)).length) { /* the lab has not touched it: edit, not a return */
    const note = trimToLength(req.note, 500), now = nowIso(), by = trimToLength(req.by, 60) || '', d = parseJsonOr(l0.data, {}) || {}, log = parseJsonOr(l0.log, []) || [];
    if (!note) return { ok: false, error: 'بنویسید چه اصلاحی لازم است.' };
    d.note = trimToLength((d.note ? d.note + '\n' : '') + 'اصلاح: ' + note, 1000);
    d.edits = (Number(d.edits) || 0) + 1; d.editLog = (d.editLog || []).concat([{ at: now, by, ch: [{ k: 'note', l: 'اصلاح پیش از شروع لابراتوار', o: '', n: note }] }]).slice(-30);
    log.push({ st: '', at: now, by, note: 'اصلاح سفارش پیش از شروع لابراتوار (برگشتی نیست): ' + note, lab: 0 });
    await db.batch([db.prepare('UPDATE labs SET data=?, log=?, upd=?, due=? WHERE id=?').bind(JSON.stringify(d), JSON.stringify(log.slice(-80)), now, isDay(req.due) ? req.due : l0.due, l0.id), bumpLabVersion(db), bumpQueueVersion(db)]);
    req.st = ''; req.note = 'اصلاح پیش از شروع لابراتوار: ' + note;
    return { ok: true, edit0: 1 };
  }
  return null;
}
/* the steps closed automatically without a person get the name of the one who sent the work */
async function nameSenderOnAutoSteps(db, req) {
  try { const me = await getLabActor(db, req); await db.prepare(`UPDATE lab_step SET done_by=?, done_name=?, done_at=? WHERE lab=? AND done_by='system' AND st='done' AND note='بدون پذیرش'`).bind(me.id || 'shared', me.name || 'لابراتوار', nowIso(), String(req.lid || '')).run(); } catch (e) { }
}
/* updateLabOrderStatus: status, note or date of a lab order, by the clinic or the lab. Not for a plain lab employee when called directly (req._m40in marks a call
   made from inside an allowed step operation). */
async function updateLabOrderStatus(db, req, role) {
  if (req && !req._m40in && await getPlainLabEmployee(db, req)) return LAB_SECTION_DENIED;
  if (req && role !== 'lab') { const early = await checkClinicLabChange(db, req); if (early) return early; }
  let l0 = null; try { l0 = await db.prepare('SELECT id, plan, st, data FROM labs WHERE id=?').bind(String((req && req.lid) || '')).first(); } catch (e) { }
  const was = await db.prepare('SELECT st FROM labs WHERE id=?').bind(String(req.lid || '')).first();
  const r = await changeLabStatus(db, req, role);
  if (r && r.ok && was && req.st && req.st !== was.st) { const A = { ready: 'send', redo: 'clientRedo', done: 'deliv', cancel: 'cancel', new: 'reopenClin' }[req.st]; if (A) await recordLabEvent(db, req, req.lid, A, { detail: trimToLength(req.note, 300) }); }
  await followClinicCancelOrReopen(db, req, role, r, l0);
  if (r && r.ok && role === 'lab' && req.st === 'ready') await nameSenderOnAutoSteps(db, req);
  return r;
}
