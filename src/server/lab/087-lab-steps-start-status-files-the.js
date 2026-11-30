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
/* labStart (box from the list, «نظارت» start / box events): merged into its definition (lab/027) */
{ const _s = labSet; labSet = async function (db, req, role) {
  const l0 = await db.prepare('SELECT st FROM labs WHERE id=?').bind(String(req.lid || '')).first();
  const r = await _s.apply(this, arguments);
  if (r && r.ok && l0 && req.st && req.st !== l0.st) { const A = { ready: 'send', redo: 'clientRedo', done: 'deliv', cancel: 'cancel', new: 'reopenClin' }[req.st]; if (A) await l8Ev(db, req, req.lid, A, { detail: tcut(req.note, 300) }); }
  return r; }; }
/* labFile (name with extension, fileUp / fileDel events): merged into its definition (lab/148) */
