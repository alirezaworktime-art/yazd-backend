/* where each request of the lab cartable goes, and what a plain lab employee may call */
/* boxes, events, processes and accounts under a center; every other operation goes to runLabOfficeOp and leaves its «نظارت» events */
async function runLabOpWithEvents(db, req, role) {
  await initLabSupervisionTables(db);
  const op = String(req.op || ''), me = await getLabActor(db, req), sup = role === 'manager' || (role === 'lab' && me.sup);
  const need = () => sup ? null : { ok: false, error: 'این کار با حساب سرپرست لابراتوار است.' };
  if (op === 'boxes') { const x = await listLabBoxesWithWorks(db); return Object.assign({ ok: true }, x); }
  if (op === 'ev') { const e = need(); if (e) return e; return listLabEvents(db, req); }
  if (op === 'deptChange') { const r = await changeLabStepDepartment(db, req, me, sup); if (r.ok && r._l8) { await recordLabEvent(db, req, req.lid, 'dept', r._l8); delete r._l8; } return r; }
  if (op === 'procUse') { const e = need(); if (e) return e; return Object.assign({ ok: true }, await getLabProcessUsage(db, Number(req.id) || 0)); }
  if (op === 'procDel') { const e = need(); if (e) return e; return deleteLabProcess(db, req); }
  if (op === 'acctUse') { const e = need(); if (e) return e; const u = await getLabAccountUsage(db, String(req.id || '')); return u ? Object.assign({ ok: true }, u) : { ok: false, error: 'طرف حساب پیدا نشد.' }; }
  if (op === 'acctDel') { const e = need(); if (e) return e; const u = await getLabAccountUsage(db, String(req.id || '')); if (!u) return { ok: false, error: 'طرف حساب پیدا نشد.' };
    if (!u.used) { await db.prepare('DELETE FROM lab_acct WHERE id=?').bind(u.id).run(); return { ok: true, hard: 1 }; }
    await db.prepare('UPDATE lab_acct SET active=0, hid=1 WHERE id=?').bind(u.id).run(); return { ok: true, hard: 0, use: u }; }
  if (op === 'acctShow') { const e = need(); if (e) return e; await db.prepare('UPDATE lab_acct SET hid=0, active=1 WHERE id=?').bind(String(req.id || '')).run(); return { ok: true }; }
  if (op === 'migProp') { const e = need(); if (e) return e; return proposeDoctorCenterPairs(db); }
  if (op === 'migRun') { const e = need(); if (e) return e; return assignDoctorsToCenters(db, req); }
  if (op === 'acctSave') { const e = need(); if (e) return e; const x = req.x || {};
    if (x.parent !== undefined && x.parent !== '' && x.parent !== null) { const p = await db.prepare('SELECT id, parent FROM lab_acct WHERE id=?').bind(String(x.parent)).first(); if (!p || p.parent) return { ok: false, error: 'مرکز انتخاب‌شده درست نیست.' };
      if (x.id && String(x.id) === p.id) return { ok: false, error: 'یک طرف حساب زیر خودش نمی‌رود.' }; if (x.id && (await db.prepare('SELECT 1 x FROM lab_acct WHERE parent=?').bind(String(x.id)).first())) return { ok: false, error: 'این طرف حساب خودش پزشک‌هایی دارد و زیر مرکز دیگری نمی‌رود.' };
      req = Object.assign({}, req, { x: Object.assign({}, x, { kind: 'doctor' }) }); }
    const r = await runLabOfficeOp(db, req, role);
    if (r && r.ok && x.parent !== undefined) await db.prepare('UPDATE lab_acct SET parent=? WHERE id=?').bind(x.parent ? String(x.parent) : null, r.id).run();
    return r; }
  const L0 = req.lid ? await db.prepare('SELECT st, data FROM labs WHERE id=?').bind(String(req.lid)).first() : null, d0 = L0 ? parseJsonOr(L0.data, {}) || {} : {};
  const s0 = req.sid ? await db.prepare('SELECT * FROM lab_step WHERE id=?').bind(String(req.sid)).first() : null;
  const money0 = LAB_MONEY_OPS[op] ? await readLabMoneyBefore(db, req, op) : null, own0 = op === 'edit' ? await readLabOrderRowTotals(db, req.lid) : null;
  const r = await runLabOfficeOp(db, req, role);
  if (r && r.ok && !r.same) {
    if (money0) await recordLabMoneyEvent(db, req, op, money0, r);
    else if (op === 'boot') { const x = await listLabBoxesWithWorks(db); r.boxes = x.boxes; }
    else if (op === 'edit') { if (req.x && req.x.acct !== undefined) await fillRequestingDoctor(db, req.lid);
      const ch = r.ch || [], bx = ch.find(c => c.k === 'box'), rest = ch.filter(c => c.k !== 'box');
      if (bx) await recordLabEvent(db, req, req.lid, 'box', { detail: 'جعبه: ' + (bx.o || '—') + ' ← ' + (bx.n || '—') });
      /* an edit that changed the amount or the account of the order's ledger rows (teeth, work type, account) says so in its event, with the manual rows that went along */
      const own1 = rest.length && own0 ? await readLabOrderRowTotals(db, req.lid) : null, went = own1 ? await describeLabRowsAccountChange(db, own0, own1) : '', amount = own1 && Number(own0.s) !== Number(own1.s) ? '؛ مبلغ ردیف سفارش در «دفتر معین»: ' + formatPersianNumber(own0.s) + ' ← ' + formatPersianNumber(own1.s) : '', money = amount + [went, r.moved].filter(Boolean).map(t => '؛ ' + t).join('');
      if (rest.length) await recordLabEvent(db, req, req.lid, 'edit', { detail: trimToLength(rest.map(c => c.l + ': ' + (c.o || '—') + ' ← ' + (c.n || '—')).join('، '), Math.max(100, 500 - money.length)) + money /* long lists of teeth never push the money out of the event */ }); }
    else if (op === 'del') await recordLabEvent(db, req, req.lid, 'del', { detail: trimToLength(req.reason, 300) });
    else if (op === 'undel') await recordLabEvent(db, req, req.lid, 'undel', {});
    else if (op === 'renew') await recordLabEvent(db, req, req.lid, 'renew', { detail: trimToLength(req.reason, 300) });
    else if (op === 'reproc') await recordLabEvent(db, req, req.lid, 'reproc', { detail: 'پروسه‌ی تازه: ' + ((d0.parts || []).length ? '' : '') + trimToLength(String(((await getLabDefinitions(db)).procs.find(p => p.id === Number(req.proc)) || {}).name || ''), 80) + (req.note ? ' — ' + trimToLength(req.note, 200) : '') });
    else if (op === 'acceptFor' && s0) { const s1 = await db.prepare('SELECT acc_name FROM lab_step WHERE id=?').bind(s0.id).first(); await recordLabEvent(db, req, s0.lab, 'accept', { step: s0.dname, dept: String(s0.dept), detail: 'پذیرش برای ' + ((s1 && s1.acc_name) || '') }); }
    else if (op === 'perf' && s0 && r.dc < r.tot) await recordLabEvent(db, req, s0.lab, 'perf', { step: s0.dname, dept: String(s0.dept), detail: 'ثبت عملکرد: ' + r.dc + ' از ' + r.tot });
    else if (op === 'finishAll') await recordLabEvent(db, req, req.lid, 'finishAll', { detail: 'تکمیل همه‌ی مراحل' });
    else if (op === 'onote') await recordLabEvent(db, req, req.lid, 'note', { detail: trimToLength(req.text, 300) });
    else if (op === 'test') await recordLabEvent(db, req, req.lid, 'test', { detail: (Array.isArray(req.items) ? req.items.join('، ') : '') });
    else if (op === 'testClear') await recordLabEvent(db, req, req.lid, 'test', { detail: 'پایان تست' });
    else if (op === 'fileDel') { for (const id of (Array.isArray(req.ids) ? req.ids : []).slice(0, 200)) { const f = await db.prepare('SELECT lab, name FROM lab_file WHERE id=?').bind(String(id)).first(); if (f) await recordLabEvent(db, req, f.lab, 'fileDel', { detail: f.name }); } }
  }
  return r; }
/* the order must be referred to someone before it is accepted for a person or finished as a whole */
async function checkLabOpReferral(db, req, op) {
  if (op === 'acceptFor') {
    if (!req.uid) return { ok: false, error: 'انجام‌دهنده را انتخاب کنید.' };
    const s = await db.prepare('SELECT * FROM lab_step WHERE id=?').bind(String(req.sid || '')).first(); if (s && isFinalShipmentStep(s)) return { ok: false, error: 'مرحله‌ی «' + s.dname + '» پذیرش ندارد؛ سفارش خودکار به «آماده‌ی خروج» می‌رود.' };
  }
  if (op === 'finishAll') {
    const F = (await getLabDefinitions(db)).staff.filter(x => x.active), l9 = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(req.lid)).first(), na = (parseJsonOr(l9 && l9.data, {}) || {}).noauto || [], one = s => !na.includes(s.id) && F.filter(x => (x.depts || []).map(Number).includes(Number(s.dept))).length === 1;
    const bad = (await listLabSteps(db, String(req.lid))).filter(s => !isLabStepFinished(s) && !isFinalShipmentStep(s) && !s.asg && !isPersonalLabUserId(s.acc_by) && !one(s));
    if (bad.length) return { ok: false, error: 'این مرحله‌ها هنوز به کسی ارجاع نشده‌اند: ' + bad.map(s => '«' + s.dname + '»').join('، '), needAsg: 1 };
  }
  return null;
}
/* one operation of the lab cartable. A change by the lab on an order: referral is checked first, afterwards the current step and its referral are brought up
   to date. */
async function runLabOp(db, req, role) {
  const op = String((req && req.op) || ''), changes = role === 'lab' && req && req.lid && !LAB_READ_ONLY_OPS[op];
  if (changes) { await removeObsoleteLabSteps(db); const e = await checkLabOpReferral(db, req, op); if (e) return e; }
  const run = { out: runLabOutsourcingOp, outBack: runLabOutsourcingOp, outs: runLabOutsourcingOp, acctSave: saveLabAccount, boxDelMany: switchOffLabBoxes, ret: runLabReturnOp, retUndo: runLabReturnOp, renewals: runLabReturnOp };
  const r = await (Object.prototype.hasOwnProperty.call(run, op) ? run[op] : runLabOpWithEvents)(db, req, role);
  if (changes && r && r.ok) {
    try { const cur = await advanceLabReferrals(db, req.lid, { next: op === 'perf' ? req.next : '' }); if (cur && (op === 'perf' || (op === 'finishAll' && r.all !== undefined))) r.all = cur.all; } catch (e) { console.error('m36 after lab5', e && e.message); }
  }
  return r;
}
/* the steps the employee finished himself */
async function listMyDoneSteps(db, req) {
  const me = await getLabActor(db, req); if (!me.id) return { ok: true, items: [], days: 0 };
  const days = Math.max(0, Math.min(3650, Number(req.days) || 0)), since = days ? new Date(Date.now() - days * 864e5).toISOString() : '';
  const { results } = await db.prepare(`SELECT s.id AS sid, s.lab, s.dname, s.done_at, s.part, l.no, l.name, l.st, l.due, l.data FROM lab_step s JOIN labs l ON l.id=s.lab WHERE s.done_by=? AND s.st='done' AND COALESCE(s.done_at,'')>=? ORDER BY s.done_at DESC LIMIT 400`).bind(me.id, since).all();
  return { ok: true, days, items: results.map(x => { const d = parseJsonOr(x.data, {}) || {}, p = x.part && (d.parts || []).find(v => v.p === x.part); return { sid: x.sid, lid: x.lab, no: x.no || null, name: x.name, st: x.st, due: x.due, dname: x.dname, at: x.done_at, part: p ? p.label : '', teeth: Array.isArray(d.teeth) ? d.teeth : [], wt: d.wtName || d.type || '', del: d.del ? 1 : 0 }; }) };
}
/* the lab cartable. A plain lab employee gets the names only, and works only on the orders referred to him. */
async function runLabCartableOp(db, req, role) {
  const op = String((req && req.op) || '');
  if (role === 'lab' && op === 'm40mine') return listMyDoneSteps(db, req);
  const emp = role === 'lab' ? await getPlainLabEmployee(db, req) : null;
  if (emp) {
    if (op === 'boot') { const r = await runLabOp(db, req, role); if (!r || !r.ok) return r; return { ok: true, set: { lab_name: (r.set || {}).lab_name || '' }, accts: [], plists: [], boxes: [], me: r.me, m40: 1 }; }
    if (op === 'bstats') return { ok: true, today: 0, month: 0, all: 0, docs: 0, accts: 0, m40: 1 };
    if (!LAB_EMPLOYEE_OPS[op]) return LAB_SECTION_DENIED; if (!req.lid || !(await canAccessLabOrder(db, emp, req.lid))) return LAB_ORDER_NOT_REFERRED; req._m40in = 1;
  }
  return runLabOp(db, req, role);
}

/* operations that add a record each time: a repeated send (same sendId) returns the first result */
const LAB_SEND_ONCE_OPS = { pay: 1, pay6: 1, madd: 1, facMake: 1, ret: 1, renew: 1, perf: 1, onote: 1 };
