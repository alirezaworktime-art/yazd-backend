/* ---- lab5 ops ---- */
{ const _l5 = lab5; lab5 = async function (db, req, role) {
  await l8Init(db);
  const op = String(req.op || ''), me = await l2Me(db, req), sup = role === 'manager' || (role === 'lab' && me.sup);
  const need = () => sup ? null : { ok: false, error: 'این کار با حساب سرپرست لابراتوار است.' };
  if (op === 'boxes') { const x = await l8Boxes(db); return Object.assign({ ok: true }, x); }
  if (op === 'ev') { const e = need(); if (e) return e; return l8EvList(db, req); }
  if (op === 'deptChange') { const r = await l8DeptChange(db, req, me, sup); if (r.ok && r._l8) { await l8Ev(db, req, req.lid, 'dept', r._l8); delete r._l8; } return r; }
  if (op === 'procUse') { const e = need(); if (e) return e; return Object.assign({ ok: true }, await l8ProcUse(db, Number(req.id) || 0)); }
  if (op === 'procDel') { const e = need(); if (e) return e; return l8ProcDel(db, req); }
  if (op === 'acctUse') { const e = need(); if (e) return e; const u = await l8AcctUse(db, String(req.id || '')); return u ? Object.assign({ ok: true }, u) : { ok: false, error: 'طرف حساب پیدا نشد.' }; }
  if (op === 'acctDel') { const e = need(); if (e) return e; const u = await l8AcctUse(db, String(req.id || '')); if (!u) return { ok: false, error: 'طرف حساب پیدا نشد.' };
    if (!u.used) { await db.prepare('DELETE FROM lab_acct WHERE id=?').bind(u.id).run(); return { ok: true, hard: 1 }; }
    await db.prepare('UPDATE lab_acct SET active=0, hid=1 WHERE id=?').bind(u.id).run(); return { ok: true, hard: 0, use: u }; }
  if (op === 'acctShow') { const e = need(); if (e) return e; await db.prepare('UPDATE lab_acct SET hid=0, active=1 WHERE id=?').bind(String(req.id || '')).run(); return { ok: true }; }
  if (op === 'migProp') { const e = need(); if (e) return e; return l8MigProp(db); }
  if (op === 'migRun') { const e = need(); if (e) return e; return l8MigRun(db, req); }
  if (op === 'acctSave') { const e = need(); if (e) return e; const x = req.x || {};
    if (x.parent !== undefined && x.parent !== '' && x.parent !== null) { const p = await db.prepare('SELECT id, parent FROM lab_acct WHERE id=?').bind(String(x.parent)).first(); if (!p || p.parent) return { ok: false, error: 'مرکز انتخاب‌شده درست نیست.' };
      if (x.id && String(x.id) === p.id) return { ok: false, error: 'یک طرف حساب زیر خودش نمی‌رود.' }; if (x.id && (await db.prepare('SELECT 1 x FROM lab_acct WHERE parent=?').bind(String(x.id)).first())) return { ok: false, error: 'این طرف حساب خودش پزشک‌هایی دارد و زیر مرکز دیگری نمی‌رود.' };
      req = Object.assign({}, req, { x: Object.assign({}, x, { kind: 'doctor' }) }); }
    const r = await _l5.call(this, db, req, role);
    if (r && r.ok && x.parent !== undefined) await db.prepare('UPDATE lab_acct SET parent=? WHERE id=?').bind(x.parent ? String(x.parent) : null, r.id).run();
    return r; }
  const L0 = req.lid ? await db.prepare('SELECT st, data FROM labs WHERE id=?').bind(String(req.lid)).first() : null, d0 = L0 ? parse(L0.data, {}) || {} : {};
  const s0 = req.sid ? await db.prepare('SELECT * FROM lab_step WHERE id=?').bind(String(req.sid)).first() : null;
  const r = await _l5.apply(this, arguments);
  if (r && r.ok && !r.same) {
    if (op === 'boot') { const x = await l8Boxes(db); r.boxes = x.boxes; }
    else if (op === 'edit') { if (req.x && req.x.acct !== undefined) await l8FillDoc(db, req.lid);
      const ch = r.ch || [], bx = ch.find(c => c.k === 'box'), rest = ch.filter(c => c.k !== 'box');
      if (bx) await l8Ev(db, req, req.lid, 'box', { detail: 'جعبه: ' + (bx.o || '—') + ' ← ' + (bx.n || '—') });
      if (rest.length) await l8Ev(db, req, req.lid, 'edit', { detail: rest.map(c => c.l + ': ' + (c.o || '—') + ' ← ' + (c.n || '—')).join('، ') }); }
    else if (op === 'del') await l8Ev(db, req, req.lid, 'del', { detail: tcut(req.reason, 300) });
    else if (op === 'undel') await l8Ev(db, req, req.lid, 'undel', {});
    else if (op === 'renew') await l8Ev(db, req, req.lid, 'renew', { detail: tcut(req.reason, 300) });
    else if (op === 'reproc') await l8Ev(db, req, req.lid, 'reproc', { detail: 'پروسه‌ی تازه: ' + ((d0.parts || []).length ? '' : '') + tcut(String(((await l2Defs(db)).procs.find(p => p.id === Number(req.proc)) || {}).name || ''), 80) + (req.note ? ' — ' + tcut(req.note, 200) : '') });
    else if (op === 'acceptFor' && s0) { const s1 = await db.prepare('SELECT acc_name FROM lab_step WHERE id=?').bind(s0.id).first(); await l8Ev(db, req, s0.lab, 'accept', { step: s0.dname, dept: String(s0.dept), detail: 'پذیرش برای ' + ((s1 && s1.acc_name) || '') }); }
    else if (op === 'perf' && s0 && r.dc < r.tot) await l8Ev(db, req, s0.lab, 'perf', { step: s0.dname, dept: String(s0.dept), detail: 'ثبت عملکرد: ' + r.dc + ' از ' + r.tot });
    else if (op === 'finishAll') await l8Ev(db, req, req.lid, 'finishAll', { detail: 'تکمیل همه‌ی مراحل' });
    else if (op === 'onote') await l8Ev(db, req, req.lid, 'note', { detail: tcut(req.text, 300) });
    else if (op === 'test') await l8Ev(db, req, req.lid, 'test', { detail: (Array.isArray(req.items) ? req.items.join('، ') : '') });
    else if (op === 'testClear') await l8Ev(db, req, req.lid, 'test', { detail: 'پایان تست' });
    else if (op === 'fileDel') { for (const id of (Array.isArray(req.ids) ? req.ids : []).slice(0, 200)) { const f = await db.prepare('SELECT lab, name FROM lab_file WHERE id=?').bind(String(id)).first(); if (f) await l8Ev(db, req, f.lab, 'fileDel', { detail: f.name }); } }
  }
  return r; }; }
