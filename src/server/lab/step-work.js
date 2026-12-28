/* work on one step of a lab order: accept, finish, note, assign, reopen, skip */
/* the step itself: accept, finish, note; for the supervisor also assign, reopen, skip */
async function saveStepWork(db, req) {
  const me = await getLabActor(db, req);
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const steps = await listLabSteps(db, l.id), s = steps.find(x => x.id === String(req.sid || '')); if (!s) return { ok: false, error: 'این مرحله پیدا نشد.' };
  const op = String(req.op || ''), text = trimToLength(req.text, 1000), now = nowIso(), d = parseJsonOr(l.data, {}) || {}, ops = [];
  const defs = await getLabDefinitions(db), dp = defs.depts.find(x => x.id === Number(s.dept)) || { flags: {} };
  if (!me.id) return { ok: false, error: 'برای کار روی مراحل با حساب شخصی خودتان وارد شوید.' };
  if (['done', 'cancel'].includes(l.st)) return { ok: false, error: 'این سفارش بسته شده است.' };
  let logE = null;
  if (op === 'accept' || op === 'done' || op === 'quick') {
    if (!canWorkOnLabStep(me, s)) return { ok: false, error: 'این مرحله در دپارتمان‌های شما نیست.' };
    let st = s.st, accBy = s.acc_by, accAt = s.acc_at;
    if (op === 'accept' || op === 'quick') {
      if (!isLabStepAvailable(steps, s, l.st)) return { ok: false, error: 'نوبت این مرحله نرسیده یا قبلاً پذیرش شده است.' };
      if (op === 'quick' && dp.flags.upload && !me.sup && !(await db.prepare("SELECT 1 x FROM lab_file WHERE lab=? AND uid=? AND done=1 AND del=0 AND at>=? AND (?='' OR kind=?) LIMIT 1").bind(l.id, me.id, getLabStepWaitingSince(steps, s, l), getRequiredLabFileKind(dp), getRequiredLabFileKind(dp)).first())) return { ok: false, error: 'برای پایان کار این بخش باید فایل «' + (LAB_FILE_KIND_LABELS[getRequiredLabFileKind(dp)] || 'این بخش') + '» را خودتان بارگذاری کنید.', needFile: 1, kind: getRequiredLabFileKind(dp) };
      const ra = await db.prepare(`UPDATE lab_step SET st='acc', acc_by=?, acc_name=?, acc_at=? WHERE id=? AND st='pend'`).bind(me.id, me.name, now, s.id).run();
      if (!ra.meta || !ra.meta.changes) return { ok: false, error: 'این مرحله را همین الان شخص دیگری پذیرش کرد.' };
      if (!dp.flags.single && op !== 'quick') { const o2 = []; await queueCurrentLabStepSave(db, l, d, o2); o2.push(bumpQueueVersion(db)); await db.batch(o2); return { ok: true }; }
      st = 'acc'; accBy = me.id; accAt = now;
    }
    if (st !== 'acc') return { ok: false, error: 'اول مرحله را پذیرش کنید.' };
    if (accBy !== me.id && !me.sup) return { ok: false, error: 'این مرحله را شخص دیگری پذیرش کرده است.' };
    if (dp.flags.upload && !me.sup) { const f = await db.prepare("SELECT 1 x FROM lab_file WHERE lab=? AND uid=? AND done=1 AND del=0 AND at>=? AND (?='' OR kind=?) LIMIT 1").bind(l.id, me.id, op === 'quick' ? getLabStepWaitingSince(steps, s, l) : (accAt || now), getRequiredLabFileKind(dp), getRequiredLabFileKind(dp)).first(); if (!f) { if (ops.length) await db.batch(ops); return { ok: false, error: 'برای پایان کار این بخش باید فایل «' + (LAB_FILE_KIND_LABELS[getRequiredLabFileKind(dp)] || 'این بخش') + '» را خودتان بارگذاری کنید.', needFile: 1, kind: getRequiredLabFileKind(dp) }; } }
    ops.push(db.prepare(`UPDATE lab_step SET st='done', done_by=?, done_name=?, done_at=?, note=COALESCE(NULLIF(?,''),note) WHERE id=?`).bind(me.id, me.name, now, text, s.id));
    await db.batch(ops); const o2 = []; const cur = await queueCurrentLabStepSave(db, l, d, o2, null);
    if (cur.all) { const lg = parseJsonOr(l.log, []) || []; lg.push({ st: '', at: now, by: me.name, note: 'همه‌ی مراحل ساخت انجام شد؛ آماده‌ی ارسال', lab: 1 }); o2.push(db.prepare('UPDATE labs SET log=? WHERE id=?').bind(JSON.stringify(lg.slice(-80)), l.id)); }
    o2.push(bumpQueueVersion(db)); await db.batch(o2); return { ok: true, all: cur.all };
  }
  if (op === 'note') { if (!me.sup && !canWorkOnLabStep(me, s)) return { ok: false, error: 'این مرحله در دپارتمان‌های شما نیست.' }; if (!text) return { ok: false, error: 'متن یادداشت را بنویسید.' };
    ops.push(db.prepare('UPDATE lab_step SET note=? WHERE id=?').bind(text, s.id)); await db.batch(ops); const o2 = []; await queueCurrentLabStepSave(db, l, d, o2); await db.batch(o2); return { ok: true }; }
  if (!me.sup) return { ok: false, error: 'این کار فقط با حساب سرپرست لابراتوار ممکن است.' };
  if (op === 'assign') {
    let id = String(req.uid || ''), name = '';
    if (id) { const u = defs.staff.find(x => x.id === id); if (!u) return { ok: false, error: 'کارمند پیدا نشد.' }; name = u.name; }
    ops.push(db.prepare('UPDATE lab_step SET asg=?, asg_name=? WHERE id=?').bind(id || null, name || null, s.id));
    if (/طراح|design|cad/i.test(s.dname)) { if (id) d.designer = { id, name }; else delete d.designer; }
    logE = { st: '', at: now, by: me.name, note: id ? `ارجاع مرحله‌ی «${s.dname}» به ${name}` : `برداشتن ارجاع مرحله‌ی «${s.dname}»`, lab: 1 };
  } else if (op === 'reopen') {
    if (l.st !== 'making') return { ok: false, error: 'فقط در حال ساخت ممکن است.' };
    if (s.st === 'pend') return { ok: false, error: 'این مرحله هنوز انجام نشده.' };
    if (!text) return { ok: false, error: 'دلیل برگشت را بنویسید.' };
    ops.push(await prepareLabReturnInsert(db, l, 'refresh', steps, s, text, me.name));
    steps.filter(x => x.idx >= s.idx && (x.part || '') === (s.part || '')).forEach(x => ops.push(db.prepare(`UPDATE lab_step SET st='pend', acc_by=NULL, acc_name=NULL, acc_at=NULL, done_by=NULL, done_name=NULL, done_at=NULL, dc=NULL WHERE id=?`).bind(x.id)));
    d.rets = (Number(d.rets) || 0) + 1;
    logE = { st: '', at: now, by: me.name, note: `برگشت به مرحله‌ی «${s.dname}»: ${text}`, lab: 1 };
  } else if (op === 'skip') {
    if (s.st === 'done' || s.st === 'skip') return { ok: false, error: 'این مرحله بسته است.' };
    ops.push(db.prepare(`UPDATE lab_step SET st='skip', done_by=?, done_name=?, done_at=?, note=COALESCE(NULLIF(?,''),note) WHERE id=?`).bind(me.id, me.name, now, text, s.id));
    logE = { st: '', at: now, by: me.name, note: `رد شدن از مرحله‌ی «${s.dname}»` + (text ? ': ' + text : ''), lab: 1 };
  } else return { ok: false, error: 'درخواست نامعتبر' };
  await db.batch(ops); const o2 = []; await queueCurrentLabStepSave(db, l, d, o2, logE); o2.push(bumpQueueVersion(db)); await db.batch(o2);
  return { ok: true };
}
/* «نظارت» events of a saved step; s0 = the step before the work */
async function logStepWork(db, req, r, s0) {
  const op = String(req.op || ''), s1 = (await db.prepare('SELECT * FROM lab_step WHERE id=?').bind(s0.id).first()) || s0, o = { step: s0.dname, dept: String(s0.dept) };
  if (op === 'accept') { await recordLabEvent(db, req, s0.lab, 'accept', o); if (s1.st === 'done') await recordLabEvent(db, req, s0.lab, 'done', o); }
  else if (op === 'quick' || op === 'done') await recordLabEvent(db, req, s0.lab, 'done', Object.assign({ detail: trimToLength(req.text, 200) }, o));
  else if (op === 'assign') await recordLabEvent(db, req, s0.lab, 'assign', Object.assign({ detail: s1.asg_name ? 'ارجاع به ' + s1.asg_name : 'برداشتن ارجاع' }, o));
  else if (op === 'reopen') await recordLabEvent(db, req, s0.lab, 'reopen', Object.assign({ detail: trimToLength(req.text, 300) }, o));
  else if (op === 'skip') await recordLabEvent(db, req, s0.lab, 'skip', Object.assign({ detail: trimToLength(req.text, 300) }, o));
  else if (op === 'note') await recordLabEvent(db, req, s0.lab, 'note', Object.assign({ detail: trimToLength(req.text, 300) }, o));
  if (r.all) await recordLabEvent(db, req, s0.lab, 'alldone', { detail: 'همه‌ی مراحل انجام شد؛ آماده‌ی ارسال' });
}
/* a department that requires a test: the step is finished only after a «ارسال جهت تست» in its own turn */
async function checkTestSentInTurn(db, req) {
  try { const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first();
    if (l) { const steps = await listLabSteps(db, l.id), s = steps.find(x => x.id === String(req.sid || '')); if (s && (s.st === 'pend' || s.st === 'acc')) { const dp = ((await getLabDefinitions(db)).depts || []).find(d => d.id === Number(s.dept));
      if (dp && dp.flags && dp.flags.test) { const since = getLabStepWaitingSince(steps, s, l), lg = parseJsonOr(l.log, []) || [];
        if (!lg.some(g => g && /^ارسال جهت تست/.test(String(g.note || '')) && String(g.at || '') >= since)) return { ok: false, error: 'دپارتمان «' + (s.dname || dp.name) + '» باید پیش از تکمیل «ارسال جهت تست» شود؛ اول از منوی سفارش «ارسال جهت تست» را ثبت کنید.' }; } } } } catch (e) { console.error('m26 labStep', e && e.message); }
  return null;
}
/* a reopened step of such a department needs a new «ارسال جهت تست» after it was reopened */
async function checkTestSentAfterReopen(db, lid, sid) {
  try { if (lid && sid) { const l = await db.prepare('SELECT id, data, log FROM labs WHERE id=?').bind(lid).first(); const d = l ? (parseJsonOr(l.data, {}) || {}) : {}, at = d.reop && d.reop[sid];
    if (at) { const s = await db.prepare('SELECT dept, dname, st FROM lab_step WHERE id=? AND lab=?').bind(sid, lid).first();
      if (s && (s.st === 'pend' || s.st === 'acc')) { const dp = ((await getLabDefinitions(db)).depts || []).find(x => x.id === Number(s.dept));
        if (dp && dp.flags && dp.flags.test && !(parseJsonOr(l.log, []) || []).some(g => g && /^ارسال جهت تست/.test(String(g.note || '')) && String(g.at || '') >= at)) return { ok: false, error: 'مرحله‌ی «' + (s.dname || dp.name) + '» دوباره باز شده است؛ پیش از تکمیل، «ارسال جهت تست» را دوباره ثبت کنید.' }; } } } } catch (e) { console.error('m30 labStep', e && e.message); }
  return null;
}
/* remembers when a step was reopened */
async function markStepReopened(db, lid, sid) {
  try { if (lid && sid) { const l = await db.prepare('SELECT id, data FROM labs WHERE id=?').bind(lid).first(); if (l) { const d = parseJsonOr(l.data, {}) || {}; d.reop = d.reop && typeof d.reop === 'object' ? d.reop : {}; d.reop[sid] = nowIso(); const ks = Object.keys(d.reop); if (ks.length > 60) delete d.reop[ks[0]];
    await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d), l.id).run(); } } } catch (e) { console.error('m30 reopen', e && e.message); }
}
/* work on a step needs a referral: a step that is not referred goes to the one who already accepted it, or to reception / the supervisor who works on it now */
async function checkStepReferral(db, req, s0) {
  if (isFinalShipmentStep(s0)) return { ok: false, error: 'مرحله‌ی «' + s0.dname + '» پذیرش ندارد؛ سفارش خودکار به «آماده‌ی خروج» می‌رود.' };
  if (!s0.asg) {
    const me = await getLabActor(db, req);
    if (s0.st === 'acc' && isPersonalLabUserId(s0.acc_by)) await db.prepare('UPDATE lab_step SET asg=?, asg_name=? WHERE id=?').bind(s0.acc_by, s0.acc_name || '', s0.id).run();
    else if (s0.st === 'pend' && isPersonalLabUserId(me.id) && (me.recep || me.sup)) await db.prepare('UPDATE lab_step SET asg=?, asg_name=? WHERE id=?').bind(me.id, me.name || '', s0.id).run();
    else return { ok: false, error: 'این مرحله هنوز به کسی ارجاع نشده است؛ اول انجام‌دهنده را تعیین کنید.', needAsg: 1 };
  }
  return null;
}
/* runLabStepOp: work on one step of an order. A plain lab employee works only on the orders referred to him and never assigns. */
async function runLabStepOp(db, req) {
  const op = String((req && req.op) || ''), lid = String((req && req.lid) || ''), sid = String((req && req.sid) || '');
  if (op === 'goto') { await removeObsoleteLabSteps(db); return moveLabOrderToStep(db, req); }
  const emp = await getPlainLabEmployee(db, req);
  if (emp && !req._m40in) { if (op === 'assign') return LAB_SECTION_DENIED; if (!(await canAccessLabOrder(db, emp, req.lid))) return LAB_ORDER_NOT_REFERRED; req._m40in = 1; }
  await removeObsoleteLabSteps(db);
  const step = await db.prepare('SELECT * FROM lab_step WHERE id=? AND lab=?').bind(sid, lid).first();
  if (op === 'back') return returnLabStepToReception(db, req, step);
  if (op === 'assign') return assignLabStep(db, req, step);
  const finish = op === 'done' || op === 'quick', work = finish || op === 'accept';
  if (step && work) { const e = await checkStepReferral(db, req, step); if (e) return e; }
  if (finish) { const e = (await checkTestSentAfterReopen(db, lid, sid)) || (await checkTestSentInTurn(db, req)); if (e) return e; }
  const s0 = await db.prepare('SELECT * FROM lab_step WHERE id=?').bind(String(req.sid || '')).first();
  const r = await saveStepWork(db, req);
  if (!r || !r.ok) return r;
  if (s0) await logStepWork(db, req, r, s0);
  if (finish || op === 'skip') await endStepOutsourcing(db, req);
  if (op === 'reopen') await markStepReopened(db, lid, sid);
  if (req.lid) {
    try { const cur = await advanceLabReferrals(db, req.lid, { next: work ? req.next : '', sid: work ? req.nextSid : '' });
      if (cur && work) { if (cur.all && !r.all) await recordLabEvent(db, req, req.lid, 'alldone', { detail: 'همه‌ی مراحل انجام شد؛ آماده‌ی خروج' }); r.all = cur.all; } } catch (e) { console.error('m36 after step', e && e.message); }
  }
  return r;
}
