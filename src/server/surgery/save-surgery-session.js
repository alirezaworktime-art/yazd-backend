/* saving a surgery session */
/* saves a surgery session: tidies the session that was sent, checks the fixtures and remembers the state before, stores the session (storeSurgerySession), then the
   follow-ups (uncovering / impression tasks, refund netting, surgery-only patients, history, the held impression task) */
async function surgSave(db, req) {
  const again = await surgSaveAgain(db, req); if (again) return again;
  /* healing: the marks are cleaned; healing the plan does not charge is dropped or refused */
  try { if (req && req.session && typeof req.session === 'object') { const o = await getRow(db, String(req.id || '')), sg0 = o && parseJsonOr(o.surg, null), c = o && (sessionCountsGuard(parseJsonOr(o.data, {}) || {}, sg0, req, req[CORRECTED_SESSION_MARK]) || addedExtImplantGuard(o, sg0, req, req[CORRECTED_SESSION_MARK]) || overdentureFixtureGuard(o, sg0, req, req[CORRECTED_SESSION_MARK])); if (c) return c; cleanSessionHealing(req.session); const e = await healingPriceGuard(db, o, req) || await dropUnchargedHealing(db, o, req); if (e) return e; } } catch (e) { delete req.hp; console.error('td4 hl', e && e.message); }
  /* m46c: «othx» — teeth, count and doctor of every «oth» row (counted before m31 tidies «oth») */
  try { const ses = req && req.session; if (ses && typeof ses === 'object' && ses.othx !== undefined) {
    const n = Array.isArray(ses.oth) ? ses.oth.filter(o => o && String(o.t || '').trim()).length : 0;
    const L = (Array.isArray(ses.othx) ? ses.othx : []).slice(0, Math.min(20, n)).map(x => { x = x && typeof x === 'object' ? x : {}; const c = Math.round(Number(toEnglishDigits(String(x.n == null ? '' : x.n)).replace(/[^\d]/g, ''))) || 0;
      return { teeth: (Array.isArray(x.teeth) ? x.teeth : []).map(String).filter(k => /^[UL][RL][1-8]$/.test(k)).filter((k, i, a) => a.indexOf(k) === i).slice(0, 32), n: c > 0 && c <= 99 ? c : 0, doc: trimToLength(String(x.doc || '').trim(), 60) }; });
    if (L.some(x => x.teeth.length || x.n || x.doc)) ses.othx = L; else delete ses.othx; } } catch (e) { console.error('m46c', e && e.message); if (req && req.session) delete req.session.othx; }
  /* m45a: suture kind; a «surgical guide» row without an amount gets the manager's tariff × jaws (added to the cost of the session) */
  try { const ses = req && req.session; if (ses && typeof ses === 'object') {
    if (ses.sut !== undefined && !['no', 'abs', 'non'].includes(ses.sut)) delete ses.sut;
    if (Array.isArray(ses.oth)) { let price = null, inPlan = null;
      for (const o of ses.oth.slice(0, 20)) { if (!o || typeof o.t !== 'string' || !o.t.trim().startsWith(SURGICAL_GUIDE_LABEL)) continue;
        const a = Number(toEnglishDigits(String(o.amt == null ? '' : o.amt)).replace(/[^\d.]/g, '')) || 0; if (a > 0) continue;
        if (price === null) { const s = await readSettings(db); price = parseSettingsPrice(((((s || {}).prices) || {}).arc_sgd || {}).price) || 0; } if (!price) continue;
        if (inPlan === null) { const row = await getRow(db, String(req.id || '')); inPlan = planGuideJaws(row ? parseJsonOr(row.data, {}) || {} : {}); }
        const J = guideRowJaws(o.t), L = J.filter(j => !inPlan.includes(j)), n = L.length; if (!n) continue; /* the plan has it: the row stays without amount */
        if (n < J.length) o.t = SURGICAL_GUIDE_LABEL + ' — ' + GUIDE_JAW[L[0]]; /* the plan has the other jaw */ o.amt = price * n; if (req.actual !== undefined && req.actual !== null && Number.isFinite(Number(req.actual))) req.actual = Number(req.actual) + price * n; } } } } catch (e) { console.error('m45a pre', e && e.message); }
  /* m42e: a session time from a wrong tablet clock is replaced by the server time (the tablet's value stays in «clk») */
  try { const ses = req && req.session; if (ses && typeof ses === 'object') { const t = Date.parse(ses.at), now = Date.now();
    if (!Number.isFinite(t) || t > now + 10 * 60000 || t < now - 7 * 864e5) { ses.clk = trimToLength(String(ses.at == null ? '' : ses.at), 40); ses.at = nowIso(); ses.jalali = formatJalaliDate(tehranDay()); } } }
  catch (e) { console.error('m42e clock', e && e.message); }
  /* m31: «oth» — other treatments of the session, at most 20 rows { t, amt } */
  try { const ses = req && req.session; if (ses && typeof ses === 'object' && ses.oth !== undefined) {
    const L = (Array.isArray(ses.oth) ? ses.oth : []).slice(0, 200).map(o => { const t = trimToLength(String((o && o.t) || '').trim(), 80), raw = toEnglishDigits(String(o && o.amt != null ? o.amt : '')).trim(), n = /^-/.test(raw) ? 0 : Math.round(Number(raw.replace(/[^\d.]/g, ''))); return t ? Object.assign({ t, amt: Number.isFinite(n) && n > 0 && n <= 1e10 ? n : 0 }, o.u ? { u: 1 } : {}) : null; }).filter(Boolean).slice(0, 20); /* td4 #5: u = the amount is one unit's */
    if (L.length) ses.oth = L; else delete ses.oth; } } catch (e) { console.error('m31 surgSave', e && e.message); if (req && req.session) delete req.session.oth; }
  /* fix7b: A9 every fixture needs brand, diameter and length; A3 a prosthesis record without a stage is put aside while the session is stored; the open
     uncovering / impression tasks as they are now */
  const ses = req.session && typeof req.session === 'object' ? req.session : {}, imp = ses.imp && typeof ses.imp === 'object' ? ses.imp : {};
  const bad = Object.keys(imp).filter(k => { const m = imp[k] || {}; return !String(m.b == null ? '' : m.b).trim() || !String(m.d == null ? '' : m.d).trim() || !String(m.l == null ? '' : m.l).trim(); });
  if (bad.length) return { ok: false, error: 'برند، قطر و طول فیکسچر این دندان‌ها ثبت نشده: ' + bad.slice(0, 12).map(k => trimToLength(k, 4)).join('، ') };
  const id = String(req.id || ''), o = await getRow(db, id);
  { const e = await setAddedGroupFixturePrices(db, o, ses, req[CORRECTED_SESSION_MARK], req); if (e) return e; }
  const stash = o && o.queue === 'surgery' && req.finish ? await stashUnstartedProsthesis(db, o) : null;
  const before = o ? (await db.prepare("SELECT id, kind, due, info, created FROM tasks WHERE plan=? AND done=0 AND kind IN ('uncover','impr')").bind(id).all()).results : [];
  let r; try {
    /* the assistant per unit (st), the session itself, then the re-implant of failed abutments */
    if (req.session && typeof req.session === 'object') { req.session.st = cleanUnitAssistants(req.session.st); if (!Object.keys(req.session.st).length) delete req.session.st; cleanSessionGbr(req.session); /* td2: GBR / GBR* totals per doctor */ }
    r = await storeSurgerySession(db, req);
    if (r && r.ok !== false) await closeReimplantedFailures(db, req).catch(e => console.error('p5AfterSurg', e && e.message));
  } catch (e) { if (stash) await restoreStashedProsthesis(db, id, stash, false); throw e; }
  if (stash) await restoreStashedProsthesis(db, id, stash, !!(r && r.ok !== false));
  if (r && r.ok !== false && o) await adjustFollowUpsAfterSurgery(db, o, req, before).catch(e => console.error('fix7b surg', e && e.message));
  /* R2: an open refund is netted against a new extra surgery cost */
  if (r && r.ok) { try { const n = await netOpenRefunds(db, req.id, req.by || 'سیستم', 'surgery'); if (n.used) { r.settle = n.settle; r.fx7net = n.used; } } catch (e) { console.error('fix7d net', e && e.message); } }
  /* pl11: «surgery only» patients get no prosthesis record / tasks */
  try { if (r && r.ok !== false) await clearImplantOnlyProsthesis(db, req.id); } catch (e) { console.error('pl11 surg', e && e.message); }
  /* m45a: a finished surgery whose cost is far from the plan leaves a line in the history */
  try { if (r && r.ok && req && req.finish) { const o = await getRow(db, req.id), sg = o && parseJsonOr(o.surg, null);
    if (sg && sg.finished) { const p = Number(sg.planned) || 0, a = Number(sg.actual) || 0;
      if (p > 0 && Math.abs(a - p) > Math.max(0.3 * p, 5e6)) await prepareFinanceEventInsert(db, o.id, 'surgAmt', 'اختلاف زیاد هزینه‌ی جراحی با طرح', 'طرح ' + p + ' تومان · انجام‌شده ' + a + ' تومان · اختلاف ' + (a - p), trimToLength(req.by || (req.session || {}).by, 60), req._role || 'surgery').run(); } } } catch (e) { console.error('m45a post', e && e.message); }
  /* m53a (3): the impression task is held while the surgery is not finished and comes back when it is */
  try { if (r && r.ok && req && req.id) { if (r.finished === false) await holdImpressionTask(db, String(req.id)); else if (r.finished === true) await releaseImpressionHold(db, String(req.id)); } } catch (e) { console.error('m53a impr', e && e.message); }
  return r;
}
/* the same save sent again after the first answer was lost in a server stop: the session (its sendId is kept with it) is answered as recorded, and the
   follow-ups after the main write that can run twice without harm are done; no money is counted again */
async function surgSaveAgain(db, req) {
  const sid = trimToLength(req && req.sendId, 80), o = sid ? await getRow(db, String(req.id || '')) : null, sg = o ? parseJsonOr(o.surg, null) : null, L = (sg && sg.sessions) || [], i = L.findIndex(x => x && x.sid === sid); if (i < 0) return null;
  if (i === L.length - 1 && o.queue === (req.finish ? 'surgdone' : 'surgpart')) try {
    const pr = parseJsonOr(o.pros, null); if (pr && !(pr.fails || []).some(f => f && String(f.at || '') > String(L[i].savedAt || ''))) await closeReimplantedFailures(db, req);
    await clearImplantOnlyProsthesis(db, o.id); if (req.finish) await releaseImpressionHold(db, o.id); else await holdImpressionTask(db, o.id);
  } catch (e) { console.error('surgSave again', e && e.message); }
  return { ok: true, n: i + 1, finished: !!req.finish, settle: o.settle || '', [SURGERY_COST_RESULT]: { actual: sg.actual, est: sg.est ? 1 : 0 } };
}
/* a new surgery session and the failed abutments: a failed tooth placed again ends its failure and is back on the chart (a delivered case
   reopens at the healing stage); the teeth of the same failure not placed yet stay an open failure with their own removal task / re-implant booking */
async function closeReimplantedFailures(db, req) {
  const o = await getRow(db, req.id), pr = o ? parseJsonOr(o.pros, null) : null; if (!pr) return;
  const IM = (req.session || {}).imp || {}, placed = new Set(Object.keys(IM).filter(k => !((IM[k] || {}).rs === 'fail' && !Number((IM[k] || {}).rep)))); /* audit2 #20: a tooth removed again is not placed */
  const by = trimToLength((req.session || {}).by, 60), now = nowIso(), teeth = [], ended = [], ops = [];
  (Array.isArray(pr.fails) ? pr.fails : []).forEach(f => { if (!f || !f.cont || f.end || !(f.teeth || []).some(k => placed.has(k))) return;
    const e = splitTeethFromFailure(f, [...placed]), d = e || f; if (e) ended.push(e); d.end = now; d.res = 'reimp';
    (d.teeth || []).forEach(k => { teeth.push(k); pr.map = pr.map || {}; if (!pr.map[k]) pr.map[k] = (d.map && d.map[k]) || 'a'; }); });
  if (teeth.length) {
    pr.fails = pr.fails.concat(ended).slice(-10);
    if (pr.stage === 'done') { pr.stage = 'heal'; pr.at = now; delete pr.after; delete pr.wait; pr.reimp = teeth; if (pr.ts && typeof pr.ts === 'object') teeth.forEach(k => { pr.ts[k] = 'heal'; }); const tk = await db.prepare(`SELECT due FROM tasks WHERE plan=? AND done=0 AND kind IN ('uncover','impr') ORDER BY due LIMIT 1`).bind(o.id).first(); pr.ready = tk ? tk.due : addMonths(4); }
    pr.log = (pr.log || []).concat([{ k: pr.stage, at: now, by, note: 'کاشت دوباره — دندان ' + teeth.join('، ') + (pr.stage === 'heal' ? '؛ پروتز این دندان‌ها از اول' : '؛ این دندان‌ها دوباره در «پایه و پونتیک»') }]).slice(-80);
    ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), ...await buildRemovalTaskUpdateOps(db, o.id, pr, teeth, 'کاشت دوباره انجام شد'));
    if (!listFailuresAwaitingReimplant(pr).length) ops.push(db.prepare(`UPDATE tasks SET done=1, doneAt=?, note=? WHERE plan=? AND done=0 AND kind='book' AND info='reimp'`).bind(now, 'کاشت دوباره انجام شد', o.id));
  }
  ops.push(...await buildWaitingReimplantBookingOps(db, o, pr, by));
  if (ops.length) await db.batch([...ops, bumpQueueVersion(db)]);
}
