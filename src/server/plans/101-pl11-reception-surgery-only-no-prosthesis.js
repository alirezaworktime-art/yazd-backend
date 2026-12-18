/* ---- pl11 (owner, 2026-11-05): reception «فقط ایمپلنت» (surgery only; no prosthesis stage, impression or lab tasks) and «فقط اوردنچر» ---- */
const pl11IO = o => { try { return !!(((parse(o && o.data, {}) || {}).h || {}).iOnly); } catch (e) { return false; } };
async function pl11Clean(db, id) {
  if (!id) return; const o = await getRow(db, String(id)); if (!o || !pl11IO(o)) return;
  await db.batch([db.prepare('UPDATE plans SET pros=NULL WHERE id=? AND pros IS NOT NULL').bind(o.id), closeTasks(db, o.id, ['impr', 'labready', 'pcall', 'pweek', 'pfail'], 'فقط ایمپلنت — پروتز جای دیگر'), bump(db)]);
}
/* surgSave: the pl11 part (pl11Clean after a saved session) is inside the single definition (surgery/024) */
/* apptSet: the pl11 part (pl11Clean after the change) is inside the single definition (surgery/024) */
/* prosSet: this layer is folded into its single definition (prosthesis/007) */
/* prosAct: the pl11 part («surgery only» has no prosthesis here) is inside the single definition (surgery/024) */

