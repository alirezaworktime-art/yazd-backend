/* the booking reports of the manager: who waits for surgery, uncovering, impression and the crown */
/* ---------- owner, 2026-12-12: four manager reports for booking (group «نوبت‌دهی» on the page) ----------
   These lists name the patient and the file number (the manager books them); phones and national ids are not carried.
   cl15wait  (#2, today): accepted plans with implant units not placed yet — waiting for a surgery appointment, and apart those already booked.
   cl15unc   (#3, a Jalali month = from..to): uncovery due dates the surgeon set (open «uncover» tasks), split into days 1–15 and 16–end, with units.
   cl15impr  (#4, range): uncovered in the range and no impression yet; days since, impression appointment yes / no.
   cl15crown (#5, today; p.g = days, default 20): first impression more than N days ago and the final crown not delivered. ---------- */
async function loadPlansForBookingReports(db) { const { results } = await db.prepare('SELECT id, name, status, doneAt, createdAt, data, surg, pros, lost FROM plans').all();
  return (results || []).map(o => { const d = parseJsonOr(o.data, {}) || {}, h = d.h || {}, sg = parseJsonOr(o.surg, null) || {}, pr = parseJsonOr(o.pros, null) || {};
    return { id: o.id, name: String(o.name || h.name || '').slice(0, 120), file: String(h.file || h.pfile || ''), conf: o.status === 'confirmed' || o.status === 'modified',
      ca: o.doneAt || o.createdAt || '', lost: !!parseJsonOr(o.lost, null), s: d.s || {}, h, sg, pr, doc: String(h.doc || '').trim() }; }); }
async function loadNextAppointmentDays(db, kinds, td) { const { results } = await db.prepare(`SELECT plan, MIN(day) day FROM appts WHERE st='set' AND day>=? AND kind IN (${kinds.map(() => '?').join(',')}) GROUP BY plan`).bind(td, ...kinds).all();
  const M = {}; (results || []).forEach(r => { if (r.plan) M[r.plan] = r.day; }); return M; }
const countWholeDaysBetween = (a, b) => { const x = Date.parse(a), y = Date.parse(b); return Number.isFinite(x) && Number.isFinite(y) ? Math.max(0, Math.floor((y - x) / 864e5)) : null; };
MANAGEMENT_REPORTS.cl15wait = async (db, q) => { const td = tehranDay(), AP = await loadNextAppointmentDays(db, ['surg'], td), wait = [], booked = [];
  (await loadPlansForBookingReports(db)).forEach(p => { if (!p.conf || p.lost || p.sg.finishedAt || (q.f.doc && p.doc !== q.f.doc)) return;
    const plan = uncoveryUnits(p.s); if (!plan) return;
    /* the last record of a tooth decides: failed without a replacement = not placed; a re-implant of a tooth that is neither in the plan nor recorded before is not a planned unit */
    const on = {}, pt = listChosenTeeth((p.s.imp || {}).sel); (p.sg.sessions || []).forEach(s => Object.entries(s.imp || {}).forEach(([k, m]) => { if (!m) return;
      if (m.rs === 'fail' && !Number(m.rep)) on[k] = 0; else if (m.b && (m.rs !== 'redo' || k in on || pt.includes(k))) on[k] = 1; }));
    const placed = Object.values(on).filter(Boolean).length, left = plan - placed; if (left <= 0) return;
    const ca = toTehranDayOrBlank(p.ca), row = { id: p.id, name: p.name, file: p.file, doc: p.doc, plan, placed, left, conf: ca, days: ca ? countWholeDaysBetween(ca, td) : null };
    if (AP[p.id]) booked.push(Object.assign(row, { ap: AP[p.id] })); else wait.push(row); });
  wait.sort((a, b) => (b.days || 0) - (a.days || 0)); booked.sort((a, b) => a.ap < b.ap ? -1 : 1);
  return { rows: wait, booked, units: wait.reduce((a, x) => a + x.left, 0), bunits: booked.reduce((a, x) => a + x.left, 0) }; };
MANAGEMENT_REPORTS.cl15unc = async (db, q) => { const td = tehranDay(), AP = await loadNextAppointmentDays(db, ['uncover'], td), P = {}; (await loadPlansForBookingReports(db)).forEach(p => P[p.id] = p);
  const { results } = await db.prepare("SELECT plan, due, info FROM tasks WHERE kind='uncover' AND COALESCE(done,0)=0 AND due>=? AND due<=?").bind(q.from, q.to).all();
  const mid = addDays(15, q.from), A = [], B = [], seen = {};
  (results || []).forEach(t => { const p = P[t.plan]; if (!p || p.lost || (q.f.doc && p.doc !== q.f.doc)) return;
    const teeth = String(t.info || '').split(/[,،\s]+/).filter(Boolean), unc = p.pr.unc || {}, open = teeth.filter(k => !unc[k]);
    if (teeth.length && !open.length) return; const n = open.length || uncoveryUnits(p.s) || 1;
    const key = t.plan + '|' + t.due; if (seen[key]) return; seen[key] = 1;
    (t.due < mid ? A : B).push({ id: t.plan, name: p.name, file: p.file, doc: p.doc, due: t.due, teeth: open.join('، '), n, ap: AP[t.plan] || '' }); });
  const s = L => L.sort((a, b) => a.due < b.due ? -1 : 1);
  return { rows: s(A), rows2: s(B), mid, u1: A.reduce((a, x) => a + x.n, 0), u2: B.reduce((a, x) => a + x.n, 0) }; };
const getFirstImpressionTime = pr => { const L = (Array.isArray(pr.sess) ? pr.sess : []).filter(s => s && (s.work === 'impr' || s.ty === 'impr') && s.at).map(s => s.at); if (pr.imp && pr.imp.at) L.push(pr.imp.at); return L.sort()[0] || ''; };
const isProsthesisDelivered = pr => pr.stage === 'done' || (Array.isArray(pr.log) && pr.log.some(x => x && x.k === 'done')) || (Array.isArray(pr.sess) && pr.sess.some(s => s && (s.work === 'deliv' || s.ty === 'deliv')));
MANAGEMENT_REPORTS.cl15impr = async (db, q) => { const td = tehranDay(), AP = await loadNextAppointmentDays(db, ['impr'], td), rows = [];
  (await loadPlansForBookingReports(db)).forEach(p => { if (p.lost || (q.f.doc && p.doc !== q.f.doc)) return; const U = Object.entries(p.pr.unc || {}).filter(([k, v]) => v && v.at); if (!U.length) return;
    if (getFirstImpressionTime(p.pr) || isProsthesisDelivered(p.pr) || p.pr.stage === 'fail' || p.pr.stage === 'pause') return;
    const at = U.map(([, v]) => v.at).sort().slice(-1)[0], day = toTehranDayOrBlank(at); if (!isDayInRange(day, q)) return;
    rows.push({ id: p.id, name: p.name, file: p.file, doc: p.doc, unc: day, teeth: U.map(([k]) => k).join('، '), n: U.length, days: countWholeDaysBetween(day, td), ap: AP[p.id] || '' }); });
  rows.sort((a, b) => (b.days || 0) - (a.days || 0)); return { rows, units: rows.reduce((a, x) => a + x.n, 0) }; };
MANAGEMENT_REPORTS.cl15crown = async (db, q) => { const td = tehranDay(), N = Math.max(1, Math.min(365, parseInt(q.p && q.p.g, 10) || 20)), rows = [];
  const { results: LB } = await db.prepare('SELECT plan, st, created FROM labs ORDER BY created').all(); const LAB = {}; (LB || []).forEach(l => { if (l.plan) LAB[l.plan] = l; });
  (await loadPlansForBookingReports(db)).forEach(p => { if (p.lost || (q.f.doc && p.doc !== q.f.doc)) return; const f = getFirstImpressionTime(p.pr); if (!f || isProsthesisDelivered(p.pr) || p.pr.stage === 'fail') return;
    const day = toTehranDayOrBlank(f), days = countWholeDaysBetween(day, td); if (days === null || days <= N) return; const l = LAB[p.id];
    rows.push({ id: p.id, name: p.name, file: p.file, impr: day, days, stage: p.pr.stage || '', pdoc: (p.pr.pdoc && p.pr.pdoc.name) || p.h.pdoc || '', lab: l ? (toTehranDayOrBlank(l.created) || '') : '', labst: l ? String(l.st || '') : '' }); });
  rows.sort((a, b) => b.days - a.days); return { rows, n: N }; };
