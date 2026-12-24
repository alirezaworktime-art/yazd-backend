/* lab office: the ledger of an account, all account balances and the lab reports */
async function getLabAccountLedger(db, req) {
  const acct = String(req.acct || ''), from = isDay(req.from) ? req.from : '', to = isDay(req.to) ? req.to : '';
  const a = await db.prepare('SELECT * FROM lab_acct WHERE id=?').bind(acct).first(); if (!a) return { ok: false, error: 'طرف حساب را انتخاب کنید.' };
  const inv = (await db.prepare(`SELECT i.*, l.no AS lno, l.name AS lname, json_extract(l.data,'$.wt') AS wt FROM lab_inv i LEFT JOIN labs l ON l.id=i.lab WHERE i.acct=? AND i.st<>'void' ORDER BY i.day, i.no`).bind(acct).all()).results;
  const pay = (await db.prepare('SELECT * FROM lab_pay WHERE acct=? AND del=0 ORDER BY day, created').bind(acct).all()).results;
  const R = inv.map(i => ({ day: i.day, kind: 'inv', id: i.id, no: i.no, t: 'فاکتور ' + i.no + ' — سفارش ' + (i.lno || '') + ' · ' + (i.lname || '') + (i.wt ? ' · ' + i.wt : ''), deb: i.total, cred: 0, lines: parseJsonOr(i.lines, []), note: i.note, st: i.st }))
    .concat(pay.map(p => ({ day: p.day, kind: 'pay', id: p.id, t: 'دریافتی' + (p.method ? ' (' + p.method + ')' : '') + (p.note ? ' — ' + p.note : ''), deb: 0, cred: p.amount }))).sort((x, y) => x.day < y.day ? -1 : x.day > y.day ? 1 : (x.kind === 'inv' ? -1 : 1));
  let bal = 0, open = 0; const rows = [];
  for (const r of R) { if (from && r.day < from) { open += r.deb - r.cred; bal = open; continue; } if (to && r.day > to) continue; bal += r.deb - r.cred; rows.push(Object.assign(r, { bal })); }
  const tot = rows.reduce((s, r) => ({ deb: s.deb + r.deb, cred: s.cred + r.cred }), { deb: 0, cred: 0 });
  return { ok: true, acct: a, open, rows, deb: tot.deb, cred: tot.cred, bal: open + tot.deb - tot.cred };
}
async function listLabAccountBalances(db) {
  const r = (await db.prepare(`SELECT a.id, a.name, a.clinic, a.kind, a.active, (SELECT COALESCE(SUM(total),0) FROM lab_inv i WHERE i.acct=a.id AND i.st<>'void') AS deb, (SELECT COUNT(*) FROM lab_inv i WHERE i.acct=a.id AND i.st<>'void') AS n, (SELECT COALESCE(SUM(amount),0) FROM lab_pay p WHERE p.acct=a.id AND p.del=0) AS cred FROM lab_acct a ORDER BY a.name`).all()).results;
  return r.map(x => Object.assign(x, { bal: x.deb - x.cred }));
}
async function buildLabReport(db, req) {
  await fillMissingLabOrderAccounts(db);
  const from = isDay(req.from) ? req.from : addDaysTo(tehranDay(), -30), to = isDay(req.to) ? req.to : tehranDay(), F = getTehranDayStartIso(from), T = getTehranDayStartIso(addDaysTo(to, 1));
  const labs = (await db.prepare('SELECT * FROM labs WHERE created>=? AND created<?').bind(F, T).all()).results.map(l => Object.assign(l, { d: parseJsonOr(l.data, {}) || {} }));
  const S = await getLabSettings(db), A = await listLabAccounts(db), an = Object.fromEntries(A.map(a => [a.id, a.name]));
  const inc = (m, k, f) => { m[k] = m[k] || { k, n: 0, units: 0, late: 0, redo: 0, amt: 0 }; f(m[k]); };
  const byWt = {}, byAc = {}, bySt = {};
  const inv = (await db.prepare(`SELECT lab, total, acct FROM lab_inv WHERE st<>'void' AND day>=? AND day<=?`).bind(from, to).all()).results, invBy = inv.reduce((m, i) => { if (i.lab) m[i.lab] = (m[i.lab] || 0) + (i.total || 0); return m; }, {});
  for (const l of labs) {
    const d = l.d, ac = await findLabOrderAccount(db, l, d, S, A), late = l.due && ((['ready', 'done'].includes(l.st) ? toTehranDate(l.upd) : tehranDay()) > l.due) ? 1 : 0, redo = Number(d.redo) || 0, units = (d.teeth || []).length, amt = invBy[l.id] || 0;
    inc(byWt, d.wt || (d.for === 'tryin' ? 'رزین پیچ‌شونده' : '—'), m => { m.n++; m.units += units; m.late += late; m.redo += redo ? 1 : 0; m.amt += amt; });
    inc(byAc, an[ac] || (d.clinic ? 'کلینیک ' + d.clinic : '— بدون طرف حساب'), m => { m.n++; m.units += units; m.late += late; m.redo += redo ? 1 : 0; m.amt += amt; });
    bySt[l.st] = (bySt[l.st] || 0) + 1;
  }
  const steps = (await db.prepare(`SELECT dname, done_name, acc_at, done_at, st FROM lab_step WHERE st='done' AND done_at>=? AND done_at<?`).bind(F, T).all()).results;
  const byDept = {}, byStaff = {};
  for (const s of steps) { const mins = s.acc_at && s.done_at ? (Date.parse(s.done_at) - Date.parse(s.acc_at)) / 60000 : null;
    for (const [m, k] of [[byDept, s.dname || '—'], [byStaff, s.done_name || '—']]) { m[k] = m[k] || { k, n: 0, mins: 0, mn: 0 }; m[k].n++; if (mins !== null && mins >= 0) { m[k].mins += mins; m[k].mn++; } } }
  const rets = (await db.prepare(`SELECT kind, dname, designer, reason, wt FROM lab_ret WHERE at>=? AND at<? AND kind<>'client_return'`).bind(F, T).all()).results, byRet = {};
  for (const r of rets) { const k = 'برگشت داخلی: ' + (r.dname || '—') + (r.designer ? ' · طراح: ' + r.designer : ''); byRet[k] = (byRet[k] || 0) + 1; }
  const FOR_FA = { tryin: 'رزین پیچ‌شونده', rabt: 'رزین اباتمنت', deliv: 'کار نهایی', abut: 'اباتمنت' };
  for (const l of (await db.prepare('SELECT data, log FROM labs WHERE upd>=?').bind(F).all()).results) { const d = parseJsonOr(l.data, {}) || {}; for (const e of (parseJsonOr(l.log, []) || [])) if (e && e.st === 'redo' && e.at >= F && e.at < T) { const k = 'اصلاح از کلینیک: ' + (FOR_FA[d.redoFor || d.for] || d.wt || '—'); byRet[k] = (byRet[k] || 0) + 1; rets.push(1); } }
  const pays = (await db.prepare('SELECT COALESCE(SUM(amount),0) s, COUNT(*) n FROM lab_pay WHERE del=0 AND day>=? AND day<=?').bind(from, to).first());
  const nowD = tehranDay(), open = (await db.prepare(`SELECT COUNT(*) n FROM labs WHERE st IN ('new','recv','making','redo')`).first()).n, lateOpen = (await db.prepare(`SELECT COUNT(*) n FROM labs WHERE st IN ('new','recv','making','redo') AND due<>'' AND due<?`).bind(nowD).first()).n;
  const V = o => Object.values(o).sort((a, b) => b.n - a.n);
  return { ok: true, from, to, n: labs.length, bySt, byWt: V(byWt), byAc: V(byAc), byDept: V(byDept).map(x => Object.assign(x, { avg: x.mn ? Math.round(x.mins / x.mn) : null })), byStaff: V(byStaff).map(x => Object.assign(x, { avg: x.mn ? Math.round(x.mins / x.mn) : null })),
    rets: rets.length, byRet: Object.entries(byRet).map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n), invSum: inv.reduce((s, i) => s + (i.total || 0), 0), invN: inv.filter(i => i.lab).length, paySum: pays.s, payN: pays.n, open, lateOpen };
}
