/* changing the path of one lab order in the making: adding a stage, deleting a waiting stage, a stage parallel with the one before it */
/* ---------- owner, 2026-12-27: like the lab's other site, reception or the lab supervisor changes the stages of an order from its page. Only the path
   changes: money, files, teeth and the finished stages are not touched. Every change is written in the order's history and in «نظارت».
   Stages that stand together with the same grp are parallel; a new group always gets a number no stage of the order has, so parts never share one. ---------- */
const areParallelLabSteps = (a, b) => !!a && !!b && a.grp > 0 && a.grp === b.grp;
const nextLabStepGroup = steps => Math.max(0, ...steps.map(x => Number(x.grp) || 0)) + 1;
/* the order, its data and the chosen stage among the stages of its part (P, in order); { error } when the change is not allowed */
async function loadOrderForStageChange(db, req, me) {
  if (!me.sup && !me.recep) return { error: 'تغییر مراحل با حساب پذیرش یا سرپرست لابراتوار است.' };
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { error: 'این سفارش پیدا نشد.' };
  const d = parseJsonOr(l.data, {}) || {};
  if (l.st !== 'making' || d.del) return { error: 'فقط برای کار در حال ساخت.' };
  const steps = await listLabSteps(db, l.id), s = steps.find(x => x.id === String(req.sid || '')); if (!s) return { error: 'این مرحله پیدا نشد؛ صفحه را تازه کنید.' };
  const P = steps.filter(x => (x.part || '') === (s.part || '')).sort((a, b) => a.idx - b.idx);
  const part = s.part && (Array.isArray(d.parts) ? d.parts : []).find(p => p.p === s.part);
  return { l, d, steps, s, P, i: P.indexOf(s), partText: part ? ' (بخش «' + part.label + '»)' : '', who: me.shared ? SHARED_LAB_LOGIN_NAME : (me.name || SHARED_LAB_LOGIN_NAME) };
}
/* history line, current stage and versions; the event for «نظارت» goes back to the caller */
async function saveOrderStageChange(db, c, act, step, detail) {
  const o = []; await queueCurrentLabStepSave(db, c.l, c.d, o, { st: '', at: nowIso(), by: c.who, note: detail, lab: 1 }); o.push(bumpQueueVersion(db)); await db.batch(o);
  return { ok: true, event: { act, step: step.dname, dept: String(step.dept), detail } };
}
/* a new stage before / after a stage; parallel stages stay together, so it goes before or after all of them. Nothing already finished may stand after it */
async function addLabOrderStage(db, req, me) {
  const c = await loadOrderForStageChange(db, req, me); if (c.error) return { ok: false, error: c.error };
  const { l, s, P, i } = c, before = req.at === 'before';
  const dp = (await getLabDefinitions(db)).depts.find(x => x.id === Number(req.dept) && x.active); if (!dp) return { ok: false, error: 'دپارتمان مرحله‌ی تازه را انتخاب کنید.' };
  if (isFinalShipmentStep(dp)) return { ok: false, error: '«' + dp.name + '» خودکار انجام می‌شود و جداگانه اضافه نمی‌شود.' };
  let j = i, pos;
  if (before) {
    if (isLabStepFinished(s)) return { ok: false, error: 'پیش از مرحله‌ی تمام‌شده مرحله اضافه نمی‌شود.' };
    while (areParallelLabSteps(P[j - 1], s) && !isLabStepFinished(P[j - 1])) j--;
    pos = P[j].idx;
  } else {
    if (isFinalShipmentStep(s)) return { ok: false, error: 'بعد از «' + s.dname + '» مرحله‌ای نمی‌آید؛ جای دیگری را انتخاب کنید.' };
    while (areParallelLabSteps(P[j + 1], s)) j++;
    const next = P[j + 1]; if (isLabStepFinished(s) && next && isLabStepFinished(next) && !isFinalShipmentStep(next)) return { ok: false, error: 'کار از این‌جا جلوتر رفته است؛ جای دیگری را انتخاب کنید.' };
    pos = P[j].idx + 1;
  }
  const id = uuid(), later = P.filter(x => x.idx >= pos), taken = later.filter(x => x.st === 'acc');
  const ops = [db.prepare('UPDATE lab_step SET idx=idx+1 WHERE lab=? AND idx>=?').bind(l.id, pos),
    db.prepare('INSERT INTO lab_step (id,lab,idx,dept,dname,grp,st,part) VALUES (?,?,?,?,?,?,?,?)').bind(id, l.id, pos, dp.id, dp.name, 0, 'pend', s.part || null)];
  /* a later stage already started waits again for its turn, with the same person; «ارسال کار نهایی» that closed itself opens again */
  taken.forEach(x => ops.push(db.prepare(`UPDATE lab_step SET st='pend', asg=COALESCE(NULLIF(asg,''),?), asg_name=COALESCE(NULLIF(asg_name,''),?), acc_by=NULL, acc_name=NULL, acc_at=NULL WHERE id=?`).bind(isPersonalLabUserId(x.acc_by) ? x.acc_by : null, isPersonalLabUserId(x.acc_by) ? x.acc_name : null, x.id)));
  later.filter(x => isFinalShipmentStep(x) && isLabStepFinished(x)).forEach(x => ops.push(db.prepare(`UPDATE lab_step SET st='pend', done_by=NULL, done_name=NULL, done_at=NULL WHERE id=?`).bind(x.id)));
  await db.batch(ops);
  const note = trimToLength(String(req.note || '').trim(), 300);
  const r = await saveOrderStageChange(db, c, 'stageAdd', { dname: dp.name, dept: dp.id }, 'اضافه کردن مرحله‌ی «' + dp.name + '» ' + (before ? 'پیش از' : 'بعد از') + ' «' + s.dname + '»' + c.partText + (taken.length ? ' · ' + taken.map(x => '«' + x.dname + '»' + (x.acc_name ? ' در دست ' + x.acc_name : '')).join('، ') + ' دوباره در نوبت شد' : '') + (note ? ' — ' + note : ''));
  return Object.assign(r, { sid: id });
}
/* only a stage nobody has started, and never the last open one of its part (that one is finished or passed, not deleted) */
async function deleteLabOrderStage(db, req, me) {
  const c = await loadOrderForStageChange(db, req, me); if (c.error) return { ok: false, error: c.error };
  const { l, d, s, P } = c;
  if (isLabStepFinished(s)) return { ok: false, error: 'مرحله‌ی «' + s.dname + '» تمام شده است و حذف نمی‌شود.' };
  if (s.st !== 'pend' || Number(s.dc) > 0) return { ok: false, error: 'کار مرحله‌ی «' + s.dname + '» شروع شده است و حذف نمی‌شود.' };
  if (isFinalShipmentStep(s)) return { ok: false, error: '«' + s.dname + '» خودکار انجام می‌شود و حذف نمی‌شود.' };
  if (!P.some(x => x !== s && !isLabStepFinished(x) && !isFinalShipmentStep(x))) return { ok: false, error: '«' + s.dname + '» تنها مرحله‌ی باقی‌مانده است و حذف نمی‌شود؛ آن را تکمیل کنید یا «رد شدن» را بزنید.' };
  const x = await db.prepare(`DELETE FROM lab_step WHERE id=? AND lab=? AND st='pend'`).bind(s.id, l.id).run(); if (!x.meta || !x.meta.changes) return { ok: false, error: 'این مرحله همین الان تغییر کرد؛ صفحه را تازه کنید.' };
  const mates = P.filter(t => t !== s && areParallelLabSteps(t, s)), ops = [db.prepare('UPDATE lab_step SET idx=idx-1 WHERE lab=? AND idx>?').bind(l.id, s.idx)];
  if (mates.length === 1) ops.push(db.prepare('UPDATE lab_step SET grp=0 WHERE id=?').bind(mates[0].id));
  await db.batch(ops);
  if (Array.isArray(d.noauto)) d.noauto = d.noauto.filter(id => id !== s.id);
  if (d.reop && typeof d.reop === 'object') delete d.reop[s.id];
  if (d.back && d.back.sid === s.id) delete d.back;
  return saveOrderStageChange(db, c, 'stageDel', s, 'حذف مرحله‌ی «' + s.dname + '»' + c.partText + (s.asg_name ? ' · ارجاع ' + s.asg_name + ' برداشته شد' : '') + (s.note ? ' · یادداشت مرحله: ' + s.note : '') + closeOutsourcingOfSteps(d, [s.id], c.who));
}
/* on = the stage is done together with the stage before it (their groups become one); off = it waits again for the stages before it */
async function setLabOrderStageParallel(db, req, me) {
  const c = await loadOrderForStageChange(db, req, me); if (c.error) return { ok: false, error: c.error };
  const { steps, s, P, i } = c, p = P[i - 1], started = x => x.st !== 'pend' || Number(x.dc) > 0;
  let a = i - 1, b = i; while (a > 0 && areParallelLabSteps(P[a - 1], p)) a--; while (areParallelLabSteps(P[b + 1], s)) b++;
  const head = P.slice(Math.max(0, a), i), tail = P.slice(i, b + 1), put = (L, g) => L.map(x => db.prepare('UPDATE lab_step SET grp=? WHERE id=?').bind(g, x.id));
  if (!p) return { ok: false, error: '«' + s.dname + '» اولین مرحله است و مرحله‌ای پیش از آن نیست.' };
  if (req.on) {
    if (areParallelLabSteps(p, s)) return { ok: true, same: true };
    if (isFinalShipmentStep(s) || isFinalShipmentStep(p)) return { ok: false, error: '«ارسال کار نهایی» موازی نمی‌شود.' };
    if (started(s)) return { ok: false, error: 'کار مرحله‌ی «' + s.dname + '» شروع شده یا تمام شده است.' };
    if (isLabStepFinished(p)) return { ok: false, error: 'مرحله‌ی قبل («' + p.dname + '») تمام شده است؛ موازی کردن لازم نیست.' };
    await db.batch(put(head.concat(tail), nextLabStepGroup(steps)));
    return saveOrderStageChange(db, c, 'stagePar', s, 'مرحله‌ی «' + s.dname + '» موازی با «' + p.dname + '» شد' + c.partText);
  }
  if (!areParallelLabSteps(p, s)) return { ok: true, same: true };
  if (tail.some(started) && head.some(x => !isLabStepFinished(x))) return { ok: false, error: 'کار «' + tail.find(started).dname + '» شروع شده است؛ تا تمام شدن مرحله‌ی قبل، موازی می‌ماند.' };
  await db.batch(put(head, head.length > 1 ? s.grp : 0).concat(put(tail, tail.length > 1 ? nextLabStepGroup(steps) : 0)));
  return saveOrderStageChange(db, c, 'stagePar', s, 'مرحله‌ی «' + s.dname + '» دیگر موازی نیست و بعد از «' + p.dname + '» انجام می‌شود' + c.partText);
}
