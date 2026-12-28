/* inventory reports about the stock itself: on hand, kardex, flow, stale, low, counts, waste, value, age */
INVENTORY_REPORTS.stock = async (db, C, q) => {
  const O = await loadOpeningStock(db, C, '9999-12-31'), last = {};
  (await db.prepare('SELECT item, MAX(day) d FROM inv_moves GROUP BY item').all()).results.forEach(x => { last[x.item] = x.d; });
  const rows = Object.values(C.I).filter(i => (i.act || Number(i.qty)) && q.F.itemOk(i)).map(i => { const o = O[i.id] || { q: 0, v: 0, est: false }, qty = Number(i.qty) || 0, fc = getDefaultItemCost(C.FC, i);
    return { item: i.id, qty, min: Number(i.min) || 0, cost: i.avg !== null && i.avg !== undefined ? Math.round(i.avg) : fc, val: Math.round(o.v), est: i.avg === null || i.avg === undefined, low: qty <= 0 || (Number(i.min) > 0 && qty <= Number(i.min)), last: last[i.id] || '' }; });
  return { rows };
};
INVENTORY_REPORTS.asof = async (db, C, q) => {
  const O = await loadOpeningStock(db, C, addDays(1, q.to));
  const rows = Object.keys(O).filter(id => q.F.itemOk(C.I[id]) && (O[id].q || Math.round(O[id].v))).map(id => ({ item: id, qty: O[id].q, val: Math.round(O[id].v), cost: O[id].q ? Math.round(O[id].v / O[id].q) : 0, est: O[id].est }));
  return { rows, at: q.to };
};
INVENTORY_REPORTS.kardex = async (db, C, q) => {
  if (!q.F.item || !C.I[q.F.item]) return { ok: false, error: 'برای کاردکس یک قلم را انتخاب کنید.' };
  const O = (await loadOpeningStock(db, C, q.from))[q.F.item] || { q: 0, v: 0 }, F2 = buildInventoryFilter({ item: q.F.item }), M = await loadStockMoves(db, C, q.from, q.to, F2);
  let b = O.q, bv = O.v; const fc = Math.round(getUnpricedUnitCost(C, q.F.item));
  const rows = M.map(m => { const d = Number(m.delta) || 0, v = getStockBalanceMoveValue(C, m); b += d; bv += v;
    return { day: m.day, at: m.at, type: m.type, inq: d > 0 ? d : 0, outq: d < 0 ? -d : 0, bal: b, cost: m.cost !== null && m.cost !== undefined ? Math.round(m.cost) : (m.price !== null && m.price !== undefined ? m.price : fc), val: Math.round(v), runv: Math.round(bv), est: isMoveValueEstimated(m),
      sup: m.sup ? (C.S[m.sup] || '') : '', inv: m.inv || '', ref: m.ref || '', refName: m.refName || '', by: m.by || '', note: m.note || '', po: m.po || '' }; });
  return { rows, open: { q: O.q, v: Math.round(O.v) }, close: { q: b, v: Math.round(bv) }, trunc: M.trunc };
};
const STOCK_FLOW_FIELDS = { in: 'in', use: 'use', out: 'out', ret: 'ret', waste: 'waste' };
/* an item merged into another one is in the row of the item that holds the stock: the opening stock and every move of both, so a give-back of what the old name used lowers that use. The two rows that carried the stock over cancel out */
INVENTORY_REPORTS.flow = async (db, C, q) => {
  const O = await loadOpeningStock(db, C, q.from), L = await loadStockMoves(db, C, q.from, q.to, buildInventoryFilter({})), M = L.filter(m => q.F.itemOk(C.I[getHolderId(C, m.item)]) && q.F.moveOk(m)), A = {}, T = {};
  const a = id => A[id] || (A[id] = { item: id, oq: 0, ov: 0, inq: 0, inv: 0, useq: 0, usev: 0, outq: 0, outv: 0, retq: 0, retv: 0, wasteq: 0, wastev: 0, apq: 0, apv: 0, amq: 0, amv: 0 });
  Object.keys(O).forEach(id => { const h = getHolderId(C, id); if (q.F.itemOk(C.I[h])) { const x = a(h); x.oq += O[id].q; x.ov += O[id].v; } });
  const addAdjustment = (x, d, v) => { if (d > 0 || (d === 0 && v > 0)) { x.apq += d; x.apv += v; } else { x.amq += -d; x.amv += -v; } };
  M.forEach(m => { const x = a(getHolderId(C, m.item)), d = Number(m.delta) || 0, v = getStockBalanceMoveValue(C, m), k = STOCK_FLOW_FIELDS[m.type];
    /* fa1 F: surgery use is netted — a give-back (the positive 'use' row of a session edit / correction, a patient's positive 'ret') lowers it, so the closing count holds */
    if (m.type === 'use' || (m.type === 'ret' && d > 0)) { x.useq += -d; x.usev += -v; } else
    if (isLoanMove(m) || m.type === 'out') { x.outq += -d; x.outv += -v; } else // a returned loan and an issue taken back lower the issues; they are not a purchase
    if (k) { x[k + 'q'] += Math.abs(d); x[k + 'v'] += Math.abs(v); } else if (m.type === 'adj') { if (String(m.note || '').startsWith(MERGE_MOVE_NOTE)) { const t = T[x.item] || (T[x.item] = { d: 0, v: 0 }); t.d += d; t.v += v; } else addAdjustment(x, d, v); } });
  Object.keys(T).forEach(id => addAdjustment(A[id], T[id].d, T[id].v));
  const rows = Object.values(A).map(x => { x.cq = x.oq + x.inq - x.useq - x.outq - x.retq - x.wasteq + x.apq - x.amq; x.cv = x.ov + x.inv - x.usev - x.outv - x.retv - x.wastev + x.apv - x.amv;
    Object.keys(x).forEach(k => { if (k !== 'item') x[k] = Math.round(x[k]); }); return x; }).filter(x => x.oq || x.cq || x.inq || x.useq || x.outq || x.retq || x.wasteq || x.apq || x.amq || x.ov || x.cv);
  return { rows, trunc: L.trunc };
};
async function loadLastReceipts(db) { const L = {}; (await db.prepare(`SELECT item, day, sup, price FROM inv_moves WHERE type='in' AND delta>0 AND COALESCE(ref,'') NOT LIKE 'loan:%' ORDER BY day, at`).all()).results.forEach(m => { L[m.item] = { day: m.day, sup: m.sup || '', price: m.price }; }); return L; }
INVENTORY_REPORTS.stale = async (db, C, q) => {
  const N = parseClampedInteger(q.p.n, 90, 7, 1000), mode = q.p.mode === 'any' ? 'any' : 'use', td = tehranDay(), LA = {}, LU = {}, O = await loadOpeningStock(db, C, '9999-12-31');
  (await db.prepare(`SELECT item, MAX(day) a, MAX(CASE WHEN type IN ('use','out') AND COALESCE(ref,'') NOT LIKE 'loan:%' THEN day END) u FROM inv_moves GROUP BY item`).all()).results.forEach(x => { LA[x.item] = x.a || ''; LU[x.item] = x.u || ''; });
  const rows = Object.values(C.I).filter(i => Number(i.qty) > 0 && q.F.itemOk(i)).map(i => { const last = mode === 'any' ? LA[i.id] : LU[i.id];
    return { item: i.id, qty: Number(i.qty), val: Math.round((O[i.id] || {}).v || 0), lastAny: LA[i.id] || '', lastUse: LU[i.id] || '', days: last ? countDaysBetweenDates(last, td) : null }; }).filter(x => x.days === null || x.days > N);
  return { rows, n: N, mode };
};
INVENTORY_REPORTS.low = async (db, C, q) => {
  const L = await loadLastReceipts(db);
  const rows = Object.values(C.I).filter(i => i.act && q.F.itemOk(i) && (Number(i.qty) <= 0 || (Number(i.min) > 0 && Number(i.qty) <= Number(i.min)))).map(i => { const l = L[i.id] || {};
    return { item: i.id, qty: Number(i.qty) || 0, min: Number(i.min) || 0, st: Number(i.qty) < 0 ? 'neg' : Number(i.qty) === 0 ? 'out' : 'low', lastIn: l.day || '', sup: l.sup || '', supName: C.S[l.sup] || '', price: l.price === undefined ? null : l.price }; });
  return { rows };
};
INVENTORY_REPORTS.count = async (db, C, q) => {
  const S = (await db.prepare('SELECT * FROM inv_cnt WHERE day>=? AND day<=? ORDER BY at').bind(q.from, q.to).all()).results, V = {};
  (await db.prepare(`SELECT cid, item, val, delta, cu FROM inv_moves WHERE type='adj' AND cid IS NOT NULL AND day>=? AND day<=?`).bind(q.from, q.to).all()).results.forEach(m => { V[m.cid + '|' + m.item] = m; });
  const rows = [], sess = [];
  S.forEach(s => { const L = parseJsonOr(s.lines, []) || []; let nd = 0, dv = 0;
    L.forEach(l => { if (!q.F.itemOk(C.I[l.item])) return; const m = V[s.id + '|' + l.item], v = m ? Math.round(getStockMoveValue(C, m)) : 0; if (l.cnt !== l.sys) nd++; dv += v;
      rows.push({ cid: s.id, day: s.day, by: s.by || '', item: l.item, sys: l.sys, cnt: l.cnt, diff: l.cnt - l.sys, val: v, est: m ? isMoveValueEstimated(m) : false }); });
    sess.push({ cid: s.id, day: s.day, at: s.at, by: s.by || '', note: s.note || '', n: L.length, nd, val: dv }); });
  const adj = (await loadStockMoves(db, C, q.from, q.to, q.F, ['adj'])).filter(m => !m.cid).map(m => ({ day: m.day, item: m.item, delta: Number(m.delta) || 0, val: Math.round(getStockMoveValue(C, m)), by: m.by || '', note: m.note || '', est: isMoveValueEstimated(m) }));
  return { rows, sess, adj };
};
INVENTORY_REPORTS.waste = async (db, C, q) => {
  const M = (await loadStockMoves(db, C, q.from, q.to, q.F, ['waste', 'ret'])).filter(m => m.type === 'waste' || !m.ref);
  return { rows: M.map(m => { const n = -(Number(m.delta) || 0), v = -Math.round(getStockMoveValue(C, m)); return { day: m.day, type: m.type, item: m.item, n, cost: n ? Math.round(v / n) : 0, val: v, est: isMoveValueEstimated(m), note: m.note || '', sup: m.sup || '', supName: C.S[m.sup] || '', inv: m.inv || '', by: m.by || '' }; }) };
};
INVENTORY_REPORTS.value = async (db, C, q) => {
  const O = await loadOpeningStock(db, C, q.from), E = await loadOpeningStock(db, C, addDays(1, q.to)), M = await loadStockMoves(db, C, q.from, q.to, buildInventoryFilter({ kind: q.F.kind, b: q.F.b, sys: q.F.sys, item: q.F.item, d: q.F.d, l: q.F.l })), G = {};
  const g = k => G[k] || (G[k] = { grp: k, open: 0, buy: 0, cogs: 0, adj: 0, ret: 0, close: 0, est: false });
  Object.keys(O).forEach(id => { if (q.F.itemOk(C.I[id])) { const x = g(getStockBudgetGroup(C.I[id])); x.open += O[id].v; x.est = x.est || O[id].est; } });
  Object.keys(E).forEach(id => { if (q.F.itemOk(C.I[id])) { const x = g(getStockBudgetGroup(C.I[id])); x.close += E[id].v; x.est = x.est || E[id].est; } });
  M.forEach(m => { const x = g(getStockBudgetGroup(C.I[m.item])), v = getStockBalanceMoveValue(C, m); if (isMoveValueEstimated(m)) x.est = true;
    if (isLoanMove(m)) x.adj += v; else if (m.type === 'in') x.buy += v; else if (m.type === 'ret' && !m.ref) x.ret += -v; else if (m.type === 'adj') x.adj += v; else x.cogs += -v; });
  const rows = STOCK_BUDGET_GROUPS.filter(k => G[k]).map(k => { const x = G[k]; ['open', 'buy', 'cogs', 'adj', 'ret', 'close'].forEach(f => { x[f] = Math.round(x[f]); }); x.diff = x.close - (x.open + x.buy - x.cogs + x.adj - x.ret); return x; });
  const T = { grp: 'all', est: rows.some(x => x.est) }; ['open', 'buy', 'cogs', 'adj', 'ret', 'close', 'diff'].forEach(f => { T[f] = rows.reduce((a, x) => a + x[f], 0); });
  return { rows, total: T, ok: rows.every(x => x.diff === 0), trunc: M.trunc };
};
INVENTORY_REPORTS.users = async (db, C, q) => {
  const M = await loadStockMoves(db, C, q.from, q.to, q.F), A = {};
  M.forEach(m => { const k = (m.by || '') + '|' + m.type, x = A[k] || (A[k] = { by: m.by || '', type: m.type, cnt: 0, n: 0, val: 0, last: '' }); x.cnt++; x.n += Math.abs(Number(m.delta) || 0); x.val += Math.abs(Math.round(getStockMoveValue(C, m))); if (m.at > x.last) x.last = m.at; });
  return { rows: Object.values(A) };
};
INVENTORY_REPORTS.daily = async (db, C, q) => {
  const M = await loadStockMoves(db, C, q.from, q.to, q.F), A = {};
  M.forEach(m => { const x = A[m.day] || (A[m.day] = { day: m.day, cnt: 0, inq: 0, outq: 0, inv: 0, outv: 0 }), d = Number(m.delta) || 0, v = Math.round(getStockMoveValue(C, m)); x.cnt++;
    if (d > 0) x.inq += d; else x.outq += -d; if (v > 0) x.inv += v; else x.outv += -v; });
  return { rows: Object.values(A).map(x => Object.assign(x, { net: x.inv - x.outv })) };
};
INVENTORY_REPORTS.age = async (db, C, q) => {
  const td = tehranDay(), R = {};
  (await db.prepare(`SELECT item, day, delta, price, cost FROM inv_moves WHERE type='in' AND delta>0 AND COALESCE(ref,'') NOT LIKE 'loan:%' ORDER BY day DESC, at DESC`).all()).results.forEach(m => { (R[m.item] = R[m.item] || []).push(m); });
  const B = [['b1', 30], ['b2', 90], ['b3', 180], ['b4', 1e9]];
  const rows = Object.values(C.I).filter(i => Number(i.qty) > 0 && q.F.itemOk(i)).map(i => { let left = Number(i.qty); const x = { item: i.id, qty: left, b1: 0, b2: 0, b3: 0, b4: 0, nd: 0, v1: 0, v2: 0, v3: 0, v4: 0, vnd: 0, oldest: '' }, avg = i.avg !== null && i.avg !== undefined ? i.avg : getDefaultItemCost(C.FC, i);
    for (const m of R[i.id] || []) { if (left <= 0) break; const n = Math.min(left, Number(m.delta)), age = countDaysBetweenDates(m.day, td), b = B.find(z => age <= z[1])[0], up = m.price !== null && m.price !== undefined ? Number(m.price) : (m.cost !== null && m.cost !== undefined ? m.cost : avg);
      x[b] += n; x['v' + b.slice(1)] += n * up; left -= n; x.oldest = m.day; }
    if (left > 0) { x.nd = left; x.vnd = left * avg; }
    ['v1', 'v2', 'v3', 'v4', 'vnd'].forEach(k => { x[k] = Math.round(x[k]); }); x.val = x.v1 + x.v2 + x.v3 + x.v4 + x.vnd; return x; });
  return { rows };
};
