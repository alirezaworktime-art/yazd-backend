/* ---- lab steps, start, status, files: the person and the step go to «نظارت» ---- */

/* labStart (box from the list, «نظارت» start / box events): merged into its definition (lab/027) */
{ const _s = labSet; labSet = async function (db, req, role) {
  const l0 = await db.prepare('SELECT st FROM labs WHERE id=?').bind(String(req.lid || '')).first();
  const r = await _s.apply(this, arguments);
  if (r && r.ok && l0 && req.st && req.st !== l0.st) { const A = { ready: 'send', redo: 'clientRedo', done: 'deliv', cancel: 'cancel', new: 'reopenClin' }[req.st]; if (A) await l8Ev(db, req, req.lid, A, { detail: tcut(req.note, 300) }); }
  return r; }; }
/* labFile (name with extension, fileUp / fileDel events): merged into its definition (lab/148) */
