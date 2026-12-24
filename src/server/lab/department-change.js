/* moving an accepted / waiting step of a lab order to another department */
async function changeLabStepDepartment(db, req, me, sup) {
  if (!sup && !me.recep) return { ok: false, error: 'تغییر دپارتمان با حساب سرپرست یا پذیرش لابراتوار است.' };
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  if (l.st !== 'making') return { ok: false, error: 'فقط برای کار در حال ساخت.' };
  const steps = await listLabSteps(db, l.id), s = steps.find(x => x.id === String(req.sid || '')); if (!s) return { ok: false, error: 'این مرحله پیدا نشد.' };
  if (!(s.st === 'acc' || isLabStepAvailable(steps, s, l.st))) return { ok: false, error: 'فقط مرحله‌ای که پذیرش شده یا در نوبت است.' };
  const D = await getLabDefinitions(db), dp = D.depts.find(x => x.id === Number(req.dept) && x.active); if (!dp) return { ok: false, error: 'دپارتمان تازه را انتخاب کنید.' };
  const mode = req.mode === 'insert' ? 'insert' : 'replace', part = s.part || '', now = nowIso(), ops = [], who = me.shared ? SHARED_LAB_LOGIN_NAME : (me.name || SHARED_LAB_LOGIN_NAME);
  const clear = id => db.prepare(`UPDATE lab_step SET st='pend', acc_by=NULL, acc_name=NULL, acc_at=NULL, asg=NULL, asg_name=NULL, dc=NULL WHERE id=?`).bind(id);
  let detail = '', skipped = [];
  if (mode === 'replace') {
    const cont = req.cont === undefined || req.cont === '' || req.cont === null ? null : Number(req.cont);
    if (cont !== null && !steps.some(x => x.idx === cont && (x.part || '') === part && x.idx > s.idx)) return { ok: false, error: 'مرحله‌ی ادامه درست نیست.' };
    if (dp.id === Number(s.dept) && cont === null) return { ok: false, error: 'همین دپارتمان است؛ دپارتمان دیگری انتخاب کنید.' };
    ops.push(db.prepare(`UPDATE lab_step SET dept=?, dname=?, st='pend', acc_by=NULL, acc_name=NULL, acc_at=NULL, asg=NULL, asg_name=NULL, dc=NULL WHERE id=?`).bind(dp.id, dp.name, s.id));
    if (cont !== null) { skipped = steps.filter(x => (x.part || '') === part && x.idx > s.idx && x.idx < cont && x.st === 'pend');
      skipped.forEach(x => ops.push(db.prepare(`UPDATE lab_step SET st='skip', done_by=?, done_name=?, done_at=?, note=? WHERE id=?`).bind(me.id || 'shared', who, now, 'رد شد با تغییر دپارتمان', x.id))); }
    detail = `«${s.dname}» ← «${dp.name}»` + (s.st === 'acc' && s.acc_name ? ' · پذیرش ' + s.acc_name + ' برداشته شد' : '') + (skipped.length ? ' · ادامه از «' + steps.find(x => x.idx === cont).dname + '» (رد شد: ' + skipped.map(x => x.dname).join('، ') + ')' : '');
  } else {
    ops.push(db.prepare('UPDATE lab_step SET idx=idx+1 WHERE lab=? AND idx>=?').bind(l.id, s.idx), clear(s.id),
      db.prepare('INSERT INTO lab_step (id,lab,idx,dept,dname,grp,st,part) VALUES (?,?,?,?,?,?,?,?)').bind(uuid(), l.id, s.idx, dp.id, dp.name, 0, 'pend', part || null));
    detail = `مرحله‌ی اضافه «${dp.name}» پیش از «${s.dname}»` + (s.st === 'acc' && s.acc_name ? ' · پذیرش ' + s.acc_name + ' برداشته شد' : '');
  }
  const note = trimToLength(req.note, 300); if (note) detail += ' — ' + note;
  await db.batch(ops); const d = parseJsonOr(l.data, {}) || {}, o2 = []; detail += closeOutsourcingOfSteps(d, skipped.map(x => x.id), who);
  await queueCurrentLabStepSave(db, l, d, o2, { st: '', at: now, by: who, note: 'تغییر دپارتمان: ' + detail, lab: 1 }); o2.push(bumpQueueVersion(db)); await db.batch(o2);
  return { ok: true, _l8: { act: 'dept', step: s.dname, dept: String(dp.id), detail } };
}
