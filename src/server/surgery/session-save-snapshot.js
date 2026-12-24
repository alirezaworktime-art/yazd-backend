/* a picture of the patient before a surgery session is saved or corrected (table surg_snap) */
/* for the same-day correction (kept 7 days) */
async function snapshotBeforeSurgerySave(db, req) {
  try { if ((req.action === 'surgSave' || req.action === 'surgEdit') && db && typeof req.id === 'string' && req.id && req.id.length < 80) { const id = req.id; await initSessionSnapshotTable(db); const pre = await snapshotPatientRecords(db, id); return pre ? { id, pre } : null; } } catch (e) { console.error('m42d pre', e && e.message); }
  return null;
}
async function saveSurgerySnapshot(db, req, r, before) {
  try { if (before && r && r.ok && req._role === 'surgery') { const { id, pre } = before, post = await snapshotPatientRecords(db, id), now = nowIso();
    if (post && req._m42dEdit) { if (req._m42dEdit.before) await db.prepare('UPDATE surg_snap SET before=?, after=?, edits=COALESCE(edits,0)+1 WHERE pid=? AND n=?').bind(JSON.stringify(req._m42dEdit.before), JSON.stringify(post), id, req._m42dEdit.n).run(); else await db.prepare('UPDATE surg_snap SET after=?, edits=COALESCE(edits,0)+1 WHERE pid=? AND n=?').bind(JSON.stringify(post), id, req._m42dEdit.n).run(); }
    else if (post && Number(post.plan.surgN) === Number(pre.plan.surgN) + 1) await db.batch([
      db.prepare('INSERT OR REPLACE INTO surg_snap (pid,n,at,day,by,name,edits,before,after) VALUES (?,?,?,?,?,?,0,?,?)').bind(id, Number(post.plan.surgN), now, tehranDay(), trimToLength(req.by || (req.session && req.session.by), 60), trimToLength(post.plan.name, 80), JSON.stringify(pre), JSON.stringify(post)),
      db.prepare('DELETE FROM surg_snap WHERE at<?').bind(new Date(Date.now() - 7 * 864e5).toISOString())]); } }
  catch (e) { console.error('m42d snap', e && e.message); }
}
