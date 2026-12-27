/* the numbers of the manager dashboard, and the real sale day and dates of a paper file */
/* fa1 G: a paper file (id arc-…) counts in every report by the real day of the treatment, not the day it was typed in — one definition for the
   dashboard (stats) and the management reports (loadPlansForReports): «at» = the file's day (data.arc.day, the first treatment / payment; noon in Tehran, as its
   payments), «ses» = the day of a paper session, «pdone» = the last treatment day when the file was entered as already finished.
   The file's day of an old-format file without one is its first paper session or dated visit (data.arc.visits), whichever is earlier.
   «sale» (only when a new plan was confirmed on the file later, data.fx4c) = the value of the paper treatment (data.arc.vt, the part the balance
   calculatePatientBalance adds to the new plan): it stays a confirmed sale on the file's day, next to the new plan on its own confirm day */
function getPaperFileSaleAndDates(o, d, sg, pr) {
  if (!String(o.id).startsWith('arc-')) return null;
  const a = (d && d.arc) || {}, ss = ((sg && sg.sessions) || []).filter(s => s && s.arc && isDay(String(s.at || '').slice(0, 10))).map(s => String(s.at).slice(0, 10)).sort();
  const vs = (Array.isArray(a.visits) ? a.visits : []).map(v => v && v.day).filter(isDay);
  const day = isDay(a.day) ? a.day : ss.concat(vs).sort()[0]; if (!day) return null;
  const last = (Array.isArray(a.lines) ? a.lines : []).map(l => l && l.day).filter(isDay).concat(ss, vs, day).sort().pop();
  return { at: day + 'T08:30:00.000Z', own: !d.fx4c, sale: d.fx4c ? Number(a.vt) || 0 : null, ses: s => (s && s.arc && isDay(String(s.at || '').slice(0, 10)) ? s.at : (s && s.savedAt) || ''), pdone: !d.fx4c && pr && pr.arc && !a.open && pr.stage === 'done' ? last + 'T08:30:00.000Z' : '' };
}
async function getManagerDashboard(db) {
  const td = tehranDay(); await initPaymentHistory(db);
  const [pl, ok, cq, lb, ev] = await db.batch([
    db.prepare('SELECT id, status, createdAt, doneAt, total, queue, surgN, settle, data, surg, pros, lost FROM plans'),
    /* fa1 (night clock): pays.at is UTC; a received payment is on its Tehran day (tehranDay, as cashDay and the reports), so it is grouped by the UTC
       minute here and put on its Tehran day below — a payment made between 00:00 and 03:30 is not on the day before */
    db.prepare("SELECT 0 c, substr(at,1,16) d, SUM(amount) s FROM pays WHERE st='ok' AND kind NOT IN ('tr','chq') GROUP BY 1, 2"),
    db.prepare("SELECT due, amount, plan FROM pays WHERE kind='chq' AND st='wait' ORDER BY rowid"),
    db.prepare("SELECT st, due, name, plan FROM labs WHERE st IS NULL OR st NOT IN ('done','cancel') ORDER BY rowid"),
    db.prepare("SELECT plan, MIN(at) at FROM events WHERE kind='confirm' AND undone=0 AND plan LIKE 'arc-%' GROUP BY plan")]);
  const EV = {}; for (const e of ev.results) EV[e.plan] = e.at; /* the confirm day of a new plan on a paper file, as in loadPlansForReports (doneAt of such a row can still be the day it was typed in) */
  const S = [], SI = new Map(), si = v => { if (v === undefined) return -1; const k = v === null ? '\u0000null' : String(v); let i = SI.get(k); if (i === undefined) { i = S.length; S.push(v); SI.set(k, i); } return i; };
  const sold = [], plans = pl.results.map(o => {
    const d = parseJsonOr(o.data, {}), h = d.h || {}, sg = parseJsonOr(o.surg, null) || {}, pr = parseJsonOr(o.pros, null) || {}, lost = parseJsonOr(o.lost, null);
    const imp = (sg.sessions || []).reduce((a, s) => a + Object.keys(s.imp || {}).length, 0), R = getPaperFileSaleAndDates(o, d, sg, pr);
    /* fa1 G: a paper file is received, confirmed and operated on its real day (a new plan confirmed on it later keeps its own confirm day) */
    /* the paper treatment of a file with a later plan: its own confirmed sale on the file's day (no reception day: the patient is counted once, in the file's row) */
    if (R && R.sale != null) sold.push([si('confirmed'), si(''), si(R.at), R.sale, si(''), si(h.doc || ''), si(''), si(''), 0, si(''), si(''), 0, 0, si(''), si('')]);
    if (R) return [si(o.status), si(R.at), si(R.own ? R.at : EV[o.id] || o.doneAt || ''), Number(o.total) || 0, si(d.brand || ''), si(h.doc || ''), si(h.ref || ''), si(h.city || ''), Number(o.surgN) || 0, si(pr.stage || ''), si(R.ses((sg.sessions || [])[0])), imp, Number(sg.diff) || 0, si(lost ? (lost.cr || lost.r || '') : ''), si(lost ? lost.at : '')];
    return [si(o.status), si(o.createdAt || ''), si(o.doneAt || ''), Number(o.total) || 0, si(d.brand || ''), si(h.doc || ''), si(h.ref || ''), si(h.city || ''), Number(o.surgN) || 0, si(pr.stage || ''), si(((sg.sessions || [])[0] || {}).savedAt || ''), imp, Number(sg.diff) || 0, si(lost ? (lost.cr || lost.r || '') : ''), si(lost ? lost.at : '')];
  });
  let wait = 0; const late = []; for (const p of cq.results) { if (p.due < td) late.push([p.due, p.amount, p.plan]); else wait += Number(p.amount) || 0; }
  /* fa1 G: «طلب از بیماران» is the debtors list (the one patient balance, listDebtorsAndCreditors) — the same number as «مالی», the accountant's report and «طلب کل» */
  const { debt, pros, ahead } = await listDebtorsAndCreditors(db, 'manager');
  { const C = {}; setReceiptDays((await db.prepare("SELECT kind, amount, st, due, at, upd, cday FROM pays WHERE kind='chq' AND st='ok'").all()).results).forEach(p => { C[p.rday] = (C[p.rday] || 0) + (Number(p.amount) || 0); }); /* a cleared cheque on its clearing day */
    Object.keys(C).forEach(d => ok.results.push({ c: 1, d, s: C[d] })); }
  const okd = new Map(); for (const r of ok.results) { const d = r.c ? r.d : (r.d && r.d.length === 16 ? tehranDay(r.d + ':00Z') || String(r.d).slice(0, 10) : r.d), k = (r.c ? 1 : 0) + '|' + d, x = okd.get(k); if (x) x[2] += Number(r.s) || 0; else okd.set(k, [r.c ? 1 : 0, d, Number(r.s) || 0]); }
  return { ok: true, v: 2, at: nowIso(), today: td, S, plans: plans.concat(sold), debt: debt.reduce((s, x) => s + x.rest, 0), debtS: debt.reduce((s, x) => s + x.surg, 0), debtP: debt.reduce((s, x) => s + x.pros, 0), debtN: debt.length, pros: pros.reduce((s, x) => s + x.rest, 0), prosN: pros.length, prosGot: ahead.reduce((s, x) => s + x.paid, 0), okd: [...okd.values()], late, wait, labs: lb.results.map(l => [l.st, l.due, l.name, l.plan]) };
}
