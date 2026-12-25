/* prosthesis patients who have neither an appointment nor a task */
// a patient still in the discharge window after surgery (reception shows the «ترخیص» row) — prosthesis rows wait until discharge or day 60
const isAwaitingDischarge = o => { if (!['surgdone', 'surgpart'].includes(o.queue || '')) return false; const sg = parseJsonOr(o.surg, null) || {}; return !!(sg.lastDay && sg.lastDay >= addDays(-60) && !sg.dis); };
// win-back must not repeat a patient reception already has in a work list (needs-appointment list or an overdue prosthesis task)
async function getBusyProsthesisPlanIds(db, td) {
  const s = new Set((await listIdleProsthesisPatients(db, td)).map(x => x.id));
  (await db.prepare(`SELECT DISTINCT plan FROM tasks WHERE done=0 AND due<=? AND kind IN ('impr','uncover','labready','pcall','pfail','repair')`).bind(td).all()).results.forEach(x => s.add(x.plan));
  return s;
}
// staff: prosthesis patients who need an appointment (one place each; tasks, booked visits and pending decisions excluded)
async function listIdleProsthesisPatients(db, td) {
  const pl = (await db.prepare(`SELECT id, name, data, pros, queue, surg FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND json_extract(pros,'$.stage') IN ('tmpx','impr','jig','lab','rabt','frame','bite','tryin','deliv','fail') AND COALESCE(queue,'') NOT IN ('lost') UNION ALL SELECT id, name, data, pros, queue, surg FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND (json_extract(pros,'$.repair') IS NOT NULL)=1 AND COALESCE(json_extract(pros,'$.stage'),'')='done' AND COALESCE(queue,'') NOT IN ('lost')`).all()).results; /* perf2 */
  /* audit2 #23: a removed failure (some abutments; «ادامه» or a surgery-day removal) waiting for its re-implant, at any stage */
  const seen = new Set(pl.map(o => o.id)); (await db.prepare(`SELECT id, name, data, pros, queue, surg FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND json_type(pros,'$.fails')='array' AND typeof(id)<>'' AND COALESCE(queue,'') NOT IN ('lost') ORDER BY json_extract(pros,'$.lastSess.day'), rowid`).all()).results.forEach(o => { if (!seen.has(o.id)) { seen.add(o.id); o._rf = 1; pl.push(o); } });
  if (!pl.length) return [];
  const ids = pl.map(o => o.id), q = ids.map(() => '?').join(',');
  const [ol, ap, tk] = await db.batch([db.prepare(`SELECT DISTINCT plan FROM labs WHERE st NOT IN ('done','cancel') AND plan IN (${q})`).bind(...ids),
    db.prepare(`SELECT plan, kind FROM appts WHERE st='set' AND day>=? AND plan IN (${q})`).bind(td, ...ids),
    db.prepare(`SELECT plan, kind, info FROM tasks WHERE done=0 AND plan IN (${q}) AND (kind IN ('impr','labready','pfail','repair','book') OR (kind='reno' AND info IN ('impr','tryin','rabt','deliv','rscr','rpr','rmv','surg')))`).bind(...ids)]);
  const OL = new Set(ol.results.map(x => x.plan)), FA = new Set(ap.results.map(x => x.plan + '|' + x.kind)), TK = {};
  tk.results.forEach(x => { (TK[x.plan] = TK[x.plan] || []).push(x); });
  // an open task hides the patient only when it is the task for the step they need
  const covered = (plan, need, kind) => (TK[plan] || []).some(x => x.kind === 'labready' ? PROSTHESIS_TEST_STAGES.includes(need) || need === 'deliv' : x.kind === 'impr' ? need === 'impr' : x.kind === 'pfail' ? need === 'fail' : x.kind === 'repair' ? need === 'repair' : x.kind === 'book' ? need === 'reimp' : x.kind === 'reno' ? (x.info === kind || (kind === 'rabt' && x.info === 'rscr')) : false);
  const out = [];
  const rfOf = f => f && f.cont && f.removed && !f.end && !f.pon && !f.wo, rf = pr => (pr.fails || []).some(rfOf); /* audit2 #23 (review: a tooth made a pontic / left out by m61 waits for nothing) */
  for (const o of pl) {
    { const p = !o._rf && parseJsonOr(o.pros, {}), f = p && p.stage === 'fail' && p.fail; /* stopped by a failure while other teeth were implanted: waits for the prosthesis doctor (owner, 2026-12-24) */
      if (f && f.ask) { out.push({ id: o.id, name: o.name, phone: ((parseJsonOr(o.data, {}).h) || {}).phone || '', stage: 'fdec', days: Math.max(0, Math.floor((Date.now() - Date.parse(f.ask)) / 864e5)), teeth: f.teeth || [], newt: f.newt || [], doc: (p.pdoc && p.pdoc.name) || '' }); continue; } }
    if (o._rf || isAwaitingDischarge(o)) continue;
    const pr = parseJsonOr(o.pros, {}) || {}, st = pr.stage, days = pr.at ? Math.floor((Date.now() - Date.parse(pr.at)) / 864e5) : 0, phone = ((parseJsonOr(o.data, {}).h) || {}).phone || '';
    if (st === 'lab') { if (!OL.has(o.id) && days >= 3) out.push({ id: o.id, name: o.name, phone, stage: 'lab', days }); continue; }
    const need = st === 'done' ? 'repair' : st === 'fail' ? (pr.fail && pr.fail.removed ? 'reimp' : 'fail') : st, kind = STAGE_APPOINTMENT_KINDS[need];
    if (pr.wait || covered(o.id, need, kind) || (need === 'repair' && pr.repair && pr.repair.lab)) continue;
    if (FA.has(o.id + '|' + kind) || (kind === 'rabt' && FA.has(o.id + '|rscr'))) continue;
    out.push({ id: o.id, name: o.name, phone, stage: need, days, kind, type: getProsthesisType(pr), rk: need === 'repair' && pr.repair ? pr.repair.kind : '' });
  }
  /* audit2 #23: one place each — a patient not listed for his stage is listed for the re-implant when no booking task and no future surgery visit covers it */
  const inOut = new Set(out.map(x => x.id));
  for (const o of pl) {
    if (inOut.has(o.id) || isAwaitingDischarge(o)) continue; const pr = parseJsonOr(o.pros, {}) || {}; if (pr.stage === 'fail' || !rf(pr)) continue;
    if (covered(o.id, 'reimp', 'surg') || ['surg', 'tooth', 'soft'].some(k => FA.has(o.id + '|' + k))) continue;
    const f = (pr.fails || []).filter(rfOf).sort((a, b) => String(a.removed).localeCompare(String(b.removed)))[0] || {};
    out.push({ id: o.id, name: o.name, phone: ((parseJsonOr(o.data, {}).h) || {}).phone || '', stage: 'reimp', days: f.removed ? Math.floor((Date.now() - Date.parse(f.removed)) / 864e5) : 0, kind: 'surg', type: getProsthesisType(pr), rk: '' });
  }
  return out;
}
