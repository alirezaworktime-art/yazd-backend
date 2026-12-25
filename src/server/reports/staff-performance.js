/* what each person did in a period: plans, payments, appointments, tasks */
/* the live payments each person recorded (st other than del; a credit transfer is not a payment), on their receipt day: { person: { role, n, sum } }.
   The recorder is wrec (auth/record-author-stamp), before it the name on the row; the two shares of a joint payment are one payment. */
async function perfPays(db, a, b) {
  const P = {}, seen = new Set();
  (await db.prepare(`SELECT id, by, amount, wrec FROM pays WHERE st<>'del' AND kind<>'tr' AND at>=? AND at<?`).bind(a, b).all()).results.forEach(r => {
    const w = parseJsonOr(r.wrec, null), k = w && w.r ? (w.k === 'u' ? w.n : 'رمز مشترک ' + (ROLE_LABELS[w.r] || w.r)) : (r.by || 'نامشخص'), x = P[k] || (P[k] = { role: (w && w.r) || '', n: 0, sum: 0 });
    const j = /^(jt-[A-Za-z0-9]+-\d+)[ab]/.exec(r.id), id = j ? j[1] : r.id; if (!seen.has(id)) { seen.add(id); x.n++; } x.sum += Number(r.amount) || 0; });
  return P;
}
/* -- performance per person (from the change log; payments from the payments themselves) and per doctor (from plans) -- */
async function getStaffPerformance(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay(), a = getTehranDayStartIso(from), b = getTehranDayStartIso(addDays(1, to));
  const [au, ap] = await db.batch([
    db.prepare(`SELECT user, role, action, COUNT(*) n FROM audit WHERE at>=? AND at<? GROUP BY user, role, action ORDER BY MIN(at), MIN(rowid)`).bind(a, b),
    db.prepare(`SELECT by, st FROM appts WHERE day>=? AND day<=? AND st IN ('done','noshow','set')`).bind(from, to)]);
  const P = {};
  for (const r of au.results) { const k = r.user || ('رمز مشترک ' + (ROLE_LABELS[r.role] || r.role)), x = P[k] = P[k] || { name: k, role: r.role, n: 0, acts: {}, pay: 0 }; x.n += Number(r.n); if (r.action !== 'payAdd') x.acts[r.action] = (x.acts[r.action] || 0) + Number(r.n); }
  Object.entries(await perfPays(db, a, b)).forEach(([k, p]) => { const x = P[k] = P[k] || { name: k, role: p.role, n: 0, acts: {}, pay: 0 }; x.acts.payAdd = p.n; x.pay = p.sum; });
  for (const r of ap.results) { const k = r.by || ''; if (!k || !P[k]) continue; const x = P[k]; x.ap = x.ap || { done: 0, noshow: 0 }; if (r.st === 'done') x.ap.done++; if (r.st === 'noshow') x.ap.noshow++; }
  const D = {};
  /* owner, 2026-12-24: a paper file counts for its doctor too, on the day of the treatment (not the day it was typed in); a new plan confirmed on it later is a
     plan of its own on its confirm day — the same rule and the same value as the other management reports (loadPlansForReports) */
  const add = (p, conf, value) => { const doc = p.doc || 'نامشخص', x = D[doc] = D[doc] || { doc, plans: 0, conf: 0, value: 0 }; x.plans++; if (conf) { x.conf++; x.value += value; } }, q = { from, to };
  for (const p of await loadPlansForReports(db)) { if (p.pv == null) { if (isDayInRange(p.cd, q)) add(p, p.conf, p.t); continue; }
    if (isDayInRange(p.cd, q)) add(p, 1, p.pv); if (isDayInRange(toTehranDayOrBlank(p.ca), q)) add(p, p.conf, p.t); }
  return { ok: true, from, to, people: Object.values(P).sort((x, y) => y.n - x.n), docs: Object.values(D).sort((x, y) => y.plans - x.plans) };
}
