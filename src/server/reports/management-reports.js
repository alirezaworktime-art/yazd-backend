/* ---------- management reports (manager only; counts and sums): the kinds, shared helpers and the entry point ---------- */
const MANAGEMENT_REPORT_KINDS = ['funnel', 'conv', 'lost', 'times', 'monthly', 'svc', 'rev', 'paym', 'ar', 'chq', 'refund', 'settle', 'pl', 'svcrev', 'disc', 'imp', 'fail', 'prost', 'prosnow', 'lab', 'rpr', 'appt', 'heat', 'task', 'perf', 'att', 'asst', 'cl15wait', 'cl15unc', 'cl15impr', 'cl15crown'];
const REPORT_KINDS_WITHOUT_RANGE = ['ar', 'prosnow', 'cl15wait', 'cl15crown'];
const TEHRAN_TIME_FORMAT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hour12: false });
const toTehranDayOrBlank = iso => (iso ? tehranDay(iso) : '');
const isDayInRange = (d, q) => !!d && d >= q.from && d <= q.to;
const getElapsedDaysBetween = (a, b) => { const x = Date.parse(a), y = Date.parse(b); return Number.isFinite(x) && Number.isFinite(y) && y >= x ? (y - x) / 864e5 : null; };
const summarizeNumbers = a => { const v = a.filter(x => x !== null && Number.isFinite(x)).sort((x, y) => x - y), n = v.length; if (!n) return { n: 0, avg: null, med: null, min: null, max: null };
  const r = x => Math.round(x * 10) / 10; return { n, avg: r(v.reduce((s, x) => s + x, 0) / n), med: r(n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2), min: r(v[0]), max: r(v[n - 1]) }; };
const countSelectedItems = v => { if (!v || !v.sel) return 0; const s = v.sel; return Array.isArray(s) ? s.filter(Boolean).length : Object.values(s).filter(Boolean).length; };
const getAgeGroup = a => { const n = Number(String(a || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))); if (!n || n < 1 || n > 120) return 'نامشخص'; if (n < 30) return 'زیر ۳۰'; if (n >= 70) return '۷۰ و بالاتر'; const b = Math.floor(n / 10) * 10; return String(b).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]) + ' تا ' + String(b + 9).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]); };
const BRAND_LABELS = { ir: 'ایرانی', ko: 'کره‌ای', it: 'ایتالیایی', sw: 'سوئیسی', rt: 'Root' };
/* one pass over the plans: the fields the reports need (patient names, phones and national ids are not carried) */
async function loadPlansForReports(db) {
  const [pl, ev] = await db.batch([
    db.prepare('SELECT id, status, createdAt, doneAt, consultAt, total, queue, surgN, settle, data, surg, pros, lost FROM plans'),
    db.prepare(`SELECT plan, kind, MIN(at) at, user FROM events WHERE kind IN ('confirm','toConsult') AND undone=0 GROUP BY plan, kind`)]);
  const EV = {}; for (const e of ev.results) { const x = EV[e.plan] || (EV[e.plan] = {}); x[e.kind] = e.at; if (e.kind === 'confirm') x.cby = e.user || ''; }
  return pl.results.map((o, i) => {
    const d = parseJsonOr(o.data, {}) || {}, h = d.h || {}, sg = parseJsonOr(o.surg, null) || {}, pr = parseJsonOr(o.pros, null), lost = parseJsonOr(o.lost, null), e = EV[o.id] || {};
    /* fa1 G: a paper file is a confirmed plan like any other, on its real day (getPaperFileSaleAndDates) */
    /* «arc» = any paper file (its «c» is the file's day, not a reception); «pv» = the paper treatment of a file with a later confirmed plan: a sale of its own on «cd» (getPaperFileSaleAndDates.sale) */
    const R = getPaperFileSaleAndDates(o, d, sg, pr), paper = !!(R && R.own), cAt = R ? R.at : (o.createdAt || '');
    const conf = o.status === 'confirmed' || o.status === 'modified';
    const ses = (sg.sessions || []).map(s => ({ at: R ? R.ses(s) : (s.savedAt || ''), by: s.by || '', imp: Object.values(s.imp || {}).filter(m => m && m.b).map(m => ({ b: m.b, sys: m.sys || '', d: m.d || '', l: m.l || '' })) }));
    const plog = pr && Array.isArray(pr.log) ? pr.log : [], pdone = (R && R.pdone) || (plog.filter(x => x && x.k === 'done')[0] || {}).at || (pr && pr.stage === 'done' ? pr.at : '');
    const secs = {}; Object.entries(d.s || {}).forEach(([k, v]) => { const n = countSelectedItems(v); if (n || (v && v.on)) secs[k] = n; });
    return { i, id: o.id, st: o.status || '', c: cAt, cd: toTehranDayOrBlank(cAt), conf, paper, arc: !!R, pv: R ? R.sale : null, ca: conf ? (paper ? R.at : (e.confirm || o.doneAt || '')) : '', cons: o.consultAt || e.toConsult || '', cby: e.cby || '',
      doc: String(h.doc || '').trim(), asst: String(h.asst || '').trim(), city: String(h.city || '').trim(), ref: String(h.ref || '').trim(), age: getAgeGroup(h.age), brand: d.brand || '',
      t: Number(o.total) || 0, diff: Number(sg.diff) || 0, sd: Number(sg.settledDiff) || 0 /* the part of it settled before */, sn: Number(o.surgN) || 0, s1: (ses[0] || {}).at || '', sf: sg.finishedAt || '', ses, settle: o.settle || '', q: o.queue || '',
      pr, pdone, lost, secs, impPlan: uncoveryUnits(d.s) + (R ? listPaperImplantTeeth(sg).length : 0) };
  });
}
function filterReportPlans(P, f) { const doc = String((f && f.doc) || '').trim(), br = String((f && f.brand) || ''); return P.filter(p => (!doc || p.doc === doc) && (!br || p.brand === br)); }
const addToGroupTotals = (A, k, o) => { const x = A[k] || (A[k] = { k }); Object.keys(o).forEach(f => { x[f] = (x[f] || 0) + (Number(o[f]) || 0); }); return x; };
const MANAGEMENT_REPORTS = {};

/* the entry point of every management report: checks the kind and the period (at most five years) and runs the report from MANAGEMENT_REPORTS */
async function getManagementReport(db, req) {
  const kind = MANAGEMENT_REPORT_KINDS.includes(req.kind) ? req.kind : ''; if (!kind) return { ok: false, error: 'نوع گزارش نامعتبر است.' };
  const td = tehranDay(), to = isDay(req.to) ? req.to : td, from = REPORT_KINDS_WITHOUT_RANGE.includes(kind) ? to : (isDay(req.from) ? req.from : addDays(-29, td));
  if (from > to) return { ok: false, error: 'تاریخ «از» بعد از «تا» است.' };
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > 1830) return { ok: false, error: 'بازه‌ی گزارش حداکثر پنج سال است.' };
  const f = req.f && typeof req.f === 'object' ? { doc: trimToLength(req.f.doc, 80), brand: ['ir', 'ko', 'it', 'sw', 'rt'].includes(req.f.brand) ? req.f.brand : '' } : {};
  const p = req.p && typeof req.p === 'object' ? { g: trimToLength(req.p.g, 10) } : {};
  const r = await MANAGEMENT_REPORTS[kind](db, { from, to, f, p }); if (r && r.ok === false) return r;
  const docs = [...new Set((await db.prepare(`SELECT DISTINCT json_extract(data,'$.h.doc') d FROM plans WHERE status<>'queued' AND json_valid(data) AND typeof(id)<>''`).all()).results.map(x => String(x.d || '').trim()).filter(Boolean))].sort();
  return Object.assign({ ok: true, kind, from, to, today: td, docs }, r);
}
