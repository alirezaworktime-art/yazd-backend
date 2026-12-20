/* ---- patients and sales ---- */
MR.funnel = async (db, q) => {
  const P = mrFilt(await mrPlans(db), q.f).filter(p => mrIn(p.cd, q));
  const S = [['recv', 'پذیرش', () => true], ['plan', 'طرح پزشک', p => p.st !== 'queued'], ['conf', 'تأیید بیمار', p => p.conf], ['surg', 'جراحی (جلسه‌ی اول)', p => p.sn > 0], ['sfin', 'پایان جراحی', p => !!p.sf], ['pros', 'شروع پروتز', p => !!(p.pr && p.pr.stage)], ['pdone', 'تحویل پروتز', p => !!p.pdone]];
  const rows = S.map(([k, l, fn]) => ({ k, l, n: P.filter(fn).length }));
  const D = {}; P.forEach(p => { const x = D[p.doc] || (D[p.doc] = { doc: p.doc }); S.forEach(([k, , fn]) => { x[k] = (x[k] || 0) + (fn(p) ? 1 : 0); }); });
  return { rows, byDoc: Object.values(D), steps: S.map(([k, l]) => [k, l]) };
};
MR.conv = async (db, q) => {
  const g = ['doc', 'ref', 'city', 'brand', 'age', 'cby', 'asst'].includes(q.p.g) ? q.p.g : 'doc';
  const P = mrFilt(await mrPlans(db), q.f).filter(p => mrIn(p.cd, q)), A = {};
  P.forEach(p => { const k = g === 'brand' ? (MR_BR[p.brand] || 'بدون برند / ارجاع') : (p[g] || 'نامشخص'); mrAdd(A, k, { recv: 1, plan: p.st !== 'queued' ? 1 : 0, conf: p.conf ? 1 : 0, val: (p.conf ? p.t : 0) + (p.pv || 0), imp: p.conf ? p.impPlan : 0, surg: p.sn > 0 ? 1 : 0 }); });
  return { g, rows: Object.values(A) };
};
MR.lost = async (db, q) => {
  const P = mrFilt(await mrPlans(db), q.f), A = {}, N = {};
  P.filter(p => p.lost && mrIn(mrDay(p.lost.at || p.lost.closed), q)).forEach(p => { const L = p.lost, k = L.cr || L.r || 'نامشخص', back = !['lost', 'undecided'].includes(p.q); mrAdd(A, k, { n: 1, val: p.t, back: back ? 1 : 0, closed: p.q === 'lost' ? 1 : 0, wait: p.q === 'undecided' ? 1 : 0, bval: back ? p.t : 0 }); });
  P.filter(p => p.q === 'undecided').forEach(p => { const k = (p.lost && p.lost.r) || 'نامشخص'; mrAdd(N, k, { n: 1, val: p.t }); });
  return { rows: Object.values(A), now: Object.values(N) };
};
MR.times = async (db, q) => {
  /* fa1 O: a paper file (arc-…) has no real times — its file day, sessions, surgery end and delivery are fixed noons (arcReal, reports/013; the
     paper form's finishedAt) and a new plan confirmed on it later starts from that day — so it is left out of every duration and of the per-doctor
     table here (a wait of 0 days is made up, not measured); the other reports keep counting it on its real day */
  const P = mrFilt(await mrPlans(db), q.f).filter(p => !p.arc && mrIn(p.cd, q));
  const M = [['c_cons', 'پذیرش تا طرح پزشک', p => [p.c, p.cons]], ['cons_ca', 'طرح پزشک تا تأیید بیمار', p => [p.cons, p.ca]], ['c_ca', 'پذیرش تا تأیید بیمار', p => [p.c, p.ca]], ['ca_s1', 'تأیید تا جراحی اول', p => [p.ca, p.s1]],
    ['s1_sf', 'جراحی اول تا پایان جراحی', p => [p.s1, p.sf]], ['sf_pd', 'پایان جراحی تا تحویل پروتز', p => [p.sf, p.pdone]], ['c_pd', 'پذیرش تا تحویل پروتز', p => [p.c, p.pdone]]];
  const val = (p, fn) => { const [a, b] = fn(p); return a && b ? mrDays(a, b) : null; };
  const rows = M.map(([k, l, fn]) => Object.assign({ k, l }, mrStat(P.map(p => val(p, fn)))));
  const D = {}; P.forEach(p => { (D[p.doc] || (D[p.doc] = [])).push(p); });
  const byDoc = Object.entries(D).map(([doc, L]) => { const x = { doc, n: L.length }; M.forEach(([k, , fn]) => { x[k] = mrStat(L.map(p => val(p, fn))).avg; }); return x; });
  return { rows, byDoc, metrics: M.map(([k, l]) => [k, l]) };
};
MR.monthly = async (db, q) => {
  const P = mrFilt(await mrPlans(db), q.f), A = {}, ids = new Set(P.map(p => p.id)), all = !q.f || (!q.f.doc && !q.f.brand);
  P.forEach(p => { if (mrIn(p.cd, q)) mrAdd(A, p.cd, { recv: 1 }); const cd = mrDay(p.ca); if (p.conf && mrIn(cd, q)) mrAdd(A, cd, { conf: 1, val: p.t }); if (p.pv != null && mrIn(p.cd, q)) mrAdd(A, p.cd, { conf: 1, val: p.pv });
    p.ses.forEach((s, j) => { const d = mrDay(s.at); if (mrIn(d, q)) mrAdd(A, d, { ses: 1, first: j ? 0 : 1, imp: s.imp.length }); }); if (mrIn(mrDay(p.pdone), q)) mrAdd(A, mrDay(p.pdone), { pdone: 1 }); });
  const py = await db.prepare(`SELECT plan, kind, amount, due, at FROM pays WHERE st='ok' AND ((kind NOT IN ('chq','tr') AND at>=? AND at<?) OR (kind='chq' AND due>=? AND due<=?))`).bind(tehStart(q.from), tehStart(addDays(1, q.to)), q.from, q.to).all();
  py.results.forEach(x => { if (!all && !ids.has(x.plan)) return; mrAdd(A, x.kind === 'chq' ? x.due : mrDay(x.at), { got: Number(x.amount) || 0 }); });
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })) };
};
MR.svc = async (db, q) => {
  const ALL = mrFilt(await mrPlans(db), q.f), P = ALL.filter(p => p.conf && mrIn(mrDay(p.ca), q)), A = {};
  P.forEach(p => Object.entries(p.secs).forEach(([k, n]) => mrAdd(A, k, { plans: 1, teeth: n })));
  /* the paper treatment of a file with a later plan stays a confirmed plan of its own day (it has no plan sections), as in rev / monthly */
  return { rows: Object.values(A).map(x => Object.assign(x, { l: EV_SEC[x.k] || x.k })), plans: P.length + ALL.filter(p => p.pv != null && mrIn(p.cd, q)).length };
};
