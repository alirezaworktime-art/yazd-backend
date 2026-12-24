/* the prosthesis stage of a patient: setting it by hand and saving it */
/* writes the new stage; «تحویل» also closes the lab orders and plans the recall and the one-week call */
async function saveProsStage(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const st = PROSTHESIS_STAGES.includes(req.stage) && !['fail', 'pause'].includes(req.stage) ? req.stage : '';
  if (!st) return { ok: false, error: 'مرحله نامعتبر است.' };
  const pr = parseJsonOr(o.pros, null) || { log: [], type: detectProsthesisType(o) }; pr.log = pr.log || []; pr.type = getProsthesisType(pr);
  if (pr.stage === 'pause' || pr.stage === 'fail') return { ok: false, error: pr.stage === 'pause' ? 'درمان پروتز متوقف است؛ اول «ادامه‌ی درمان» را بزنید.' : 'شکست ایمپلنت ثبت شده؛ مراحل بعد از کاشت دوباره شروع می‌شود.' };
  if (!getProsthesisPath(pr.type).includes(st)) return { ok: false, error: 'این مرحله در مسیر «' + PROSTHESIS_TYPE_LABELS[pr.type] + '» نیست.' };
  if (pr.stage === st && !req.note && !req.rep) return { ok: true, pros: pr };
  if (pr.stage !== st) { delete pr.wait; if (st !== 'lab') delete pr.after; }
  const rep = st === 'done' && !!pr.repair; if (rep) { pr.repairs = (pr.repairs || []).concat([Object.assign({}, pr.repair, { end: nowIso(), res: 'lab' })]).slice(-10); delete pr.repair; }
  const pv = pr.stage; pr.stage = st; pr.at = nowIso(); syncToothStages(pr, pv); const E = st === 'done' ? await buildProsthesisDeliveryClosingOps(db, o, pr, rep, req.pt) : null; pr.log.push(Object.assign({ k: st, at: pr.at, by: trimToLength(req.by, 60), note: [trimToLength(req.note, 300), E && E.txt].filter(Boolean).join(' · ') }, req.rep ? { rep: 1 } : {})); pr.log = pr.log.slice(-60);
  const ops = [db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db)];
  if (st === 'done') {
    ops.push(...E.ops);
    ops.push(db.prepare(`UPDATE labs SET st='done', upd=? WHERE plan=? AND st NOT IN ('done','cancel')`).bind(nowIso(), o.id), bumpLabVersion(db));
    const has = await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='recall' AND done=0`).bind(o.id).first();
    if (!has) ops.push(taskIns(db, o, 'recall', addMonths(6), 'چکاپ ۶ ماهه بعد از تحویل پروتز'));
    if (!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='pweek' AND done=0`).bind(o.id).first())) ops.push(taskIns(db, o, 'pweek', addDays(7), 'تماس یک هفته بعد از تحویل پروتز'));
  }
  await db.batch(ops);
  return { ok: true, pros: pr };
}
/* prosSet: moves the prosthesis to a stage. A patient who only wants implants has no prosthesis; no prosthesis case for a patient without surgery
   (prosthesis-only and paper files excepted); delivered by any path closes the «کار لابراتوار آماده است» task. */
async function prosSet(db, req) {
  try { const o = await getRow(db, String((req && req.id) || '')); if (o && isImplantOnly(o)) return { ok: true, skipped: 'iOnly' }; } catch (e) { }
  if (!req._auto) { const o = await getRow(db, req.id); if (o && !o.pros && !canStartProsthesis(o)) return { ok: false, error: NO_SURGERY_YET_ERROR }; }
  const r = await saveProsStage(db, req);
  if (r && r.ok && r.pros && r.pros.stage === 'done') { const id = String(req.id || ''); const c = await closeTasks(db, id, ['labready'], 'پروتز تحویل شد').run(); if (c && c.meta && c.meta.changes) await bumpQueueVersion(db).run(); }
  return r;
}
