/* tasks and visits that close because the prosthesis work itself was recorded, delivered or stopped */
/* the automatic visits (no hour yet) of these tasks whose day has passed: they close with their tasks; a past visit booked for an hour stays for reception to answer */
const preparePastAutomaticAppointmentsCancel = (db, plan, tids) => db.prepare(`UPDATE appts SET st='cancel' WHERE plan=? AND st='set' AND day<? AND COALESCE(time,'')='' AND task IN (SELECT value FROM json_each(?))`).bind(plan, tehranDay(), JSON.stringify(tids));
/* visits whose work is recorded: today's are done, the others are cancelled; mine: which of them; txt names the cancelled ones for the history */
async function buildAppointmentClosingOps(db, plan, kinds, mine) {
  const td = tehranDay(), { results } = await db.prepare(`SELECT id, kind, day, task, created FROM appts WHERE plan=? AND st='set' AND kind IN (${kinds.map(() => '?').join(',')}) ORDER BY day`).bind(plan, ...kinds).all(), L = results.filter(mine || (() => true)), off = L.filter(a => a.day !== td);
  return { ops: L.map(a => db.prepare(`UPDATE appts SET st=? WHERE id=? AND st='set'`).bind(a.day === td ? 'done' : 'cancel', a.id)), txt: off.length ? 'نوبت ' + off.map(a => APPOINTMENT_KIND_LABELS[a.kind] + ' ' + formatJalaliDate(a.day)).join('، ') + ' دیگر لازم نبود و لغو شد' : '' };
}
/* the prosthesis is delivered: the visits and next-visit tasks of its tests and delivery are over. An impression is over only when all its teeth were
   delivered (abutments of the map, the teeth pt of this delivery; a tooth implanted later may still wait for its own); uncovering, check-up and recall stay.
   While another tooth is past its impression and not delivered, the test and delivery visits may be its own: they stay too */
async function buildProsthesisDeliveryClosingOps(db, o, pr, rep, pt) {
  const map = pr.map || {}, live = listLiveImplantTeeth(o, pr), ts0 = (parseJsonOr(o.pros, null) || {}).ts || {}, D = pt && typeof pt === 'object' && Object.keys(pt).length ? pt : null;
  const wait = new Set((await db.prepare(`SELECT info FROM tasks WHERE plan=? AND kind IN ('uncover','impr') AND (done=0 OR id IN (SELECT task FROM appts WHERE plan=? AND st='set'))`).bind(o.id, o.id).all()).results.flatMap(t => teethOf(t.info)));
  const all = Object.keys(map).length ? live.filter(k => map[k] === 'a' || (D && D[k] === 'a') || ts0[k] === 'done' || (!D && ts0[k] === 'deliv')) : live;
  /* a tooth still waiting for its own uncovering or impression is delivered only when this delivery names it, or when every tooth waits (an old task left open) */
  const named = k => !!(D && D[k] === 'a'), other = live.some(k => named(k) || !wait.has(k)), got = all.filter(k => named(k) || ts0[k] === 'done' || !wait.has(k) || !other);
  const over = info => { const T = teethOf(info).filter(k => /^[UL][RL][1-8]$/.test(k)); return (T.length ? T : live).every(k => got.includes(k)); };
  const TI = Object.fromEntries((await db.prepare(`SELECT id, info FROM tasks WHERE plan=? AND kind='impr'`).bind(o.id).all()).results.map(t => [t.id, t.info]));
  const P = getProsthesisPath(getProsthesisType(pr)), going = live.some(k => !got.includes(k) && !wait.has(k) && !(P.indexOf(ts0[k]) >= 0 && P.indexOf(ts0[k]) <= P.indexOf('impr'))), K = going ? [] : ['tryin', 'rabt', 'rscr', 'deliv'];
  const V = await buildAppointmentClosingOps(db, o.id, K.concat(['impr'], rep ? ['rpr'] : []), a => a.kind !== 'impr' || over(TI[a.task]));
  const T = (await db.prepare(`SELECT id, kind, info FROM tasks WHERE plan=? AND done=0 AND kind IN ('impr','reno')`).bind(o.id).all()).results.filter(t => t.kind === 'impr' ? over(t.info) : K.includes(t.info) || (rep && t.info === 'rpr') || (t.info === 'impr' && over('')));
  return { ops: V.ops.concat(T.map(t => db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=CASE WHEN COALESCE(note,'')='' THEN 'پروتز تحویل شد' ELSE note END WHERE id=?`).bind(nowIso(), t.id))), txt: V.txt };
}
/* reception answers «نیامد» / «لغو» on a visit of a prosthesis that is stopped (failure / pause): its work stays closed; after a pause «ادامه» opens it again */
async function closeStoppedProsthesisTasks(db, a) {
  const o = await getRow(db, a.plan), pr = o ? parseJsonOr(o.pros, null) : null; if (!pr || !['fail', 'pause'].includes(pr.stage)) return;
  const T = (await db.prepare(`SELECT id FROM tasks WHERE plan=? AND done=0 AND (id=? OR (kind='reno' AND info=?))`).bind(o.id, a.task || '', a.kind).all()).results.map(x => x.id); if (!T.length) return;
  const ops = T.map(id => db.prepare('UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=?').bind(nowIso(), pr.stage === 'pause' ? 'توقف درمان پروتز' : 'شکست ایمپلنت', id));
  if (pr.stage === 'pause' && pr.pause) { pr.pause.tids = [...new Set(T.concat(pr.pause.tids || []))]; ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id)); }
  await db.batch([...ops, bumpQueueVersion(db)]);
}
