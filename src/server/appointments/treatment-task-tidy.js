/* tasks and appointments tidy themselves; surgery not done; backup in parts */
const FOLLOW_UP_STEP_LEVELS = { suture: 1, uncover: 2, impr: 3 };
/* automatic suture / uncover / impression tasks close when that step (or a later one) is done by any path */
/* closeFinishedTasks — one definition, contains layers: fx5 (the base) + fix7b B2 (surgery/065) + fix7c A1 / A6 (prosthesis/066). The three parts stay apart
   (each reads the tasks by itself and they run nested: fix7c around fix7b around the base), exactly as the old chain did. */
async function closeFinishedTasks(db, planId) {
  const base = async () => { /* fx5 (base): close the open suture / uncover / impression tasks whose step (or a later one) is done */
  const o = await getRow(db, String(planId || '')); if (!o) return;
  const T = (await db.prepare(`SELECT id, kind, created, due, info FROM tasks WHERE plan=? AND done=0 AND kind IN ('suture','uncover','impr')`).bind(o.id).all()).results; if (!T.length) return;
  const A0 = (await db.prepare(`SELECT a.id, a.kind, a.day, COALESCE(k.info,'') info, k.created tc FROM appts a LEFT JOIN tasks k ON k.id=a.task WHERE a.plan=? AND a.st='done' AND a.kind IN ('suture','uncover','impr')`).bind(o.id).all()).results, A = A0.filter(a => a.day <= tehranDay()); /* audit2 #16: not a future day */
  const pr = parseJsonOr(o.pros, null) || {}, st = pr.stage || '', prLv = st === 'impr' ? 2 : (st && !['heal', 'impr', 'fail', 'pause'].includes(st)) ? 3 : 0, now = nowIso(), ops = [];
  /* audit2 #22: an uncovering / impression task of a later session (another task of its kind was made before it) closes only for its own teeth: a done visit
     whose task names all its teeth, or (teeth unknown) a done visit on or after its due day; the stage closes it only when it is due or its teeth were
     uncovered (pros.unc / a done uncovering of those teeth) */
  const TH = s => String(s || '').split(',').map(x => x.trim()).filter(k => /^[UL][RL][1-8]$/.test(k)), today = tehranDay();
  const AK = (await db.prepare(`SELECT id, kind, created, info FROM tasks WHERE plan=? AND kind IN ('uncover','impr')`).bind(o.id).all()).results;
  const older = t => AK.some(u => u.id !== t.id && u.kind === t.kind && String(u.created || '') < String(t.created || ''));
  const since = (t, at) => !!at && String(at) >= String(t.created || ''), uncAt = k => ((pr.unc || {})[k] || {}).at; /* an uncovering of the tooth's earlier implant does not count */
  /* the teeth of a visit, for a work: a visit whose own work is older than this one was for the tooth's earlier implant (or left the tooth out) */
  const of = (a, t) => a.tc && Date.parse(a.tc) < Date.parse(t.created) - 5000 ? [] : TH(a.info);
  const uncovered = (t, k) => since(t, uncAt(k)) || A.some(a => a.kind === 'uncover' && a.day >= (tehranDay(t.created) || '') && of(a, t).includes(k));
  const covers = (a, t) => { const tT = TH(t.info), aT = TH(a.info); return tT.length && aT.length ? tT.every(k => aT.includes(k)) : String(t.due || '') <= a.day; };
  /* audit2 review: the stage closes a later session's task that names its teeth only when those teeth are done (uncovering: uncovered; impression: their
     per-tooth stage is past the impression) — not by its due day; the due day is used only when the task names no teeth */
  const P = pr.stage ? getProsthesisPath(getProsthesisType(pr)) : [], iI = P.indexOf('impr'), ts = pr.ts && typeof pr.ts === 'object' ? pr.ts : {};
  const tDone = (t, tT) => t.kind === 'uncover' ? tT.every(k => uncovered(t, k)) : tT.every(k => iI >= 0 && P.indexOf(ts[k]) > iI);
  /* 2026-12-22: works of different teeth side by side (another uncovering / impression names other teeth). Each closes for its own teeth: what was done
     since it was made and is known by tooth decides — a visit whose task names teeth, a prosthesis session (its teeth, also when nobody recorded the
     uncovering), a recorded uncovering. Only when nothing is known by tooth do the general rules close the first work: a visit that names no teeth, a
     stage set by hand. An overdue work ends with the delivery. */
  const split = (t, tT) => tT.length > 0 && AK.some(u => { const x = u.id === t.id ? [] : TH(u.info); return x.length > 0 && (x.some(k => !tT.includes(k)) || tT.some(k => !x.includes(k))); });
  const S = (Array.isArray(pr.sess) ? pr.sess : []).filter(x => x && ['impr', 'crimpr', 'rscr', 'rabt', 'deliv'].includes(x.ty || x.work) && x.pt).map(x => ({ at: x.at, T: Object.keys(x.pt).filter(k => x.pt[k] === 'a') })).filter(x => x.T.length);
  const ownDone = (t, tT, td, lv) => {
    const V = A.filter(a => FOLLOW_UP_STEP_LEVELS[a.kind] >= lv && a.day >= td), N = A0.filter(a => FOLLOW_UP_STEP_LEVELS[a.kind] >= lv && a.day >= td && TH(a.info).length), K = N.map(a => of(a, t)) /* its teeth are known also when the patient came before its day */.concat(S.filter(x => since(t, x.at)).map(x => x.T));
    if (tT.every(k => K.some(x => x.includes(k)) || (t.kind === 'uncover' && since(t, uncAt(k))))) return true;
    const recorded = t.kind === 'uncover' && Object.keys(pr.unc || {}).some(k => uncAt(k)), first = !older(t);
    const known = a => a.kind === 'uncover' && Object.keys(pr.unc || {}).some(k => tehranDay(uncAt(k)) === a.day); /* its teeth were recorded */
    if (V.some(a => !TH(a.info).length && !known(a) && (a.kind === t.kind || !recorded) && ((first && a.kind === t.kind) || (first && !K.length) || String(t.due || '') <= a.day))) return true;
    if (!(prLv >= lv && String(pr.at || '') >= String(t.created || ''))) return false;
    if (st === 'done' && String(t.due || '') <= today) return true;
    return !K.length && !recorded && (first || tDone(t, tT)); };
  for (const t of T) {
    const td = tehranDay(t.created) || '0000-00-00', lv = FOLLOW_UP_STEP_LEVELS[t.kind], lt = t.kind !== 'suture' && older(t), tT = TH(t.info);
    const hit = t.kind !== 'suture' && split(t, tT) ? ownDone(t, tT, td, lv) : A.some(a => FOLLOW_UP_STEP_LEVELS[a.kind] >= lv && a.day >= td && (!lt || covers(a, t))) || (prLv >= lv && String(pr.at || '') >= String(t.created || '') && (!lt || (tT.length ? tDone(t, tT) : String(t.due || '') <= today)));
    if (!hit) continue;
    ops.push(db.prepare('UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=? AND done=0').bind(now, 'انجام شد (مرحله‌ی بعد ثبت شد)', t.id), db.prepare(`UPDATE appts SET st='cancel' WHERE task=? AND st='set'`).bind(t.id));
  }
  if (ops.length) { ops.push(bumpQueueVersion(db)); await db.batch(ops); }
  };
  /* fix7b B2: an uncovering of earlier implants does not close the suture visit of a later session that is not due yet */
  const withB2 = async () => {
  const pid = String(planId || ''), td = tehranDay();
  const keep = pid ? (await db.prepare("SELECT id, created FROM tasks WHERE plan=? AND done=0 AND kind='suture' AND due>?").bind(pid, td).all()).results : [];
  const r = await base();
  for (const t of keep) {
    const cur = await db.prepare('SELECT done, note FROM tasks WHERE id=?').bind(t.id).first(); if (!cur || !Number(cur.done) || cur.note !== 'انجام شد (مرحله‌ی بعد ثبت شد)') continue;
    if (await db.prepare("SELECT id FROM appts WHERE plan=? AND kind='suture' AND st='done' AND day>=? AND day<=?").bind(pid, tehranDay(t.created) || '0000-00-00', td).first()) continue; /* audit2 #16 */
    await db.batch([db.prepare("UPDATE tasks SET done=0, doneAt='', note='' WHERE id=?").bind(t.id), db.prepare("UPDATE appts SET st='set' WHERE task=? AND st='cancel'").bind(t.id)]);
  }
  return r;
  };
  /* fix7c A1 / A6: suture, uncover and impression reminders are not closed by the prosthesis stage before an impression really happened
     (tmpx / tmpd are «after surgery», not «after impression»); the suture reminder closes only by a done visit */
  const o = await getRow(db, String(planId || '')); if (!o) return withB2();
  const T = (await db.prepare(`SELECT id, kind, created FROM tasks WHERE plan=? AND done=0 AND kind IN ('suture','uncover','impr')`).bind(o.id).all()).results;
  if (!T.length) return withB2();
  const AP = (await db.prepare(`SELECT id, task FROM appts WHERE plan=? AND st='set' AND task IS NOT NULL`).bind(o.id).all()).results;
  const r = await withB2();
  const after = new Map((await db.prepare(`SELECT id, done, note FROM tasks WHERE plan=? AND kind IN ('suture','uncover','impr')`).bind(o.id).all()).results.map(x => [x.id, x]));
  const A = (await db.prepare(`SELECT kind, day FROM appts WHERE plan=? AND st='done' AND kind IN ('suture','uncover','impr') AND day<=?`).bind(o.id, tehranDay()).all()).results; /* audit2 #16 */
  const pr = parseJsonOr(o.pros, null) || {}, st = pr.stage || '', lv = st === 'impr' ? 2 : (st && !['heal', 'impr', 'fail', 'pause', 'tmpx', 'tmpd'].includes(st)) ? 3 : 0, ops = [];
  for (const t of T) {
    const x = after.get(t.id); if (!x || !Number(x.done) || x.note !== 'انجام شد (مرحله‌ی بعد ثبت شد)') continue;
    const tl = FOLLOW_UP_STEP_LEVELS[t.kind], td = tehranDay(t.created) || '0000-00-00';
    const keep = A.some(a => FOLLOW_UP_STEP_LEVELS[a.kind] >= tl && a.day >= td) || (t.kind !== 'suture' && lv >= tl && String(pr.at || '') >= String(t.created || ''));
    if (keep) continue;
    ops.push(db.prepare(`UPDATE tasks SET done=0, doneAt='', note='' WHERE id=?`).bind(t.id));
    AP.filter(a => a.task === t.id).forEach(a => ops.push(db.prepare(`UPDATE appts SET st='set' WHERE id=? AND st='cancel'`).bind(a.id)));
  }
  if (ops.length) { ops.push(bumpQueueVersion(db)); await db.batch(ops); }
  return r;
}
