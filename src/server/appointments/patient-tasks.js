/* tasks of a patient: making one, closing several, keeping the mobile number in step */
/* audit2 #30: a task of a plan takes the plan's current mobile (a corrected number is not copied forward from an older task or appointment); the number passed
   (or the one of o.data) stays when the plan has none */
const taskIns = (db, o, kind, due, info, ph) => db.prepare(`INSERT INTO tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) SELECT ?,?,?,COALESCE((SELECT substr(NULLIF(json_extract(data,'$.h.phone'),''),1,30) FROM plans WHERE id=? AND json_valid(data)),?),?,?,0,'','','',?,?`)
  .bind(uuid(), o.id, o.name || '', o.id, trimToLength(ph !== undefined ? ph : (parseJsonOr(o.data, {}).h || {}).phone, 30), kind, due, nowIso(), trimToLength(info, 300));
/* audit2 #30: after the plan's mobile changed, its open tasks and its coming appointments carry the new number; an appointment keeps a number typed for it
   on purpose (apptSave, e.g. a companion's): only one with no number or with the plan's old number (ph0) changes */
async function syncPatientPhone(db, plan, ph0) {
  plan = trimToLength(plan, 60); if (!plan) return; ph0 = trimToLength(ph0 || '', 30);
  const o = await db.prepare(`SELECT json_extract(data,'$.h.phone') ph FROM plans WHERE id=? AND json_valid(data)`).bind(plan).first(), ph = trimToLength((o && o.ph) || '', 30);
  if (!ph) return;
  const [a, b] = await db.batch([db.prepare(`UPDATE tasks SET phone=? WHERE plan=? AND done=0 AND IFNULL(phone,'')<>?`).bind(ph, plan, ph),
    db.prepare(`UPDATE appts SET phone=? WHERE plan=? AND st='set' AND day>=? AND IFNULL(phone,'')<>? AND (IFNULL(phone,'')='' OR phone=?)`).bind(ph, plan, tehranDay(), ph, ph0)]);
  if (((a && a.meta && a.meta.changes) || 0) + ((b && b.meta && b.meta.changes) || 0)) await bumpQueueVersion(db).run();
}
const closeTasks = (db, plan, kinds, note) => db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE plan=? AND done=0 AND kind IN (${kinds.map(() => '?').join(',')})`).bind(nowIso(), trimToLength(note, 300), plan, ...kinds);
