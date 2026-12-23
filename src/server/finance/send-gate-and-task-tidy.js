/* ---- fx5: full-sweep fixes (2026-11-03): sendDoc gate, approvals after success, task/appointment tidy, surgery not done, backup in parts ---- */
FX3_G.sendDoc = 1;
STAFF_ACTIONS.fx5SurgCancel = 1; SURG_ACTIONS.fx5SurgCancel = 1;
const fx5PonlyNew = pros => { const p = parse(pros, null); return !!(p && p.pOnly && p.stage === 'impr' && (p.log || []).length <= 1); };
const FX5_LV = { suture: 1, uncover: 2, impr: 3 };
/* automatic suture / uncover / impression tasks close when that step (or a later one) is done by any path */
/* fx5Tidy — one definition, contains layers: fx5 (the base) + fix7b B2 (surgery/065) + fix7c A1 / A6 (prosthesis/066). The three parts stay apart
   (each reads the tasks by itself and they run nested: fix7c around fix7b around the base), exactly as the old chain did. */
async function fx5Tidy(db, planId) {
  const base = async () => { /* fx5 (base): close the open suture / uncover / impression tasks whose step (or a later one) is done */
  const o = await getRow(db, String(planId || '')); if (!o) return;
  const T = (await db.prepare(`SELECT id, kind, created, due, info FROM tasks WHERE plan=? AND done=0 AND kind IN ('suture','uncover','impr')`).bind(o.id).all()).results; if (!T.length) return;
  const A0 = (await db.prepare(`SELECT a.id, a.kind, a.day, COALESCE(k.info,'') info, k.created tc FROM appts a LEFT JOIN tasks k ON k.id=a.task WHERE a.plan=? AND a.st='done' AND a.kind IN ('suture','uncover','impr')`).bind(o.id).all()).results, A = A0.filter(a => a.day <= tehranDay()); /* audit2 #16: not a future day */
  const pr = parse(o.pros, null) || {}, st = pr.stage || '', prLv = st === 'impr' ? 2 : (st && !['heal', 'impr', 'fail', 'pause'].includes(st)) ? 3 : 0, now = nowIso(), ops = [];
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
  const P = pr.stage ? pr2Path(pr2Type(pr)) : [], iI = P.indexOf('impr'), ts = pr.ts && typeof pr.ts === 'object' ? pr.ts : {};
  const tDone = (t, tT) => t.kind === 'uncover' ? tT.every(k => uncovered(t, k)) : tT.every(k => iI >= 0 && P.indexOf(ts[k]) > iI);
  /* 2026-12-22: works of different teeth side by side (another uncovering / impression names other teeth). Each closes for its own teeth: what was done
     since it was made and is known by tooth decides — a visit whose task names teeth, a prosthesis session (its teeth, also when nobody recorded the
     uncovering), a recorded uncovering. Only when nothing is known by tooth do the general rules close the first work: a visit that names no teeth, a
     stage set by hand. An overdue work ends with the delivery. */
  const split = (t, tT) => tT.length > 0 && AK.some(u => { const x = u.id === t.id ? [] : TH(u.info); return x.length > 0 && (x.some(k => !tT.includes(k)) || tT.some(k => !x.includes(k))); });
  const S = (Array.isArray(pr.sess) ? pr.sess : []).filter(x => x && ['impr', 'crimpr', 'rscr', 'rabt', 'deliv'].includes(x.ty || x.work) && x.pt).map(x => ({ at: x.at, T: Object.keys(x.pt).filter(k => x.pt[k] === 'a') })).filter(x => x.T.length);
  const ownDone = (t, tT, td, lv) => {
    const V = A.filter(a => FX5_LV[a.kind] >= lv && a.day >= td), N = A0.filter(a => FX5_LV[a.kind] >= lv && a.day >= td && TH(a.info).length), K = N.map(a => of(a, t)) /* its teeth are known also when the patient came before its day */.concat(S.filter(x => since(t, x.at)).map(x => x.T));
    if (tT.every(k => K.some(x => x.includes(k)) || (t.kind === 'uncover' && since(t, uncAt(k))))) return true;
    const recorded = t.kind === 'uncover' && Object.keys(pr.unc || {}).some(k => uncAt(k)), first = !older(t);
    const known = a => a.kind === 'uncover' && Object.keys(pr.unc || {}).some(k => tehranDay(uncAt(k)) === a.day); /* its teeth were recorded */
    if (V.some(a => !TH(a.info).length && !known(a) && (a.kind === t.kind || !recorded) && ((first && a.kind === t.kind) || (first && !K.length) || String(t.due || '') <= a.day))) return true;
    if (!(prLv >= lv && String(pr.at || '') >= String(t.created || ''))) return false;
    if (st === 'done' && String(t.due || '') <= today) return true;
    return !K.length && !recorded && (first || tDone(t, tT)); };
  for (const t of T) {
    const td = tehranDay(t.created) || '0000-00-00', lv = FX5_LV[t.kind], lt = t.kind !== 'suture' && older(t), tT = TH(t.info);
    const hit = t.kind !== 'suture' && split(t, tT) ? ownDone(t, tT, td, lv) : A.some(a => FX5_LV[a.kind] >= lv && a.day >= td && (!lt || covers(a, t))) || (prLv >= lv && String(pr.at || '') >= String(t.created || '') && (!lt || (tT.length ? tDone(t, tT) : String(t.due || '') <= today)));
    if (!hit) continue;
    ops.push(db.prepare('UPDATE tasks SET done=1, doneAt=?, note=? WHERE id=? AND done=0').bind(now, 'انجام شد (مرحله‌ی بعد ثبت شد)', t.id), db.prepare(`UPDATE appts SET st='cancel' WHERE task=? AND st='set'`).bind(t.id));
  }
  if (ops.length) { ops.push(bump(db)); await db.batch(ops); }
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
  const pr = parse(o.pros, null) || {}, st = pr.stage || '', lv = st === 'impr' ? 2 : (st && !['heal', 'impr', 'fail', 'pause', 'tmpx', 'tmpd'].includes(st)) ? 3 : 0, ops = [];
  for (const t of T) {
    const x = after.get(t.id); if (!x || !Number(x.done) || x.note !== 'انجام شد (مرحله‌ی بعد ثبت شد)') continue;
    const tl = FX5_LV[t.kind], td = tehranDay(t.created) || '0000-00-00';
    const keep = A.some(a => FX5_LV[a.kind] >= tl && a.day >= td) || (t.kind !== 'suture' && lv >= tl && String(pr.at || '') >= String(t.created || ''));
    if (keep) continue;
    ops.push(db.prepare(`UPDATE tasks SET done=0, doneAt='', note='' WHERE id=?`).bind(t.id));
    AP.filter(a => a.task === t.id).forEach(a => ops.push(db.prepare(`UPDATE appts SET st='set' WHERE id=? AND st='cancel'`).bind(a.id)));
  }
  if (ops.length) { ops.push(bump(db)); await db.batch(ops); }
  return r;
}
async function fx5Before(req, env) {
  const db = env.DB, a = req && req.action;
  if (a === 'fxFile' && req.op !== 'next') { const o = await getRow(db, String(req.id || '')); return { kv: xlNum(await kvGet(db, 'xl:fileno')), old: o ? String(((parse(o.data, {}) || {}).h || {}).file || '') : '' }; }
  if (a === 'apptSet' && req.aid) return { ap: await db.prepare('SELECT id, plan, kind, task FROM appts WHERE id=?').bind(String(req.aid)).first() };
  return null;
}
async function fx5After__0(out, req, env, b) {
  try {
    if (!out || typeof out !== 'object' || out.ok === false) return out;
    const db = env.DB, a = req.action;
    if (typeof req._fx4ok === 'string' && /^fx4ok:.+:(surg|dis|deliv)$/.test(req._fx4ok)) await db.prepare('DELETE FROM kv WHERE k=?').bind(req._fx4ok).run(); /* the reception approval is used only when the step really happened */
    if (a === 'apptSet' && b && b.ap) {
      const ap = b.ap, t = ap.task ? await db.prepare('SELECT id, kind FROM tasks WHERE id=?').bind(ap.task).first() : null;
      if (t && t.kind === 'book') { const o = ap.plan ? await getRow(db, ap.plan) : null;
        if (req.st === 'set' || (o && (Number(o.surgN) > 0 || ['surgery', 'surgdone', 'surgpart'].includes(o.queue || '')) && !(['surgdone', 'surgpart'].includes(o.queue || '') && ['noshow', 'cancel'].includes(req.st)) /* audit2 #24: an operated / partly operated patient keeps the booking task of a missed visit */)) await db.prepare('UPDATE tasks SET done=1, doneAt=? WHERE id=?').bind(nowIso(), t.id).run(); }
      if (ap.plan) await fx5Tidy(db, ap.plan);
    }
    if (['sendDoc', 'prosSess', 'prosSet', 'prosAct', 'labNew', 'apptSave'].includes(a)) { const pid = String(req.id || req.plan || (req.appt && req.appt.plan) || ''); if (pid) await fx5Tidy(db, pid); }
    if (a === 'surgSave' && req.finish) { const id = String(req.id || ''); /* a surgery booked for another day is not needed any more — but the re-implant visit of a removed implant that still waits is,
        and so is one booked after the surgery ended (the same save sent again later) */
      const o = await getRow(db, id), wait = p5Waiting((o && parse(o.pros, null)) || {}).length ? " AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.id=appts.task AND t.kind='book' AND t.info='reimp')" : '', end = String((parse(o && o.surg, null) || {}).finishedAt || '9');
      await db.batch([db.prepare(`UPDATE appts SET st='cancel' WHERE plan=? AND st='set' AND day>=? AND kind IN ('surg','tooth','soft') AND COALESCE(created,'')<=?${wait}`).bind(id, tehranDay(), end), db.prepare(`UPDATE tasks SET done=1, doneAt=? WHERE plan=? AND kind='book' AND done=0 AND COALESCE(info,'') NOT IN ('cont','reimp') AND COALESCE(created,'')<=?`).bind(nowIso(), id, end), bump(db)]);
      if (wait) await p5KeepBooking(db, id, (req.session || {}).by); }
    if (a === 'queueDelete' && req.id && !(await getRow(db, String(req.id)))) { await fxInit(db); await db.batch([db.prepare('DELETE FROM files WHERE plan=?').bind(String(req.id)), db.prepare('DELETE FROM fx_note WHERE plan=?').bind(String(req.id))]); }
    if (a === 'fxFile' && b && out.file) { /* a mistyped big number does not keep the counter up after it is corrected */
      const f = String(out.file), old = b.old || '';
      if (/^\d{1,7}$/.test(f) && Number(f) > b.kv) await kvSet(db, 'fx5:fileno:prev:' + f, String(b.kv)).run();
      if (old && old !== f && /^\d{1,7}$/.test(old) && Number(old) === b.kv) { const prev = xlNum(await kvGet(db, 'fx5:fileno:prev:' + old));
        const { results } = await db.prepare("SELECT json_extract(data,'$.h.file') f FROM plans WHERE json_valid(data)").all(); let m = prev; results.forEach(r => { const n = xlNum(r.f); if (n > m && n < 10000000) m = n; });
        if (m && m < b.kv) await kvSet(db, 'xl:fileno', String(m)).run(); }
    }
  } catch (e) { console.error('fx5After', e && e.message); }
  return out;
}
/* fx5After layer 1 (was auth/record-author-stamp.js) */
function fx5After(out, req, env, b) { return fx5After__0.call(this, out, req, env && env.DB ? Object.assign({}, env, { DB: whoDb(env.DB, req) }) : env, b); }
/* «امروز جراحی نشد»: every patient on the surgeon's list goes back where he came from; today's surgery appointment is not «done» */
/* layers: fix7b (surgery/065) — the fx5 body was replaced at import, before any call, so only the fix7b version is here */
async function fx5SurgCancel(db, req, role) {
  if (!['staff', 'surgery', 'consultant', 'manager'].includes(role)) return { ok: false, error: 'این کار با این ورود ممکن نیست.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o.queue !== 'surgery') return { ok: false, error: 'این بیمار در کارتابل جراحی نیست.' };
  const why = tcut(req.reason, 300); if (why.length < 3) return { ok: false, error: 'دلیل را بنویسید.' };
  const sg = parse(o.surg, null) || {}, back = sg.fx7back && typeof sg.fx7back === 'object' ? sg.fx7back : null, n = (sg.sessions || []).length || Number(o.surgN) || 0;
  const to = !n ? 'done' : back ? (back.q === 'surgdone' || back.q === 'surgpart' ? back.q : (back.fin ? 'surgdone' : 'surgpart')) : (sg.finishedAt ? 'surgdone' : 'surgpart');
  delete sg.fx7back; if (to === 'surgdone') sg.finished = true; else if (to === 'surgpart') sg.finished = false;
  const now = nowIso(), td = tehranDay(), who = tcut((req._user && req._user.name) || req.by, 60), ops = [];
  ops.push(db.prepare("UPDATE plans SET queue=?, surg=?, surgAt=CASE WHEN ?='done' THEN '' ELSE surgAt END WHERE id=? AND queue='surgery'").bind(to, JSON.stringify(sg), to, o.id));
  const apIds = back && Array.isArray(back.ap) ? back.ap.map(String).slice(0, 20) : null, apNote = 'انجام نشد — ' + why;
  const apSet = "UPDATE appts SET st='cancel', note=substr(CASE WHEN COALESCE(note,'')='' THEN ? ELSE note || ' · ' || ? END,1,300) WHERE plan=? AND st='done' AND ";
  if (apIds) { if (apIds.length) ops.push(db.prepare(apSet + 'id IN (' + apIds.map(() => '?').join(',') + ')').bind(apNote, apNote, o.id, ...apIds)); }
  else ops.push(db.prepare(apSet + "day=? AND kind IN ('surg','tooth','soft')").bind(apNote, apNote, o.id, td));
  let title;
  if (to === 'done') { ops.push(closeTasks(db, o.id, ['book'], 'جایگزین شد'), taskIns(db, o, 'book', td, tcut('جراحی انجام نشد: ' + why, 300))); title = 'جراحی انجام نشد؛ بیمار به نوبت‌دهی برگشت'; }
  else if (to === 'surgpart') { if (!(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0").bind(o.id).first())) ops.push(taskIns(db, o, 'book', td, 'cont')); title = 'جلسه‌ی امروز جراحی انجام نشد؛ بیمار به «ادامه‌ی جراحی» برگشت'; }
  else { title = 'جلسه‌ی اضافه‌ی جراحی انجام نشد؛ بیمار به «جراحی‌شده» برگشت';
    /* audit2 #23: a re-implant that did not happen keeps its booking (toSurgery closed it): an open removed failure gets the «reimp» booking task again */
    const pr = parse(o.pros, null) || {}, rf = (pr.stage === 'fail' && pr.fail && pr.fail.removed) || (pr.fails || []).some(f => f && f.cont && f.removed && !f.end && !f.pon && !f.wo); /* review: not a tooth made a pontic / left out (m61) */
    if (rf && !(await db.prepare("SELECT id FROM tasks WHERE plan=? AND kind='book' AND done=0").bind(o.id).first())) { ops.push(taskIns(db, o, 'book', td, 'reimp')); title += '؛ نوبت‌دهی کاشت دوباره برگشت'; } }
  ops.push(db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, who, role, 'fx5sc', 'plan', title, tcut(why, 500)), bump(db));
  await db.batch(ops);
  return { ok: true, back: to };
}
/* the JSON backup sends file contents in parts, so a large photo archive never breaks it */
const FX5_FILE_BUDGET = 120e6;
async function fx5Files(db, after, budget) {
  const meta = (await db.prepare('SELECT id, LENGTH(data) n FROM files WHERE id>? ORDER BY id').bind(String(after || '')).all()).results, take = []; let sum = 0, next = '';
  for (const m of meta) { if (take.length && sum + (Number(m.n) || 0) > budget) { next = take[take.length - 1]; break; } take.push(m.id); sum += Number(m.n) || 0; }
  const rows = []; for (let i = 0; i < take.length; i += 50) { const ids = take.slice(i, i + 50); rows.push(...(await db.prepare(`SELECT * FROM files WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).bind(...ids).all()).results); }
  return { rows, next };
}
async function fx5BackupFiles(db, req) { const r = await fx5Files(db, tcut(req.after, 80), Math.min(FX5_FILE_BUDGET, Math.max(1e6, Number(req.max) || 20e6))); return { ok: true, at: nowIso(), part: 'files', tables: { files: r.rows }, next: r.next }; }

