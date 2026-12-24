/* management reports: implants, failures, prosthesis times and cases, lab, repairs */
MANAGEMENT_REPORTS.imp = async (db, q) => {
  const P = filterReportPlans(await loadPlansForReports(db), q.f), rows = [];
  P.forEach(p => p.ses.forEach(s => { const d = toTehranDayOrBlank(s.at); if (isDayInRange(d, q)) rows.push({ day: d, pid: p.i, doc: s.by || p.doc || '', imp: s.imp.map(m => [m.b, m.sys, m.d, m.l]) }); }));
  return { rows };
};
MANAGEMENT_REPORTS.fail = async (db, q) => {
  const r = await getInventoryReport(db, { kind: 'fail', from: q.from, to: q.to, f: q.f && q.f.doc ? { doc: q.f.doc } : {}, p: {} }, 'manager'); if (!r || r.ok === false) return r;
  return { rows: (r.rows || []).map(x => ({ day: x.day, b: x.b, sys: x.sys, d: x.d, l: x.l, doc: x.doc, supName: x.supName || '', failed: x.failed ? 1 : 0, ttf: x.ttf == null ? null : x.ttf })), placed: r.placed, failed: r.failed, rate: r.rate };
};
MANAGEMENT_REPORTS.prost = async (db, q) => {
  const P = filterReportPlans(await loadPlansForReports(db), q.f).filter(p => p.pr && Array.isArray(p.pr.log)), S = {}, T = {}, R = {};
  P.forEach(p => { const L = p.pr.log.filter(x => x && x.k && x.at), ty = PROSTHESIS_TYPES.includes(p.pr.type) ? p.pr.type : 'fix', runs = [];
    L.forEach(x => { if (!runs.length || runs[runs.length - 1].k !== x.k) runs.push({ k: x.k, at: x.at }); });
    let act = false; runs.forEach((r, i) => { if (!isDayInRange(toTehranDayOrBlank(r.at), q)) return; act = true; const nx = runs[i + 1]; if (!nx || ['done', 'fail', 'pause'].includes(r.k)) return; const d = getElapsedDaysBetween(r.at, nx.at); if (d !== null) (S[r.k] || (S[r.k] = [])).push(d); });
    if (act) Object.entries(p.pr.redo || {}).forEach(([k, n]) => addToGroupTotals(R, k, { n: Number(n) || 0, pl: 1 }));
    if (p.pdone && isDayInRange(toTehranDayOrBlank(p.pdone), q)) (T[ty] || (T[ty] = [])).push(runs[0] ? getElapsedDaysBetween(runs[0].at, p.pdone) : null); });
  return { stages: Object.entries(S).map(([k, a]) => Object.assign({ k, l: PROSTHESIS_STAGE_LABELS[k] || k }, summarizeNumbers(a))), types: Object.entries(T).map(([k, a]) => Object.assign({ k, l: PROSTHESIS_TYPE_LABELS[k] || k }, summarizeNumbers(a))), redo: Object.values(R).map(x => Object.assign(x, { l: PROSTHESIS_STAGE_LABELS[x.k] || x.k })) };
};
MANAGEMENT_REPORTS.prosnow = async (db, q) => {
  const ALL = filterReportPlans(await loadPlansForReports(db), q.f), P = ALL.filter(p => p.pr && p.pr.stage && p.pr.stage !== 'done'), A = {}, now = new Date().toISOString();
  P.forEach(p => { const d = getElapsedDaysBetween(p.pr.at || '', now), ty = PROSTHESIS_TYPES.includes(p.pr.type) ? p.pr.type : 'fix'; addToGroupTotals(A, p.pr.stage, { n: 1, days: d || 0, d30: d > 30 ? 1 : 0, d60: d > 60 ? 1 : 0, d90: d > 90 ? 1 : 0, ['t_' + ty]: 1 }); });
  const open = ALL.filter(p => p.pr && p.pr.stage === 'done' && p.pr.repair).length;
  return { rows: Object.values(A).map(x => Object.assign(x, { l: PROSTHESIS_STAGE_LABELS[x.k] || x.k, avg: x.n ? Math.round(x.days / x.n * 10) / 10 : null })), types: PROSTHESIS_TYPE_LABELS, repairOpen: open };
};
const REPORT_LAB_PURPOSE_LABELS = { tryin: 'رزین پیچ‌شونده', rabt: 'رزین اباتمنت', deliv: 'کار نهایی', abut: 'اباتمنت', frame: 'فریم', bite: 'موم و بایت', jig: 'جیگ', tmp: 'موقت' };
MANAGEMENT_REPORTS.lab = async (db, q) => {
  const L = (await db.prepare(`SELECT plan, st, data, due, created, upd, log FROM labs WHERE created>=? AND created<?`).bind(getTehranDayStartIso(q.from), getTehranDayStartIso(addDays(1, q.to))).all()).results, td = tehranDay(), A = {}, ta = [], K = {};
  L.forEach(l => { const lg = parseJsonOr(l.log, []) || [], d = parseJsonOr(l.data, {}) || {}, rd = (lg.find(x => x && (x.st === 'ready' || x.k === 'ready')) || {}).at || (l.st === 'done' ? l.upd : ''), redo = lg.filter(x => x && (x.st === 'redo' || x.k === 'redo')).length || (Number(d.redo) || 0);
    const t = rd ? getElapsedDaysBetween(l.created, rd) : null; if (t !== null) ta.push(t); const ontime = rd && l.due ? (toTehranDayOrBlank(rd) <= l.due ? 1 : 0) : 0, late = !['ready', 'done', 'cancel'].includes(l.st) && l.due && l.due < td ? 1 : 0;
    addToGroupTotals(A, toTehranDayOrBlank(l.created), { n: 1, done: l.st === 'done' ? 1 : 0, cancel: l.st === 'cancel' ? 1 : 0, open: ['done', 'cancel'].includes(l.st) ? 0 : 1, ready: rd ? 1 : 0, ontime, redo: redo ? 1 : 0, redon: redo, late, tsum: t || 0, tn: t !== null ? 1 : 0 });
    addToGroupTotals(K, d.wt || d.type || d.kind || REPORT_LAB_PURPOSE_LABELS[d.for] || 'نامشخص' /* the work type the lab chose, before that the purpose of the order; never the material */, { n: 1, redo: redo ? 1 : 0, tsum: t || 0, tn: t !== null ? 1 : 0 }); });
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })), turn: summarizeNumbers(ta), kinds: Object.values(K) };
};
MANAGEMENT_REPORTS.rpr = async (db, q) => {
  const P = filterReportPlans(await loadPlansForReports(db), q.f).filter(p => p.pr), A = {}, now = new Date().toISOString();
  P.forEach(p => { const L = [].concat(p.pr.repairs || [], p.pr.repair ? [p.pr.repair] : []); L.forEach(r => { if (!isDayInRange(toTehranDayOrBlank(r.at), q)) return; const k = REPAIR_REASON_LABELS[r.kind] || r.kind || 'نامشخص', fixed = r.res === 'fixed', lab = !!r.lab, open = !r.end;
    addToGroupTotals(A, k, { n: 1, fixed: fixed ? 1 : 0, lab: lab ? 1 : 0, open: open ? 1 : 0, rd: r.end ? (getElapsedDaysBetween(r.at, r.end) || 0) : 0, rn: r.end ? 1 : 0, sd: p.pdone ? (getElapsedDaysBetween(p.pdone, r.at) || 0) : 0, sn: p.pdone ? 1 : 0 }); void now; }); });
  const del = P.filter(p => p.pdone && isDayInRange(toTehranDayOrBlank(p.pdone), q)).length;
  return { rows: Object.values(A), delivered: del };
};
