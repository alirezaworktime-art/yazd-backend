R2.stock = async (db, C, q) => {
  const O = await inv2Open(db, C, '9999-12-31'), last = {};
  (await db.prepare('SELECT item, MAX(day) d FROM inv_moves GROUP BY item').all()).results.forEach(x => { last[x.item] = x.d; });
  const rows = Object.values(C.I).filter(i => (i.act || Number(i.qty)) && q.F.itemOk(i)).map(i => { const o = O[i.id] || { q: 0, v: 0, est: false }, qty = Number(i.qty) || 0, fc = inv2Fc(C.FC, i);
    return { item: i.id, qty, min: Number(i.min) || 0, cost: i.avg !== null && i.avg !== undefined ? Math.round(i.avg) : fc, val: Math.round(o.v), est: i.avg === null || i.avg === undefined, low: qty <= 0 || (Number(i.min) > 0 && qty <= Number(i.min)), last: last[i.id] || '' }; });
  return { rows };
};
R2.asof = async (db, C, q) => {
  const O = await inv2Open(db, C, addDays(1, q.to));
  const rows = Object.keys(O).filter(id => q.F.itemOk(C.I[id]) && (O[id].q || Math.round(O[id].v))).map(id => ({ item: id, qty: O[id].q, val: Math.round(O[id].v), cost: O[id].q ? Math.round(O[id].v / O[id].q) : 0, est: O[id].est }));
  return { rows, at: q.to };
};
R2.kardex = async (db, C, q) => {
  if (!q.F.item || !C.I[q.F.item]) return { ok: false, error: 'برای کاردکس یک قلم را انتخاب کنید.' };
  const O = (await inv2Open(db, C, q.from))[q.F.item] || { q: 0, v: 0 }, F2 = inv2Filt({ item: q.F.item }), M = await inv2Mv(db, C, q.from, q.to, F2);
  let b = O.q, bv = O.v; const fc = Math.round(i2Nu(C, q.F.item));
  const rows = M.map(m => { const d = Number(m.delta) || 0, v = i2Sv(C, m); b += d; bv += v;
    return { day: m.day, at: m.at, type: m.type, inq: d > 0 ? d : 0, outq: d < 0 ? -d : 0, bal: b, cost: m.cost !== null && m.cost !== undefined ? Math.round(m.cost) : (m.price !== null && m.price !== undefined ? m.price : fc), val: Math.round(v), runv: Math.round(bv), est: i2Est(m),
      sup: m.sup ? (C.S[m.sup] || '') : '', inv: m.inv || '', ref: m.ref || '', refName: m.refName || '', by: m.by || '', note: m.note || '', po: m.po || '' }; });
  return { rows, open: { q: O.q, v: Math.round(O.v) }, close: { q: b, v: Math.round(bv) }, trunc: M.trunc };
};
const I2_FK = { in: 'in', use: 'use', out: 'out', ret: 'ret', waste: 'waste' };
R2.flow = async (db, C, q) => {
  const O = await inv2Open(db, C, q.from), M = await inv2Mv(db, C, q.from, q.to, q.F), A = {};
  const a = id => A[id] || (A[id] = { item: id, oq: (O[id] || {}).q || 0, ov: (O[id] || {}).v || 0, inq: 0, inv: 0, useq: 0, usev: 0, outq: 0, outv: 0, retq: 0, retv: 0, wasteq: 0, wastev: 0, apq: 0, apv: 0, amq: 0, amv: 0 });
  Object.keys(O).forEach(id => { if (q.F.itemOk(C.I[id])) a(id); });
  M.forEach(m => { const x = a(m.item), d = Number(m.delta) || 0, v = i2Sv(C, m), k = I2_FK[m.type];
    /* fa1 F: surgery use is netted — a give-back (the positive 'use' row of a session edit / correction, a patient's positive 'ret') lowers it, so the closing count holds */
    if (m.type === 'use' || (m.type === 'ret' && d > 0)) { x.useq += -d; x.usev += -v; } else
    if (i2Loan(m)) { x.outq += -d; x.outv += -v; } else // a returned loan lowers the issues; it is not a purchase
    if (k) { x[k + 'q'] += Math.abs(d); x[k + 'v'] += Math.abs(v); } else if (m.type === 'adj') { if (d > 0 || (d === 0 && v > 0)) { x.apq += d; x.apv += v; } else { x.amq += -d; x.amv += -v; } } });
  const rows = Object.values(A).map(x => { x.cq = x.oq + x.inq - x.useq - x.outq - x.retq - x.wasteq + x.apq - x.amq; x.cv = x.ov + x.inv - x.usev - x.outv - x.retv - x.wastev + x.apv - x.amv;
    Object.keys(x).forEach(k => { if (k !== 'item') x[k] = Math.round(x[k]); }); return x; }).filter(x => x.oq || x.cq || x.inq || x.useq || x.outq || x.retq || x.wasteq || x.apq || x.amq || x.ov || x.cv);
  return { rows, trunc: M.trunc };
};
async function i2LastIn(db) { const L = {}; (await db.prepare(`SELECT item, day, sup, price FROM inv_moves WHERE type='in' AND delta>0 AND COALESCE(ref,'') NOT LIKE 'loan:%' ORDER BY day, at`).all()).results.forEach(m => { L[m.item] = { day: m.day, sup: m.sup || '', price: m.price }; }); return L; }
R2.stale = async (db, C, q) => {
  const N = i2Num(q.p.n, 90, 7, 1000), mode = q.p.mode === 'any' ? 'any' : 'use', td = tehranDay(), LA = {}, LU = {}, O = await inv2Open(db, C, '9999-12-31');
  (await db.prepare(`SELECT item, MAX(day) a, MAX(CASE WHEN type IN ('use','out') AND COALESCE(ref,'') NOT LIKE 'loan:%' THEN day END) u FROM inv_moves GROUP BY item`).all()).results.forEach(x => { LA[x.item] = x.a || ''; LU[x.item] = x.u || ''; });
  const rows = Object.values(C.I).filter(i => Number(i.qty) > 0 && q.F.itemOk(i)).map(i => { const last = mode === 'any' ? LA[i.id] : LU[i.id];
    return { item: i.id, qty: Number(i.qty), val: Math.round((O[i.id] || {}).v || 0), lastAny: LA[i.id] || '', lastUse: LU[i.id] || '', days: last ? i2Days(last, td) : null }; }).filter(x => x.days === null || x.days > N);
  return { rows, n: N, mode };
};
R2.low = async (db, C, q) => {
  const L = await i2LastIn(db);
  const rows = Object.values(C.I).filter(i => i.act && q.F.itemOk(i) && (Number(i.qty) <= 0 || (Number(i.min) > 0 && Number(i.qty) <= Number(i.min)))).map(i => { const l = L[i.id] || {};
    return { item: i.id, qty: Number(i.qty) || 0, min: Number(i.min) || 0, st: Number(i.qty) < 0 ? 'neg' : Number(i.qty) === 0 ? 'out' : 'low', lastIn: l.day || '', sup: l.sup || '', supName: C.S[l.sup] || '', price: l.price === undefined ? null : l.price }; });
  return { rows };
};
R2.count = async (db, C, q) => {
  const S = (await db.prepare('SELECT * FROM inv_cnt WHERE day>=? AND day<=? ORDER BY at').bind(q.from, q.to).all()).results, V = {};
  (await db.prepare(`SELECT cid, item, val, delta, cu FROM inv_moves WHERE type='adj' AND cid IS NOT NULL AND day>=? AND day<=?`).bind(q.from, q.to).all()).results.forEach(m => { V[m.cid + '|' + m.item] = m; });
  const rows = [], sess = [];
  S.forEach(s => { const L = parse(s.lines, []) || []; let nd = 0, dv = 0;
    L.forEach(l => { if (!q.F.itemOk(C.I[l.item])) return; const m = V[s.id + '|' + l.item], v = m ? Math.round(i2V(C, m)) : 0; if (l.cnt !== l.sys) nd++; dv += v;
      rows.push({ cid: s.id, day: s.day, by: s.by || '', item: l.item, sys: l.sys, cnt: l.cnt, diff: l.cnt - l.sys, val: v, est: m ? i2Est(m) : false }); });
    sess.push({ cid: s.id, day: s.day, at: s.at, by: s.by || '', note: s.note || '', n: L.length, nd, val: dv }); });
  const adj = (await inv2Mv(db, C, q.from, q.to, q.F, ['adj'])).filter(m => !m.cid).map(m => ({ day: m.day, item: m.item, delta: Number(m.delta) || 0, val: Math.round(i2V(C, m)), by: m.by || '', note: m.note || '', est: i2Est(m) }));
  return { rows, sess, adj };
};
R2.waste = async (db, C, q) => {
  const M = (await inv2Mv(db, C, q.from, q.to, q.F, ['waste', 'ret'])).filter(m => m.type === 'waste' || !m.ref);
  return { rows: M.map(m => { const n = -(Number(m.delta) || 0), v = -Math.round(i2V(C, m)); return { day: m.day, type: m.type, item: m.item, n, cost: n ? Math.round(v / n) : 0, val: v, est: i2Est(m), note: m.note || '', sup: m.sup || '', supName: C.S[m.sup] || '', inv: m.inv || '', by: m.by || '' }; }) };
};
R2.value = async (db, C, q) => {
  const O = await inv2Open(db, C, q.from), E = await inv2Open(db, C, addDays(1, q.to)), M = await inv2Mv(db, C, q.from, q.to, inv2Filt({ kind: q.F.kind, b: q.F.b, sys: q.F.sys, item: q.F.item, d: q.F.d, l: q.F.l })), G = {};
  const g = k => G[k] || (G[k] = { grp: k, open: 0, buy: 0, cogs: 0, adj: 0, ret: 0, close: 0, est: false });
  Object.keys(O).forEach(id => { if (q.F.itemOk(C.I[id])) { const x = g(inv2Grp(C.I[id])); x.open += O[id].v; x.est = x.est || O[id].est; } });
  Object.keys(E).forEach(id => { if (q.F.itemOk(C.I[id])) { const x = g(inv2Grp(C.I[id])); x.close += E[id].v; x.est = x.est || E[id].est; } });
  M.forEach(m => { const x = g(inv2Grp(C.I[m.item])), v = i2Sv(C, m); if (i2Est(m)) x.est = true;
    if (i2Loan(m)) x.adj += v; else if (m.type === 'in') x.buy += v; else if (m.type === 'ret' && !m.ref) x.ret += -v; else if (m.type === 'adj') x.adj += v; else x.cogs += -v; });
  const rows = INV2_GRP.filter(k => G[k]).map(k => { const x = G[k]; ['open', 'buy', 'cogs', 'adj', 'ret', 'close'].forEach(f => { x[f] = Math.round(x[f]); }); x.diff = x.close - (x.open + x.buy - x.cogs + x.adj - x.ret); return x; });
  const T = { grp: 'all', est: rows.some(x => x.est) }; ['open', 'buy', 'cogs', 'adj', 'ret', 'close', 'diff'].forEach(f => { T[f] = rows.reduce((a, x) => a + x[f], 0); });
  return { rows, total: T, ok: rows.every(x => x.diff === 0), trunc: M.trunc };
};
R2.users = async (db, C, q) => {
  const M = await inv2Mv(db, C, q.from, q.to, q.F), A = {};
  M.forEach(m => { const k = (m.by || '') + '|' + m.type, x = A[k] || (A[k] = { by: m.by || '', type: m.type, cnt: 0, n: 0, val: 0, last: '' }); x.cnt++; x.n += Math.abs(Number(m.delta) || 0); x.val += Math.abs(Math.round(i2V(C, m))); if (m.at > x.last) x.last = m.at; });
  return { rows: Object.values(A) };
};
R2.daily = async (db, C, q) => {
  const M = await inv2Mv(db, C, q.from, q.to, q.F), A = {};
  M.forEach(m => { const x = A[m.day] || (A[m.day] = { day: m.day, cnt: 0, inq: 0, outq: 0, inv: 0, outv: 0 }), d = Number(m.delta) || 0, v = Math.round(i2V(C, m)); x.cnt++;
    if (d > 0) x.inq += d; else x.outq += -d; if (v > 0) x.inv += v; else x.outv += -v; });
  return { rows: Object.values(A).map(x => Object.assign(x, { net: x.inv - x.outv })) };
};
R2.age = async (db, C, q) => {
  const td = tehranDay(), R = {};
  (await db.prepare(`SELECT item, day, delta, price, cost FROM inv_moves WHERE type='in' AND delta>0 AND COALESCE(ref,'') NOT LIKE 'loan:%' ORDER BY day DESC, at DESC`).all()).results.forEach(m => { (R[m.item] = R[m.item] || []).push(m); });
  const B = [['b1', 30], ['b2', 90], ['b3', 180], ['b4', 1e9]];
  const rows = Object.values(C.I).filter(i => Number(i.qty) > 0 && q.F.itemOk(i)).map(i => { let left = Number(i.qty); const x = { item: i.id, qty: left, b1: 0, b2: 0, b3: 0, b4: 0, nd: 0, v1: 0, v2: 0, v3: 0, v4: 0, vnd: 0, oldest: '' }, avg = i.avg !== null && i.avg !== undefined ? i.avg : inv2Fc(C.FC, i);
    for (const m of R[i.id] || []) { if (left <= 0) break; const n = Math.min(left, Number(m.delta)), age = i2Days(m.day, td), b = B.find(z => age <= z[1])[0], up = m.price !== null && m.price !== undefined ? Number(m.price) : (m.cost !== null && m.cost !== undefined ? m.cost : avg);
      x[b] += n; x['v' + b.slice(1)] += n * up; left -= n; x.oldest = m.day; }
    if (left > 0) { x.nd = left; x.vnd = left * avg; }
    ['v1', 'v2', 'v3', 'v4', 'vnd'].forEach(k => { x[k] = Math.round(x[k]); }); x.val = x.v1 + x.v2 + x.v3 + x.v4 + x.vnd; return x; });
  return { rows };
};
