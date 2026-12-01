/* ---- manager dashboard ---- */
/* one definition = base (manager dashboard) + pf1 (core/102: compact dashboard data, v 2); the pf1 version fully replaced the base before any request */
/* fa1 G: a paper file (id arc-…) counts in every report by the real day of the treatment, not the day it was typed in — one definition for the
   dashboard (stats) and the management reports (mrPlans): «at» = the file's day (data.arc.day, the first treatment / payment; noon in Tehran, as its
   payments), «ses» = the day of a paper session, «pdone» = the last treatment day when the file was entered as already finished */
function arcReal(o, d, sg, pr) {
  if (!String(o.id).startsWith('arc-')) return null;
  const a = (d && d.arc) || {}, ss = ((sg && sg.sessions) || []).filter(s => s && s.arc && isDay(String(s.at || '').slice(0, 10))).map(s => String(s.at).slice(0, 10)).sort();
  const day = isDay(a.day) ? a.day : ss[0]; if (!day) return null;
  const last = (Array.isArray(a.lines) ? a.lines : []).map(l => l && l.day).filter(isDay).concat(ss, day).sort().pop();
  return { at: day + 'T08:30:00.000Z', own: !d.fx4c, ses: s => (s && s.arc && isDay(String(s.at || '').slice(0, 10)) ? s.at : (s && s.savedAt) || ''), pdone: !d.fx4c && pr && pr.arc && !a.open && pr.stage === 'done' ? last + 'T08:30:00.000Z' : '' };
}
async function stats(db) {
  const td = tehranDay();
  const [pl, ok, cq, lb] = await db.batch([
    db.prepare('SELECT id, status, createdAt, doneAt, total, queue, surgN, settle, data, surg, pros, lost FROM plans'),
    db.prepare("SELECT (kind='chq') c, CASE WHEN kind='chq' THEN due ELSE substr(at,1,10) END d, SUM(amount) s FROM pays WHERE st='ok' GROUP BY 1, 2"),
    db.prepare("SELECT due, amount, plan FROM pays WHERE kind='chq' AND st='wait' ORDER BY rowid"),
    db.prepare("SELECT st, due, name, plan FROM labs WHERE st IS NULL OR st NOT IN ('done','cancel') ORDER BY rowid")]);
  const S = [], SI = new Map(), si = v => { if (v === undefined) return -1; const k = v === null ? '\u0000null' : String(v); let i = SI.get(k); if (i === undefined) { i = S.length; S.push(v); SI.set(k, i); } return i; };
  const plans = pl.results.map(o => {
    const d = parse(o.data, {}), h = d.h || {}, sg = parse(o.surg, null) || {}, pr = parse(o.pros, null) || {}, lost = parse(o.lost, null);
    const imp = (sg.sessions || []).reduce((a, s) => a + Object.keys(s.imp || {}).length, 0), R = arcReal(o, d, sg, pr);
    /* fa1 G: a paper file is received, confirmed and operated on its real day (a new plan confirmed on it later keeps its own confirm day) */
    if (R) return [si(o.status), si(R.at), si(R.own ? R.at : o.doneAt || ''), Number(o.total) || 0, si(d.brand || ''), si(h.doc || ''), si(h.ref || ''), si(h.city || ''), Number(o.surgN) || 0, si(pr.stage || ''), si(R.ses((sg.sessions || [])[0])), imp, Number(sg.diff) || 0, si(lost ? (lost.cr || lost.r || '') : ''), si(lost ? lost.at : '')];
    return [si(o.status), si(o.createdAt || ''), si(o.doneAt || ''), Number(o.total) || 0, si(d.brand || ''), si(h.doc || ''), si(h.ref || ''), si(h.city || ''), Number(o.surgN) || 0, si(pr.stage || ''), si(((sg.sessions || [])[0] || {}).savedAt || ''), imp, Number(sg.diff) || 0, si(lost ? (lost.cr || lost.r || '') : ''), si(lost ? lost.at : '')];
  });
  let wait = 0; const late = []; for (const p of cq.results) { if (p.due < td) late.push([p.due, p.amount, p.plan]); else wait += Number(p.amount) || 0; }
  /* fa1 G: «طلب از بیماران» is the debtors list (the one patient balance, fx4Lists) — the same number as «مالی», the accountant's report and «طلب کل» */
  const debt = (await fx4Lists(db, 'manager')).debt;
  return { ok: true, v: 2, at: nowIso(), today: td, S, plans, debt: debt.reduce((s, x) => s + x.rest, 0), debtN: debt.length, okd: ok.results.map(r => [r.c ? 1 : 0, r.d, r.s]), late, wait, labs: lb.results.map(l => [l.st, l.due, l.name, l.plan]) };
}

