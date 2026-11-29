/* ---- fix7e (2026-11-04): walker rv5 on the fix7d chain — task undo, prosthesis-only flag on re-referral, reviving a lost patient's surgery booking, stock move count.
   Wrappers only (binding reassigned): queueReopen, apptSet, confirm (taskDone merged into appointments/130, invMove merged into 016). ---- */
const FX7E_BK = ['surg', 'tooth', 'soft'];
/* fix7e: undo of a done task (duplicate / surgery booking) — merged into taskDone (appointments/130) */
/* fix7e: «ارسال به پزشک» keeps «فقط پروتز» for a patient whose prosthesis case started without surgery here (the reception form does not re-tick it) */
{ const _qr7e = queueReopen; queueReopen = async function (db, id, p) {
  try { const o = await getRow(db, tcut(id, 60));
    if (o && fx7aPOnly(o) && !(p && p.pOnly)) { const sg = parse(o.surg, null) || {}; const pr = parse(o.pros, null);
      if (pr && pr.stage && !(sg.sessions || []).some(s => Object.keys(s.imp || {}).length)) p = Object.assign({}, p || {}, { pOnly: 1 }); } } catch (e) { console.error('fix7e reopen', e && e.message); }
  return _qr7e.call(this, db, id, p); }; }
/* fix7e: a cancelled / missed surgery appointment of a patient who left (lost / undecided) is not set back by hand */
/* apptSet: both fix7e parts (the refusal, and never two open tasks of the same kind) are inside the single definition (surgery/024) */
/* fix7e: the stock-move count check (invMove) is now inside invMove in inv2 (016) */
/* fix7e: the consultant confirms (again) a plan of a patient who is already in the surgery room — no surgery booking task / «surgery today» appointment */
{ const _cf7e = confirm; confirm = async function (db, req) {
  const rec = req && req.record, o = rec && rec.id ? await getRow(db, String(rec.id)) : null;
  if (o && o.queue === 'surgery' && req.next) req = Object.assign({}, req, { next: '' });
  return _cf7e.call(this, db, req); }; }

