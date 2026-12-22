/* ---- prosthesis stages + lab orders ---- */
async function prosSet__0(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const st = PROS_ST.includes(req.stage) && !['fail', 'pause'].includes(req.stage) ? req.stage : '';
  if (!st) return { ok: false, error: 'مرحله نامعتبر است.' };
  const pr = parse(o.pros, null) || { log: [], type: pr2TypeOf(o) }; pr.log = pr.log || []; pr.type = pr2Type(pr);
  if (pr.stage === 'pause' || pr.stage === 'fail') return { ok: false, error: pr.stage === 'pause' ? 'درمان پروتز متوقف است؛ اول «ادامه‌ی درمان» را بزنید.' : 'شکست ایمپلنت ثبت شده؛ مراحل بعد از کاشت دوباره شروع می‌شود.' };
  if (!pr2Path(pr.type).includes(st)) return { ok: false, error: 'این مرحله در مسیر «' + PR2_TL[pr.type] + '» نیست.' };
  if (pr.stage === st && !req.note && !req.rep) return { ok: true, pros: pr };
  if (pr.stage !== st) { delete pr.wait; if (st !== 'lab') delete pr.after; }
  const rep = st === 'done' && !!pr.repair; if (rep) { pr.repairs = (pr.repairs || []).concat([Object.assign({}, pr.repair, { end: nowIso(), res: 'lab' })]).slice(-10); delete pr.repair; }
  const pv = pr.stage; pr.stage = st; pr.at = nowIso(); m61Up(pr, pv); const E = st === 'done' ? await pr2DoneOps(db, o, pr, rep, req.pt) : null; pr.log.push(Object.assign({ k: st, at: pr.at, by: tcut(req.by, 60), note: [tcut(req.note, 300), E && E.txt].filter(Boolean).join(' · ') }, req.rep ? { rep: 1 } : {})); pr.log = pr.log.slice(-60);
  const ops = [db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bump(db)];
  if (st === 'done') {
    ops.push(...E.ops);
    ops.push(db.prepare(`UPDATE labs SET st='done', upd=? WHERE plan=? AND st NOT IN ('done','cancel')`).bind(nowIso(), o.id), lbump(db));
    const has = await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='recall' AND done=0`).bind(o.id).first();
    if (!has) ops.push(taskIns(db, o, 'recall', addMonths(6), 'چکاپ ۶ ماهه بعد از تحویل پروتز'));
    if (!(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='pweek' AND done=0`).bind(o.id).first())) ops.push(taskIns(db, o, 'pweek', addDays(7), 'تماس یک هفته بعد از تحویل پروتز'));
  }
  await db.batch(ops);
  return { ok: true, pros: pr };
}
/* prosSet layer 1 (was prosthesis/prosthesis-path.js) */
/* delivered by any path → the «کار لابراتوار آماده» task is closed */
async function prosSet__1(db, req) {
  const r = await prosSet__0(db, req);
  if (r && r.ok && r.pros && r.pros.stage === 'done') { const id = String(req.id || ''); const c = await closeTasks(db, id, ['labready'], 'پروتز تحویل شد').run(); if (c && c.meta && c.meta.changes) await bump(db).run(); }
  return r;
}
/* prosSet layer 2 (was prosthesis/prosthesis-lab-flow.js): W8 — no prosthesis case for a patient without surgery (prosthesis-only and paper files excepted) */
async function prosSet__2(db, req) { if (!req._auto) { const o = await getRow(db, req.id); if (o && !o.pros && !f7cCanPros(o)) return { ok: false, error: F7C_NOSURG }; } return prosSet__1.apply(this, arguments); }
/* prosSet layer 3 (was plans/surgery-only-patients.js) */
async function prosSet(db, req) { try { const o = await getRow(db, String((req && req.id) || '')); if (o && pl11IO(o)) return { ok: true, skipped: 'iOnly' }; } catch (e) { } return prosSet__2.apply(this, arguments); }
