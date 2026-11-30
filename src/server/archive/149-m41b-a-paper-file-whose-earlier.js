/* ---------- m41b (owner, 2026-11-17): a paper file whose earlier payments are more than its cost after discount leaves the patient in credit
   (the owner's new rule; it replaces the 22 Aban rule that raised the file total to the payments). Only when the file neither says «حساب تسویه است»
   nor gives a remaining debt: those two still fix the balance the file states. Files stored under the old rule are recomputed once. ---------- */
/* arc6Sync: this version is now the single definition in archive/063-arc6 */
/* once: the files stored with a raised total */
let M41B_DONE = false;
async function m41bMig(db) {
  if (M41B_DONE) return; M41B_DONE = true;
  try { if (await kvGet(db, 'm41bArc')) return;
    const ids = (await db.prepare(`SELECT id FROM plans WHERE id LIKE 'arc-%' AND data LIKE '%"over":%'`).all()).results.map(r => r.id); let n = 0;
    for (const id of ids) { try { const o = await getRow(db, id), a = ((parse(o && o.data, {}) || {}).arc) || {}; if ((Number(a.over) || 0) > 0) { await arc6Sync(db, id); n++; } } catch (e) { console.error('m41b mig', id, e && e.message); } }
    await kvSet(db, 'm41bArc', nowIso() + ' ' + n).run();
  } catch (e) { M41B_DONE = false; console.error('m41b mig', e && e.message); }
}
{ const _h41b = handle; handle = async function (req, env) { try { if (env && env.DB && req && req.password) await m41bMig(env.DB); } catch (e) { } return _h41b.apply(this, arguments); }; }

