/* ---- appointments and staff ---- */
MANAGEMENT_REPORTS.appt = async (db, q) => {
  const r = (await db.prepare(`SELECT day, kind, doc, st, COUNT(*) n FROM appts WHERE day>=? AND day<=? GROUP BY day, kind, doc, st`).bind(q.from, q.to).all()).results;
  const doc = String((q.f && q.f.doc) || '').trim();
  return { rows: r.filter(x => !doc || String(x.doc || '').trim() === doc).map(x => ({ day: x.day, kind: x.kind || '', doc: String(x.doc || '').trim(), st: x.st || '', n: Number(x.n) || 0 })), kinds: APPOINTMENT_KIND_LABELS };
};
MANAGEMENT_REPORTS.heat = async (db, q) => {
  const r = (await db.prepare(`SELECT day, time, doc, COUNT(*) n FROM appts WHERE day>=? AND day<=? AND st<>'cancel' GROUP BY day, time, doc`).bind(q.from, q.to).all()).results, A = {}, doc = String((q.f && q.f.doc) || '').trim();
  r.forEach(x => { if (doc && String(x.doc || '').trim() !== doc) return; const wd = (new Date(x.day + 'T12:00:00Z').getUTCDay() + 1) % 7, hh = /^\d{2}:/.test(x.time || '') ? Number(x.time.slice(0, 2)) : -1; addToGroupTotals(A, wd, { ['h' + hh]: Number(x.n) || 0, n: Number(x.n) || 0 }); });
  return { rows: Object.values(A) };
};
MANAGEMENT_REPORTS.task = async (db, q) => {
  const r = (await db.prepare(`SELECT kind, due, done, doneAt FROM tasks WHERE due>=? AND due<=?`).bind(q.from, q.to).all()).results, td = tehranDay(), A = {};
  r.forEach(x => { const dd = x.done ? toTehranDayOrBlank(x.doneAt) : '', on = x.done && dd && dd <= x.due ? 1 : 0, late = x.done && dd && dd > x.due ? 1 : 0, lag = late ? getElapsedDaysBetween(x.due + 'T12:00:00Z', x.doneAt) : 0;
    addToGroupTotals(A, x.kind || '', { n: 1, done: x.done ? 1 : 0, on, late, lag: lag || 0, over: !x.done && x.due < td ? 1 : 0, open: !x.done && x.due >= td ? 1 : 0 }); });
  return { rows: Object.values(A).map(x => Object.assign(x, { l: TASK_KIND_LABELS[x.k] || ({ check: 'چکاپ', cont: 'ادامه‌ی جراحی' })[x.k] || x.k })) };
};
MANAGEMENT_REPORTS.perf = async (db, q) => {
  const a = getTehranDayStartIso(q.from), b = getTehranDayStartIso(addDays(1, q.to));
  const [au, ap] = await db.batch([db.prepare(`SELECT user, role, action, COUNT(*) n FROM audit WHERE at>=? AND at<? GROUP BY user, role, action ORDER BY MIN(at), MIN(rowid)`).bind(a, b), db.prepare(`SELECT by, st, COUNT(*) n FROM appts WHERE day>=? AND day<=? GROUP BY by, st`).bind(q.from, q.to)]);
  const A = {}, K = { queueAdd: 'recv', confirm: 'conf', apptSave: 'appt', taskDone: 'task', surgSave: 'surg', labNew: 'lab', toConsult: 'plan', save: 'save' };
  au.results.forEach(r => { const k = r.user || ('رمز مشترک ' + (ROLE_LABELS[r.role] || r.role)), x = A[k] || (A[k] = { k, role: ROLE_LABELS[r.role] || r.role, n: 0 }); x.n += Number(r.n); const c = K[r.action]; if (c) x[c] = (x[c] || 0) + Number(r.n); });
  Object.entries(await perfPays(db, a, b)).forEach(([k, p]) => { const x = A[k] || (A[k] = { k, role: ROLE_LABELS[p.role] || p.role, n: 0 }); x.pay = p.n; x.paysum = p.sum; });
  ap.results.forEach(r => { const k = r.by || ''; if (!k || !A[k]) return; const x = A[k]; if (r.st === 'done') x.apd = (x.apd || 0) + Number(r.n); if (r.st === 'noshow') x.apn = (x.apn || 0) + Number(r.n); });
  return { rows: Object.values(A) };
};
MANAGEMENT_REPORTS.att = async (db, q) => {
  const r = (await db.prepare('SELECT uid, name, role, day, inAt, outAt FROM att WHERE day>=? AND day<=?').bind(q.from, q.to).all()).results, A = {};
  const mins = iso => { if (!iso) return null; const [h, m] = TEHRAN_TIME_FORMAT.format(new Date(iso)).split(':').map(Number); return h * 60 + m; };
  /* one day of a person can have several in / out pairs: first arrival, last departure (unknown while the last pair is open), hours of all pairs */
  const G = {}; r.forEach(x => { const k = (x.uid || x.name) + '|' + x.day; (G[k] || (G[k] = [])).push(x); });
  Object.values(G).forEach(L => { L.sort((x, y) => String(x.inAt || '') < String(y.inAt || '') ? -1 : 1); const x = L[0], z = L[L.length - 1], k = x.uid || x.name, a = A[k] || (A[k] = { k, name: x.name || '', role: ROLE_LABELS[x.role] || x.role || '', days: 0, hd: 0, hrs: 0, noout: 0, ins: 0, inn: 0, outs: 0, outn: 0 }); a.days++;
    const i = mins(x.inAt), o = mins(z.outAt); if (i !== null) { a.ins += i; a.inn++; } if (o !== null) { a.outs += o; a.outn++; } if (L.some(y => !y.outAt)) a.noout++;
    const H = L.map(y => (y.inAt && y.outAt ? getElapsedDaysBetween(y.inAt, y.outAt) : null)).filter(d => d !== null); if (H.length) { a.hd++; a.hrs += H.reduce((s, d) => s + d * 24, 0); } });
  return { rows: Object.values(A).map(a => ({ name: a.name, role: a.role, days: a.days, hrs: Math.round(a.hrs * 10) / 10, avg: a.hd ? Math.round(a.hrs / a.hd * 10) / 10 : null, noout: a.noout, inm: a.inn ? Math.round(a.ins / a.inn) : null, outm: a.outn ? Math.round(a.outs / a.outn) : null })) };
};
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

/* manager report: work per assistant per section (units), and the failures with their re-implant dates */
MANAGEMENT_REPORTS.asst = async (db, q) => {
  const a = getTehranDayStartIso(q.from), b = getTehranDayStartIso(addDays(1, q.to));
  const rows = (await db.prepare(`SELECT id, surg, pros FROM plans WHERE surg IS NOT NULL OR pros IS NOT NULL`).all()).results, A = {}, F = { open: 0, due: 0, re: 0, wait: 0 };
  rows.forEach(o => { const sg = parseJsonOr(o.surg, null) || {}, pr = parseJsonOr(o.pros, null);
    (sg.sessions || []).forEach(ses => { const at = ses.savedAt || ses.at || ''; if (!(at >= a && at < b)) return; const S = ses.s || {};
      Object.keys(S).forEach(id => { if (SINGLE_PERFORMER_SECTIONS.includes(id)) return; const g = id === 'gbr' ? getGbrTotalsByDoctor(ses) : null; /* td2: GBR + GBR* units per doctor of the session's totals */
        let E; if (g) { const m = {}; g.by.concat(g.sby).forEach(([nm, q]) => { if (nm && q > 0) m[nm] = (m[nm] || 0) + q; }); E = Object.entries(m); }
        else { const w = groupUnitsByPerformer(ses, id); if (!w) return; E = Object.entries(w).filter(([, keys]) => keys.length).map(([name, keys]) => [name, keys.length + (id === 'gbr' ? countExtraGbrUnits({ sel: keys, icnt: (S.gbr || {}).icnt }) : 0) /* gbr1 */]); }
        E.forEach(([name, q]) => { const k = name + '|' + id, x = A[k] || (A[k] = { by: name, sec: id, n: 0, ses: 0, pl: new Set() }); x.n += q; x.ses++; x.pl.add(o.id); }); }); });
    ((pr && pr.fails) || []).forEach(f => { if (!f.cont) return; if (f.end) F.re++; else if (f.removed) { if (!f.wo) F.due++; } else F.wait++; });
    if (pr && pr.stage === 'fail') F.open++; });
  return { rows: Object.values(A).map(x => ({ by: x.by, sec: x.sec, n: x.n, ses: x.ses, pl: x.pl.size })), fails: F };
};
