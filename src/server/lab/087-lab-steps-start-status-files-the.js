/* ---- lab steps, start, status, files: the person and the step go to «نظارت» ---- */
{ const _s = labStep; labStep = async function (db, req) {
  const s0 = await db.prepare('SELECT * FROM lab_step WHERE id=?').bind(String(req.sid || '')).first(), op = String(req.op || '');
  const r = await _s.apply(this, arguments);
  if (r && r.ok && s0) { const s1 = (await db.prepare('SELECT * FROM lab_step WHERE id=?').bind(s0.id).first()) || s0, o = { step: s0.dname, dept: String(s0.dept) };
    if (op === 'accept') { await l8Ev(db, req, s0.lab, 'accept', o); if (s1.st === 'done') await l8Ev(db, req, s0.lab, 'done', o); }
    else if (op === 'quick' || op === 'done') await l8Ev(db, req, s0.lab, 'done', Object.assign({ detail: tcut(req.text, 200) }, o));
    else if (op === 'assign') await l8Ev(db, req, s0.lab, 'assign', Object.assign({ detail: s1.asg_name ? 'ارجاع به ' + s1.asg_name : 'برداشتن ارجاع' }, o));
    else if (op === 'reopen') await l8Ev(db, req, s0.lab, 'reopen', Object.assign({ detail: tcut(req.text, 300) }, o));
    else if (op === 'skip') await l8Ev(db, req, s0.lab, 'skip', Object.assign({ detail: tcut(req.text, 300) }, o));
    else if (op === 'note') await l8Ev(db, req, s0.lab, 'note', Object.assign({ detail: tcut(req.text, 300) }, o));
    if (r.all) await l8Ev(db, req, s0.lab, 'alldone', { detail: 'همه‌ی مراحل انجام شد؛ آماده‌ی ارسال' }); }
  return r; }; }
{ const _s = labStart; labStart = async function (db, req) {
  const l0 = await db.prepare('SELECT st, data FROM labs WHERE id=?').bind(String(req.lid || '')).first(), b0 = l0 ? String((parse(l0.data, {}) || {}).box || '') : '';
  if (req.box !== undefined && String(req.box).trim()) { try { req = Object.assign({}, req, { box: await l8BoxOk(db, req.box) }); } catch (x) { return { ok: false, error: x.message }; } }
  const r = await _s.call(this, db, req);
  if (r && r.ok) { const l1 = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(req.lid || '')).first(), d = parse(l1 && l1.data, {}) || {}, from = req.from !== undefined && req.from !== '' && req.from !== null && Number(req.from) >= 0;
    await l8Ev(db, req, req.lid, 'start', { detail: (from ? 'شروع اصلاح از مرحله‌ی ' + (Number(req.from) + 1) : 'دریافت و شروع کار') + (d.wt ? ' · ' + d.wt : '') + (d.procName ? ' · پروسه ' + d.procName : '') });
    if (String(d.box || '') !== b0) await l8Ev(db, req, req.lid, 'box', { detail: 'جعبه: ' + (b0 || '—') + ' ← ' + (d.box || '—') }); }
  return r; }; }
{ const _s = labSet; labSet = async function (db, req, role) {
  const l0 = await db.prepare('SELECT st FROM labs WHERE id=?').bind(String(req.lid || '')).first();
  const r = await _s.apply(this, arguments);
  if (r && r.ok && l0 && req.st && req.st !== l0.st) { const A = { ready: 'send', redo: 'clientRedo', done: 'deliv', cancel: 'cancel', new: 'reopenClin' }[req.st]; if (A) await l8Ev(db, req, req.lid, A, { detail: tcut(req.note, 300) }); }
  return r; }; }
{ const _f = labFile; labFile = async function (db, req, role) {
  const op = String(req.op || '');
  if (op === 'begin') req = Object.assign({}, req, { name: l8FName(req.name) });
  const f0 = op === 'del' || op === 'chunk' ? await db.prepare('SELECT * FROM lab_file WHERE id=?').bind(String(req.fid || '')).first() : null;
  const r = await _f.call(this, db, req, role);
  if (r && r.ok) {
    if (op === 'chunk' && r.done && f0 && !f0.done) await l8Ev(db, req, f0.lab, 'fileUp', { detail: f0.name + ' (' + Math.round((f0.size || 0) / 1024) + ' KB)' });
    if (op === 'del' && f0) await l8Ev(db, req, f0.lab, 'fileDel', { detail: f0.name });
  }
  return r; }; }
