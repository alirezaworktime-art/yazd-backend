/* inventory reports about buying: purchases, suppliers, order suggestions, prices, budget, purchase orders */
// a consigned receipt is the supplier's stock in our store, not a purchase: it is bought when a used unit is settled, so the purchase reports leave it out
const isConsignedReceipt = m => m.type === 'in' && Number(m.consign) === 1;
INVENTORY_REPORTS.buy = async (db, C, q) => {
  const M = await loadStockMoves(db, C, q.from, q.to, q.F, ['in']), BS = {}, BI = {};
  const rows = M.filter(m => Number(m.delta) > 0 && !isLoanMove(m) && !isConsignedReceipt(m)).map(m => { const v = Math.round(getStockMoveValue(C, m)), n = Number(m.delta), sup = m.sup || '';
    const s = BS[sup] || (BS[sup] = { sup, name: C.S[sup] || '', lines: 0, n: 0, val: 0, inv: new Set() }); s.lines++; s.n += n; s.val += v; s.inv.add(m.inv || ('-' + m.day));
    const i = BI[m.item] || (BI[m.item] = { item: m.item, n: 0, val: 0, pn: 0, pv: 0, min: null, max: null, last: null, lastDay: '' });
    i.n += n; i.val += v; if (m.price !== null && m.price !== undefined) { const p = Number(m.price); i.pn += n; i.pv += p * n; i.min = i.min === null ? p : Math.min(i.min, p); i.max = i.max === null ? p : Math.max(i.max, p); if (m.day >= i.lastDay) { i.last = p; i.lastDay = m.day; } }
    return { day: m.day, sup, supName: C.S[sup] || '', inv: m.inv || '', item: m.item, n, price: m.price, val: v, est: isMoveValueEstimated(m), by: m.by || '', po: m.po || '' }; });
  return { rows, bySup: Object.values(BS).map(s => ({ sup: s.sup, name: s.name, lines: s.lines, invs: s.inv.size, n: s.n, val: s.val })), byItem: Object.values(BI).map(i => ({ item: i.item, n: i.n, val: i.val, min: i.min, max: i.max, last: i.last, avgp: i.pn ? Math.round(i.pv / i.pn) : null })), trunc: M.trunc };
};
INVENTORY_REPORTS.bysup = async (db, C, q) => {
  const M = await loadStockMoves(db, C, q.from, q.to, q.F, ['in', 'ret']), A = {};
  /* returns: our own units only (a consigned unit that goes back to its supplier was never bought) */
  M.filter(m => !isLoanMove(m) && !isConsignedReceipt(m) && (m.type === 'in' || !m.ref)).forEach(m => { const s = m.sup || '', v = Math.abs(Math.round(getStockMoveValue(C, m))), n = Math.abs(m.type === 'in' ? Number(m.delta) || 0 : countOwnUnitsMoved(m)); if (!n && !v) return;
    const x = A[s] || (A[s] = { sup: s, name: C.S[s] || '', inv: new Set(), items: new Set(), lines: 0, n: 0, val: 0, retn: 0, retv: 0 });
    if (m.type === 'in') { x.lines++; x.n += n; x.val += v; x.inv.add(m.inv || ('-' + m.day)); x.items.add(m.item); } else { x.retn += n; x.retv += v; } });
  return { rows: Object.values(A).map(x => ({ sup: x.sup, name: x.name, invs: x.inv.size, items: x.items.size, lines: x.lines, n: x.n, val: x.val, retn: x.retn, retv: x.retv, net: x.val - x.retv })) };
};
INVENTORY_REPORTS.suggest = async (db, C, q) => {
  const N = parseClampedInteger(q.p.n, 90, 7, 730), cov = parseClampedInteger(q.p.cover, 60, 7, 365), td = tehranDay(), since = addDays(-N + 1, td), U = {}, L = await loadLastReceipts(db);
  (await db.prepare(`SELECT item, -SUM(delta) n FROM inv_moves WHERE ${INV_USED} AND day>=? AND day<=? GROUP BY item`).bind(since, td).all()).results.forEach(x => { U[x.item] = Math.max(0, Number(x.n) || 0); });
  const rows = Object.values(C.I).filter(i => i.act && q.F.itemOk(i)).map(i => { const qty = Number(i.qty) || 0, used = U[i.id] || 0, daily = used / N, min = Number(i.min) || 0, target = Math.max(Math.ceil(cov * daily), min), sug = target - qty, l = L[i.id] || {};
    const up = l.price !== null && l.price !== undefined ? Number(l.price) : (i.avg !== null && i.avg !== undefined ? Math.round(i.avg) : getDefaultItemCost(C.FC, i));
    return { item: i.id, qty, used, daily: Math.round(daily * 100) / 100, cover: daily ? Math.round(qty / daily) : null, min, target, sug: sug > 0 ? sug : 0, sup: l.sup || '', supName: C.S[l.sup] || '', price: up, cost: sug > 0 ? sug * up : 0 }; })
    .filter(x => x.sug > 0);
  return { rows, n: N, cover: cov };
};
INVENTORY_REPORTS.fore = async (db, C, q) => {
  const N = parseClampedInteger(q.p.n, 30, 1, 180), td = tehranDay(), to = addDays(N, td);
  const AP = (await db.prepare(`SELECT id, plan, name, day, time, kind, doc FROM appts WHERE st='set' AND kind IN ('surg','tooth','soft') AND day>=? AND day<=? ORDER BY day, time`).bind(td, to).all()).results;
  const P = await loadPlansByIds(db, AP.map(a => a.plan), 'id, name, data, surg'), seen = new Set(), need = {}, list = [];
  // a size recorded in the plan (brand + diameter + length; system only when written) → those items; otherwise the plan's brand group
  const spKey = sp => 'k:' + [normalizeText(sp.b), normalizeText(sp.sys || ''), normalizeSize(sp.d), normalizeSize(sp.l)].join('|');
  const match = (i, sp) => i.kind === 'fix' && normalizeText(i.b) === normalizeText(sp.b) && (!sp.sys || normalizeText(i.sys) === normalizeText(sp.sys)) && normalizeSize(i.d) === normalizeSize(sp.d) && normalizeSize(i.l) === normalizeSize(sp.l);
  const fixes = Object.values(C.I).filter(i => i.kind === 'fix'), SP = {};
  const stockOf = key => key.startsWith('k:') ? fixes.filter(i => match(i, SP[key])).reduce((a, i) => a + Math.max(0, Number(i.qty) || 0), 0) : fixes.filter(i => (C.G[normalizeText(i.b)] || '') === key.slice(2)).reduce((a, i) => a + Math.max(0, Number(i.qty) || 0), 0);
  AP.forEach(a => { const o = P[a.plan]; if (!o || seen.has(a.plan)) return; seen.add(a.plan); const d = parseJsonOr(o.data, {}) || {}, pl = getPlannedImplants(d), sg = parseJsonOr(o.surg, {}) || {}, done = new Set();
    (sg.sessions || []).forEach(s => Object.entries(s.imp || {}).forEach(([t, m]) => { if (m && m.rs === 'fail' && !Number(m.rep)) done.delete(t); else done.add(t); })); /* removed and not placed again = still to place */
    const req = {}; let left = pl.n - done.size;
    pl.teeth.filter(t => !done.has(t)).forEach(t => { const sp = pl.sp[t]; if (sp && sp.b && sp.d && sp.l) { const k = spKey(sp); SP[k] = { b: sp.b, sys: sp.sys || '', d: sp.d, l: sp.l }; req[k] = (req[k] || 0) + 1; left--; } });
    if (left > 0) { const k = 'g:' + (pl.g || '?'); req[k] = (req[k] || 0) + left; }
    if (!Object.keys(req).length) return;
    list.push({ day: a.day, time: a.time || '', plan: a.plan, name: a.name || o.name, doc: a.doc || '', n: Object.values(req).reduce((x, y) => x + y, 0), req });
    Object.keys(req).forEach(k => { const x = need[k] || (need[k] = { key: k, need: 0, first: a.day, risk: '', appts: 0, spec: k.startsWith('k:') ? SP[k] : null, g: k.startsWith('k:') ? (C.G[normalizeText(SP[k].b)] || '') : k.slice(2) }); x.need += req[k]; x.appts++; }); });
  // exact sizes take their own items first; the group need is checked against the group stock left after them
  const used = {}; Object.values(need).filter(x => x.spec).forEach(x => { used[x.g] = (used[x.g] || 0) + Math.min(x.need, stockOf(x.key)); });
  const rows = Object.values(need).map(x => { const st = x.spec ? stockOf(x.key) : Math.max(0, stockOf(x.key) - (used[x.g] || 0)); let cum = 0;
    for (const a of list) { if (!a.req[x.key]) continue; cum += a.req[x.key]; if (cum > st) { x.risk = a.day; break; } }
    return Object.assign(x, { stock: st, after: st - x.need, short: x.need > st ? x.need - st : 0 }); });
  return { rows, appts: list.map(a => Object.assign({}, a, { req: undefined })), n: N, to };
};
INVENTORY_REPORTS.price = async (db, C, q) => {
  const M = (await loadStockMoves(db, C, q.from, q.to, q.F, ['in'])).filter(m => m.price !== null && m.price !== undefined && Number(m.delta) > 0 && !isConsignedReceipt(m)), A = {}, S = {};
  M.forEach(m => { const p = Number(m.price), n = Number(m.delta), x = A[m.item] || (A[m.item] = { item: m.item, first: p, fday: m.day, last: p, lday: m.day, min: p, max: p, qn: 0, qv: 0, lines: 0 });
    x.last = p; x.lday = m.day; x.min = Math.min(x.min, p); x.max = Math.max(x.max, p); x.qn += n; x.qv += n * p; x.lines++;
    const k = m.item + '|' + (m.sup || ''), s = S[k] || (S[k] = { item: m.item, sup: m.sup || '', supName: C.S[m.sup] || '', min: p, max: p, last: p, qn: 0, qv: 0, lines: 0 }); s.min = Math.min(s.min, p); s.max = Math.max(s.max, p); s.last = p; s.qn += n; s.qv += n * p; s.lines++; });
  const rows = Object.values(A).map(x => ({ item: x.item, first: x.first, fday: x.fday, last: x.last, lday: x.lday, min: x.min, max: x.max, avg: Math.round(x.qv / x.qn), n: x.qn, lines: x.lines, chg: x.first ? Math.round((x.last - x.first) / x.first * 1000) / 10 : null }));
  const bySup = Object.values(S).map(s => { const best = Math.min(...Object.values(S).filter(z => z.item === s.item).map(z => z.qv / z.qn)); return { item: s.item, sup: s.sup, supName: s.supName, min: s.min, max: s.max, last: s.last, avg: Math.round(s.qv / s.qn), n: s.qn, lines: s.lines, best: Math.round(s.qv / s.qn) === Math.round(best) ? 1 : 0 }; });
  return { rows, bySup };
};
INVENTORY_REPORTS.bud = async (db, C, q) => {
  /* the months of the period, sent by the page: a period of 1830 days (the longest getInventoryReport takes) touches at most 62 Jalali months */
  const months = (Array.isArray(q.p.months) ? q.p.months : []).slice(0, 62).filter(m => m && /^\d{4}-\d{2}$/.test(String(m.k)) && isDay(m.from) && isDay(m.to));
  if (!months.length) return { ok: false, error: 'ماه‌ها مشخص نیست.' };
  const B = {}; (await db.prepare(`SELECT * FROM inv_budget WHERE month IN (${months.map(() => '?').join(',')})`).bind(...months.map(m => m.k)).all()).results.forEach(b => { B[b.month + '|' + b.grp] = Number(b.amount) || 0; });
  const rows = [];
  for (const m of months) { const M = await loadStockMoves(db, C, m.from, m.to, q.F, ['in']), A = {}; M.filter(x => !isLoanMove(x)).forEach(x => { const g = getStockBudgetGroup(C.I[x.item]); A[g] = (A[g] || 0) + Math.round(getStockMoveValue(C, x)); });
    STOCK_BUDGET_GROUPS.forEach(g => { const b = B[m.k + '|' + g] || 0, a = A[g] || 0; if (b || a) rows.push({ month: m.k, grp: g, bud: b, act: a, var: a - b, pct: b ? Math.round(a / b * 1000) / 10 : null }); }); }
  return { rows };
};
async function loadPurchaseOrderData(db, from, to) {
  const P = await correctPurchaseOrderStatuses(db, (await db.prepare(`SELECT * FROM inv_po WHERE day>=? AND day<=? OR st IN ('open','partial') OR (${INCOMPLETE_RECEIVED_ORDER_SQL}) ORDER BY no`).bind(from, to).all()).results), ids = P.map(p => p.id), L = {}, MV = {};
  for (let i = 0; i < ids.length; i += 300) { const part = ids.slice(i, i + 300), ph = part.map(() => '?').join(',');
    (await db.prepare(`SELECT * FROM inv_po_line WHERE po IN (${ph}) ORDER BY rowid`).bind(...part).all()).results.forEach(l => { (L[l.po] = L[l.po] || []).push(l); });
    (await db.prepare(`SELECT * FROM inv_moves WHERE type='in' AND po IN (${ph}) ORDER BY day, at`).bind(...part).all()).results.forEach(m => { (MV[m.po] = MV[m.po] || []).push(m); }); }
  for (const k in L) { L[k].forEach(l => { l.got = (MV[k] || []).reduce((a, m) => a + (m.item === l.item ? Number(m.delta) : 0), 0); }); allocateReceivedToOrderLines(L[k]); }
  return { P, L, MV };
}
INVENTORY_REPORTS.po = async (db, C, q) => {
  const { P, L, MV } = await loadPurchaseOrderData(db, q.from, q.to), td = tehranDay();
  const rows = P.filter(p => !q.F.sup || p.sup === q.F.sup).map(p => { const ord = (L[p.id] || []).reduce((a, l) => a + l.qty, 0), got = (MV[p.id] || []).reduce((a, m) => a + Number(m.delta), 0), val = (L[p.id] || []).reduce((a, l) => a + l.qty * (l.price || 0), 0);
    const open = p.st === 'open' || p.st === 'partial'; return { id: p.id, no: p.no, day: p.day, due: p.due || '', sup: p.sup, supName: C.S[p.sup] || '', st: p.st, lines: (L[p.id] || []).length, ord, got, left: (L[p.id] || []).reduce((a, l) => a + Math.max(0, l.qty - l.got), 0), val, late: open && p.due && p.due < td ? countDaysBetweenDates(p.due, td) : 0, note: p.note || '', by: p.by || '' }; });
  return { rows };
};
INVENTORY_REPORTS.po3 = async (db, C, q) => {
  const { P, L, MV } = await loadPurchaseOrderData(db, q.from, q.to), rows = [];
  P.filter(p => p.st !== 'cancel' && (!q.F.sup || p.sup === q.F.sup)).forEach(p => (L[p.id] || []).forEach(l => { if (!q.F.itemOk(C.I[l.item])) return; const ms = (MV[p.id] || []).filter(m => m.item === l.item), got = l.got;
    const pm = ms.filter(m => m.price !== null && m.price !== undefined), pn = pm.reduce((a, m) => a + Number(m.delta), 0), ip = pn ? Math.round(pm.reduce((a, m) => a + Number(m.delta) * Number(m.price), 0) / pn) : null;
    const st = []; if (got < l.qty) st.push('short'); if (got > l.qty) st.push('over'); if (ip !== null && l.price && ip !== l.price) st.push('price');
    rows.push({ po: p.id, no: p.no, day: p.day, sup: p.sup, supName: C.S[p.sup] || '', item: l.item, qty: l.qty, price: l.price, got, ip, dq: got - l.qty, dp: ip !== null && l.price ? ip - l.price : null, invs: [...new Set(ms.map(m => m.inv).filter(Boolean))].join('، '), st: st.length ? st : ['ok'], pst: p.st }); }));
  return { rows };
};
INVENTORY_REPORTS.lead = async (db, C, q) => {
  const { P, MV } = await loadPurchaseOrderData(db, q.from, q.to), A = {}, ev = [];
  P.filter(p => p.day >= q.from && p.day <= q.to && (!q.F.sup || p.sup === q.F.sup)).forEach(p => { const days = [...new Set((MV[p.id] || []).map(m => m.day))];
    days.forEach(d => { const lt = countDaysBetweenDates(p.day, d), on = !p.due || d <= p.due ? 1 : 0, x = A[p.sup] || (A[p.sup] = { sup: p.sup, name: C.S[p.sup] || '', n: 0, sum: 0, min: null, max: null, on: 0, pos: new Set() });
      x.n++; x.sum += lt; x.min = x.min === null ? lt : Math.min(x.min, lt); x.max = x.max === null ? lt : Math.max(x.max, lt); x.on += on; x.pos.add(p.id); ev.push({ no: p.no, sup: p.sup, supName: C.S[p.sup] || '', day: p.day, due: p.due || '', recv: d, lt, on }); }); });
  return { rows: Object.values(A).map(x => ({ sup: x.sup, name: x.name, pos: x.pos.size, n: x.n, avg: Math.round(x.sum / x.n * 10) / 10, min: x.min, max: x.max, on: x.on, rate: Math.round(x.on / x.n * 1000) / 10 })), ev };
};
