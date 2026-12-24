/* management reports: admissions, conversion, lost patients, durations, monthly sales, services */
MANAGEMENT_REPORTS.funnel = async (db, q) => {
  const P = filterReportPlans(await loadPlansForReports(db), q.f).filter(p => isDayInRange(p.cd, q));
  const S = [['recv', 'پذیرش', () => true], ['plan', 'طرح پزشک', p => p.st !== 'queued'], ['conf', 'تأیید بیمار', p => p.conf], ['surg', 'جراحی (جلسه‌ی اول)', p => p.sn > 0], ['sfin', 'پایان جراحی', p => !!p.sf], ['pros', 'شروع پروتز', p => !!(p.pr && p.pr.stage)], ['pdone', 'تحویل پروتز', p => !!p.pdone]];
  const rows = S.map(([k, l, fn]) => ({ k, l, n: P.filter(fn).length }));
  const D = {}; P.forEach(p => { const x = D[p.doc] || (D[p.doc] = { doc: p.doc }); S.forEach(([k, , fn]) => { x[k] = (x[k] || 0) + (fn(p) ? 1 : 0); }); });
  return { rows, byDoc: Object.values(D), steps: S.map(([k, l]) => [k, l]) };
};
MANAGEMENT_REPORTS.conv = async (db, q) => {
  const g = ['doc', 'ref', 'city', 'brand', 'age', 'cby', 'asst'].includes(q.p.g) ? q.p.g : 'doc';
  const P = filterReportPlans(await loadPlansForReports(db), q.f).filter(p => isDayInRange(p.cd, q)), A = {};
  P.forEach(p => { const k = g === 'brand' ? (BRAND_LABELS[p.brand] || 'بدون برند / ارجاع') : (p[g] || 'نامشخص'); addToGroupTotals(A, k, { recv: 1, plan: p.st !== 'queued' ? 1 : 0, conf: p.conf ? 1 : 0, val: (p.conf ? p.t : 0) + (p.pv || 0), imp: p.conf ? p.impPlan : 0, surg: p.sn > 0 ? 1 : 0 }); });
  return { g, rows: Object.values(A) };
};
MANAGEMENT_REPORTS.lost = async (db, q) => {
  const P = filterReportPlans(await loadPlansForReports(db), q.f), A = {}, N = {};
  P.filter(p => p.lost && isDayInRange(toTehranDayOrBlank(p.lost.at || p.lost.closed), q)).forEach(p => { const L = p.lost, k = L.cr || L.r || 'نامشخص', back = !['lost', 'undecided'].includes(p.q); addToGroupTotals(A, k, { n: 1, val: p.t, back: back ? 1 : 0, closed: p.q === 'lost' ? 1 : 0, wait: p.q === 'undecided' ? 1 : 0, bval: back ? p.t : 0 }); });
  P.filter(p => p.q === 'undecided').forEach(p => { const k = (p.lost && p.lost.r) || 'نامشخص'; addToGroupTotals(N, k, { n: 1, val: p.t }); });
  return { rows: Object.values(A), now: Object.values(N) };
};
MANAGEMENT_REPORTS.times = async (db, q) => {
  /* fa1 O: a paper file (arc-…) has no real times — its file day, sessions, surgery end and delivery are fixed noons (getPaperFileSaleAndDates; the
     paper form's finishedAt) and a new plan confirmed on it later starts from that day — so it is left out of every duration and of the per-doctor
     table here (a wait of 0 days is made up, not measured); the other reports keep counting it on its real day */
  const P = filterReportPlans(await loadPlansForReports(db), q.f).filter(p => !p.arc && isDayInRange(p.cd, q));
  const M = [['c_cons', 'پذیرش تا طرح پزشک', p => [p.c, p.cons]], ['cons_ca', 'طرح پزشک تا تأیید بیمار', p => [p.cons, p.ca]], ['c_ca', 'پذیرش تا تأیید بیمار', p => [p.c, p.ca]], ['ca_s1', 'تأیید تا جراحی اول', p => [p.ca, p.s1]],
    ['s1_sf', 'جراحی اول تا پایان جراحی', p => [p.s1, p.sf]], ['sf_pd', 'پایان جراحی تا تحویل پروتز', p => [p.sf, p.pdone]], ['c_pd', 'پذیرش تا تحویل پروتز', p => [p.c, p.pdone]]];
  const val = (p, fn) => { const [a, b] = fn(p); return a && b ? getElapsedDaysBetween(a, b) : null; };
  const rows = M.map(([k, l, fn]) => Object.assign({ k, l }, summarizeNumbers(P.map(p => val(p, fn)))));
  const D = {}; P.forEach(p => { (D[p.doc] || (D[p.doc] = [])).push(p); });
  const byDoc = Object.entries(D).map(([doc, L]) => { const x = { doc, n: L.length }; M.forEach(([k, , fn]) => { x[k] = summarizeNumbers(L.map(p => val(p, fn))).avg; }); return x; });
  return { rows, byDoc, metrics: M.map(([k, l]) => [k, l]) };
};
MANAGEMENT_REPORTS.monthly = async (db, q) => {
  const P = filterReportPlans(await loadPlansForReports(db), q.f), A = {}, ids = new Set(P.map(p => p.id)), all = !q.f || (!q.f.doc && !q.f.brand);
  P.forEach(p => { if (isDayInRange(p.cd, q)) addToGroupTotals(A, p.cd, { recv: 1 }); const cd = toTehranDayOrBlank(p.ca); if (p.conf && isDayInRange(cd, q)) addToGroupTotals(A, cd, { conf: 1, val: p.t }); if (p.pv != null && isDayInRange(p.cd, q)) addToGroupTotals(A, p.cd, { conf: 1, val: p.pv });
    p.ses.forEach((s, j) => { const d = toTehranDayOrBlank(s.at); if (isDayInRange(d, q)) addToGroupTotals(A, d, { ses: 1, first: j ? 0 : 1, imp: s.imp.length }); }); if (isDayInRange(toTehranDayOrBlank(p.pdone), q)) addToGroupTotals(A, toTehranDayOrBlank(p.pdone), { pdone: 1 }); });
  const py = await db.prepare(`SELECT plan, kind, amount, due, at FROM pays WHERE st='ok' AND ((kind NOT IN ('chq','tr') AND at>=? AND at<?) OR (kind='chq' AND due>=? AND due<=?))`).bind(getTehranDayStartIso(q.from), getTehranDayStartIso(addDays(1, q.to)), q.from, q.to).all();
  py.results.forEach(x => { if (!all && !ids.has(x.plan)) return; addToGroupTotals(A, x.kind === 'chq' ? x.due : toTehranDayOrBlank(x.at), { got: Number(x.amount) || 0 }); });
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })) };
};
MANAGEMENT_REPORTS.svc = async (db, q) => {
  const ALL = filterReportPlans(await loadPlansForReports(db), q.f), P = ALL.filter(p => p.conf && isDayInRange(toTehranDayOrBlank(p.ca), q)), A = {};
  P.forEach(p => Object.entries(p.secs).forEach(([k, n]) => addToGroupTotals(A, k, { plans: 1, teeth: n })));
  /* the paper treatment of a file with a later plan stays a confirmed plan of its own day (it has no plan sections), as in rev / monthly */
  return { rows: Object.values(A).map(x => Object.assign(x, { l: PLAN_SECTION_LABELS[x.k] || x.k })), plans: P.length + ALL.filter(p => p.pv != null && isDayInRange(p.cd, q)).length };
};
