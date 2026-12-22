/* ---------------- reports ---------------- */
const INV2_KINDS = ['stock', 'asof', 'kardex', 'flow', 'buy', 'bysup', 'bypat', 'bybrand', 'bydoc', 'monthly', 'suggest', 'stale', 'low', 'count', 'waste', 'value', 'recon', 'users', 'daily', 'abc',
  'fail', 'margin', 'fore', 'pva', 'kpi', 'age', 'price', 'so', 'pers', 'bud', 'po', 'po3', 'lead'];
const i2Days = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const i2Num = (v, d, lo, hi) => { const n = parseInt(toEnD(v), 10); return isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
async function inv2Ctx(db) {
  const [it, sp, np] = await db.batch([db.prepare('SELECT * FROM inv_items'), db.prepare('SELECT * FROM inv_sup'),
    db.prepare('SELECT item, SUM(COALESCE(val,0)) v, SUM(CASE WHEN val IS NULL THEN delta+COALESCE(cu,0) ELSE 0 END) nq FROM inv_moves GROUP BY item HAVING nq<>0')]);
  const I = {}; it.results.forEach(x => { I[x.id] = x; });
  // unpriced rows of an item that has a price since: what its value holds for them, per unit (0 when the first priced receipt valued them in a row of its own)
  const NU = {}; np.results.forEach(x => { const i = I[x.item]; if (i && i.avg !== null && i.avg !== undefined) NU[x.item] = ((Number(i.val) || 0) - (Number(x.v) || 0)) / Number(x.nq); });
  const S = {}; sp.results.forEach(x => { S[x.id] = x.name; });
  const st = parse(await kvGet(db, 'settings'), {}) || {}, G = {}; (st.catalog || []).forEach(c => { if (c && c.b) G[nrm(c.b)] = c.g || ''; });
  return { I, S, G, NU, FC: await inv2FcMap(db), clinic: st.clinic || '' };
}
// filters: item, kind (fix / heal / cover / other / hc), b, sys, d, l (item); sup, doc, by, type (move)
function inv2Filt(f) {
  f = f && typeof f === 'object' ? f : {}; const g = k => tcut(f[k], 80);
  const F = { item: g('item'), kind: g('kind'), b: nrm(g('b')), sys: nrm(g('sys')), d: g('d') ? nnum(g('d')) : '', l: g('l') ? nnum(g('l')) : '', sup: g('sup'), doc: g('doc'), by: g('by'), type: INV2_TYPES.includes(f.type) ? f.type : '' };
  F.itemOk = i => !!i && (!F.item || i.id === F.item) && (!F.kind || (F.kind === 'hc' ? (i.kind === 'heal' || i.kind === 'cover') : i.kind === F.kind)) && (!F.b || nrm(i.b) === F.b) && (!F.sys || nrm(i.sys) === F.sys) && (!F.d || nnum(i.d) === F.d) && (!F.l || nnum(i.l) === F.l);
  F.moveOk = m => (!F.type || m.type === F.type) && (!F.sup || m.sup === F.sup) && (!F.by || m.by === F.by) && (!F.doc || (m.type === 'use' && m.by === F.doc));
  return F;
}
const i2Own = m => (Number(m.delta) || 0) + (Number(m.cu) || 0); // the clinic's own units of a move, without the supplier's (consigned) ones
const i2V = (C, m) => (m.val !== null && m.val !== undefined ? Number(m.val) : i2Own(m) * inv2Fc(C.FC, C.I[m.item]));
// the same for the stock value: an unpriced row counts as the item value holds it, so a cost typed later does not move stock that has a price
const i2Nu = (C, id) => (C.NU[id] !== undefined ? C.NU[id] : inv2Fc(C.FC, C.I[id]));
const i2Sv = (C, m) => (m.val !== null && m.val !== undefined ? Number(m.val) : i2Own(m) * i2Nu(C, m.item));
const i2Est = m => (m.val === null || m.val === undefined) && i2Own(m) !== 0;
const i2Loan = m => String(m.ref || '').startsWith('loan:');
async function inv2Open(db, C, before) {
  const r = (await db.prepare(`SELECT item, SUM(delta) q, SUM(COALESCE(val,0)) v, SUM(CASE WHEN val IS NULL THEN delta+COALESCE(cu,0) ELSE 0 END) nq FROM inv_moves WHERE day<? GROUP BY item`).bind(before).all()).results, O = {};
  r.forEach(x => { O[x.item] = { q: Number(x.q) || 0, v: (Number(x.v) || 0) + (Number(x.nq) || 0) * i2Nu(C, x.item), est: !!Number(x.nq) }; });
  return O;
}
async function inv2Mv(db, C, from, to, F, types) {
  const r = (await db.prepare(`SELECT * FROM inv_moves WHERE day>=? AND day<=?${types ? ` AND type IN (${types.map(t => `'${t}'`).join(',')})` : ''} ORDER BY day, at LIMIT 30001`).bind(from, to).all()).results;
  const out = r.slice(0, 30000).filter(m => F.itemOk(C.I[m.item]) && F.moveOk(m)); out.trunc = r.length > 30000; return out;
}
/* consumption rows of a period: surgery use and, with out, the plain issues (a loan is not consumption). A patient's give-back («ret» row, e.g. of a deleted
   file) is a negative use of the doctor whose use it takes back, a restored file gives it to him again; a patient who has nothing left is not listed. */
async function i2Use(db, C, from, to, F, out) {
  const M = await inv2Mv(db, C, from, to, inv2Filt({}), out ? ['use', 'out', 'ret'] : ['use', 'ret']), RS = /بازگردانی پرونده‌ی حذف‌شده/;
  const ids = [...new Set(M.filter(m => m.type === 'ret' && m.ref).map(m => m.ref).concat(M.filter(m => m.ref && RS.test(m.note || '')).map(m => m.ref)))], open = {}, shut = {}, who = {};
  for (let i = 0; i < ids.length; i += 90) { const part = ids.slice(i, i + 90);
    (await db.prepare(`SELECT id, item, ref, delta, type, by, note FROM inv_moves WHERE type IN ('use','ret') AND ref IN (${part.map(() => '?').join(',')}) ORDER BY at, rowid`).bind(...part).all()).results.forEach(m => {
      const k = m.ref + '|' + m.item, L = open[k] || (open[k] = []), X = shut[k] || (shut[k] = []), d = Number(m.delta) || 0, rs = d < 0 && RS.test(m.note || ''), P = []; let n = Math.abs(d);
      const take = (A, j) => { const u = A[j], t = Math.min(u.n, n); u.n -= t; n -= t; if (!u.n) A.splice(j, 1); P.push({ by: u.by, n: t }); };
      if (rs) while (n > 0 && X.length) take(X, X.length - 1);
      if (d > 0) while (n > 0 && L.length) { let j = L.length - 1; if (m.type === 'use') for (let i = j; i >= 0; i--) if (L[i].by === m.by) { j = i; break; } take(L, j); }
      if (n > 0) P.push({ by: m.by, n });
      if (d < 0) P.forEach(p => L.push(Object.assign({}, p))); else if (m.type === 'ret') P.forEach(p => X.push(Object.assign({}, p)));
      if (rs || m.type === 'ret') who[m.id] = P; }); }
  const all = []; M.forEach(m => { if (i2Loan(m) || (m.type === 'ret' && !m.ref)) return; if (!who[m.id]) { all.push(m); return; }
    let n = Math.abs(Number(m.delta)), v = m.val, c = Number(m.cu) || 0; const g = Math.sign(Number(m.delta));
    who[m.id].forEach(p => { const pv = v === null || v === undefined ? null : Math.round(Number(v) * p.n / n), pc = Math.sign(c) * Math.min(Math.abs(c), p.n); all.push(Object.assign({}, m, { type: 'use', by: p.by, delta: g * p.n, val: pv, cu: pc })); n -= p.n; if (pv !== null) v -= pv; c -= pc; }); });
  const R = all.filter(m => F.itemOk(C.I[m.item]) && F.moveOk(m)), net = {}, left = {};
  R.forEach(m => { if (m.ref) { const x = net[m.ref] || (net[m.ref] = {}); x[m.item] = (x[m.item] || 0) + (Number(m.delta) || 0); } });
  Object.keys(net).forEach(p => { left[p] = Object.values(net[p]).some(Boolean); });
  const o = R.filter(m => !m.ref || left[m.ref]); o.trunc = M.trunc; return o;
}
const i2ItemOut = (C, ids) => { const o = {}; ids.forEach(id => { const i = C.I[id]; if (i && !o[id]) o[id] = { id, kind: i.kind, b: i.b, sys: i.sys, d: i.d, l: i.l, name: i.name, unit: i.unit, g: C.G[nrm(i.b)] || '' }; }); return o; };
const i2Teeth = s => (Array.isArray(s) ? s : Object.keys(s || {}).filter(k => s[k]));
function i2Planned(d) {
  const s = (d && d.s) || {}, imp = s.imp || {}, teeth = i2Teeth(imp.sel).filter(k => I2_TOOTH.test(k)), sp = {};
  (Array.isArray(imp.sp) ? imp.sp : []).forEach(r => { if (r && r.k) sp[r.k] = r; });
  let n = teeth.length; ['aox', 'ovd'].forEach(id => { i2Teeth((s[id] || {}).sel).filter(k => !I2_TOOTH.test(k) && k.includes(':')).forEach(k => { n += parseInt(k.split(':')[1], 10) || 0; }); });
  return { n, teeth, sp, g: ['ir', 'ko', 'it', 'sw', 'rt'].includes(d && d.brand) ? d.brand : '' };
}
async function i2Plans(db, ids, cols) {
  const out = {}; ids = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < ids.length; i += 300) { const part = ids.slice(i, i + 300); (await db.prepare(`SELECT ${cols} FROM plans WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results.forEach(o => { out[o.id] = o; }); }
  return out;
}
// the time of a surgery session: a paper file's session is on its real day (as its stock use, a17Keys), the others when they were saved
const i2SesAt = s => (s.arc && isDay(String(s.at || '').slice(0, 10)) ? s.at : s.savedAt || s.at || '');
// surgery sessions (their day in range) with their implants
async function i2Sessions(db, from, to) {
  const r = (await db.prepare(`SELECT id, name, data, surg, pros, total FROM plans WHERE surg IS NOT NULL AND surg<>'' AND surgAt IS NOT NULL`).all()).results, out = [];
  r.forEach(o => { const sg = parse(o.surg, null); if (!sg) return; (sg.sessions || []).forEach((s, k) => { const day = tehranDay(i2SesAt(s)); if (day >= from && day <= to) out.push({ plan: o, sg, s, k, day }); }); });
  return { rows: out, plans: r };
}
const i2RecvSup = (rc, id, day) => { const L = rc[id] || []; let s = ''; for (const x of L) { if (x.day > day) break; if (x.sup) s = x.sup; } return s; };
const R2 = {};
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
R2.buy = async (db, C, q) => {
  const M = await inv2Mv(db, C, q.from, q.to, q.F, ['in']), BS = {}, BI = {};
  const rows = M.filter(m => Number(m.delta) > 0 && !i2Loan(m)).map(m => { const v = Math.round(i2V(C, m)), n = Number(m.delta), sup = m.sup || '';
    const s = BS[sup] || (BS[sup] = { sup, name: C.S[sup] || '', lines: 0, n: 0, val: 0, inv: new Set() }); s.lines++; s.n += n; s.val += v; s.inv.add(m.inv || ('-' + m.day));
    const i = BI[m.item] || (BI[m.item] = { item: m.item, n: 0, val: 0, pn: 0, pv: 0, min: null, max: null, last: null, lastDay: '' });
    i.n += n; i.val += v; if (m.price !== null && m.price !== undefined) { const p = Number(m.price); i.pn += n; i.pv += p * n; i.min = i.min === null ? p : Math.min(i.min, p); i.max = i.max === null ? p : Math.max(i.max, p); if (m.day >= i.lastDay) { i.last = p; i.lastDay = m.day; } }
    return { day: m.day, sup, supName: C.S[sup] || '', inv: m.inv || '', item: m.item, n, price: m.price, val: v, est: i2Est(m), by: m.by || '', po: m.po || '' }; });
  return { rows, bySup: Object.values(BS).map(s => ({ sup: s.sup, name: s.name, lines: s.lines, invs: s.inv.size, n: s.n, val: s.val })), byItem: Object.values(BI).map(i => ({ item: i.item, n: i.n, val: i.val, min: i.min, max: i.max, last: i.last, avgp: i.pn ? Math.round(i.pv / i.pn) : null })), trunc: M.trunc };
};
R2.bysup = async (db, C, q) => {
  const M = await inv2Mv(db, C, q.from, q.to, q.F, ['in', 'ret']), A = {};
  M.filter(m => !i2Loan(m) && (m.type === 'in' || !m.ref)).forEach(m => { const s = m.sup || '', x = A[s] || (A[s] = { sup: s, name: C.S[s] || '', inv: new Set(), items: new Set(), lines: 0, n: 0, val: 0, retn: 0, retv: 0 }), v = Math.abs(Math.round(i2V(C, m))), n = Math.abs(Number(m.delta) || 0);
    if (m.type === 'in') { x.lines++; x.n += n; x.val += v; x.inv.add(m.inv || ('-' + m.day)); x.items.add(m.item); } else { x.retn += n; x.retv += v; } });
  return { rows: Object.values(A).map(x => ({ sup: x.sup, name: x.name, invs: x.inv.size, items: x.items.size, lines: x.lines, n: x.n, val: x.val, retn: x.retn, retv: x.retv, net: x.val - x.retv })) };
};
R2.bypat = async (db, C, q) => {
  const M = await i2Use(db, C, q.from, q.to, q.F), P = {};
  const nidOk = q.role === 'inventory' || q.role === 'accountant', pl = nidOk ? await i2Plans(db, M.map(m => m.ref), 'id, nid, data') : {};
  const rows = M.map(m => { const n = -(Number(m.delta) || 0), v = -Math.round(i2V(C, m)), x = P[m.ref] || (P[m.ref] = { ref: m.ref, name: m.refName || '', n: 0, val: 0, lines: 0 }); x.n += n; x.val += v; x.lines++;
    const r = { day: m.day, ref: m.ref || '', name: m.refName || '', item: m.item, n, cost: n ? Math.round(v / n) : 0, val: v, est: i2Est(m), doc: m.by || '', note: m.note || '' }; if (nidOk) { const o = pl[m.ref] || {}; r.nid = o.nid || ((parse(o.data, {}) || {}).h || {}).nid || ''; } return r; });
  return { rows, byPat: Object.values(P), trunc: M.trunc };
};
const i2Key = (C, id, g) => { const i = C.I[id] || {}; if (i.kind === 'other') return i.name || ''; const bs = [i.b, i.sys].filter(Boolean).join(' ');
  if (g === 'b') return i.b || ''; if (g === 'sys') return bs; return bs + ' ' + (i.kind === 'fix' ? i.d + '×' + i.l : (i.kind === 'heal' ? 'هیلینگ ' : 'کاور ') + i.d); };
R2.bybrand = async (db, C, q) => {
  const g = ['b', 'sys', 'size'].includes(q.p.g) ? q.p.g : 'b', len = i2Days(q.from, q.to) + 1, pf = addDays(-len, q.from), pt = addDays(-1, q.from);
  const [M, P] = [await i2Use(db, C, q.from, q.to, q.F, 1), await i2Use(db, C, pf, pt, q.F, 1)], A = {};
  const add = (m, cur) => { const k = i2Key(C, m.item, g), x = A[k] || (A[k] = { k, kind: (C.I[m.item] || {}).kind || '', n: 0, val: 0, pn: 0, pval: 0 }), n = -(Number(m.delta) || 0), v = -Math.round(i2V(C, m)); if (cur) { x.n += n; x.val += v; } else { x.pn += n; x.pval += v; } };
  M.forEach(m => add(m, 1)); P.forEach(m => add(m, 0));
  const tn = Object.values(A).reduce((a, x) => a + x.n, 0), tv = Object.values(A).reduce((a, x) => a + x.val, 0);
  return { rows: Object.values(A).map(x => Object.assign(x, { shq: tn ? Math.round(x.n / tn * 1000) / 10 : 0, shv: tv ? Math.round(x.val / tv * 1000) / 10 : 0, chg: x.pval ? Math.round((x.val - x.pval) / x.pval * 1000) / 10 : null })), g, prev: { from: pf, to: pt } };
};
R2.bydoc = async (db, C, q) => {
  const M = await i2Use(db, C, q.from, q.to, q.F), A = {}, D = {};
  M.forEach(m => { const doc = m.by || '', b = (C.I[m.item] || {}).b || (C.I[m.item] || {}).name || '', n = -(Number(m.delta) || 0), v = -Math.round(i2V(C, m));
    const x = A[doc + '|' + b] || (A[doc + '|' + b] = { doc, b, n: 0, val: 0 }); x.n += n; x.val += v;
    const d = D[doc] || (D[doc] = { doc, n: 0, val: 0, pats: new Set(), surg: new Set(), fix: 0 }); d.n += n; d.val += v; d.pats.add(m.ref); d.surg.add(m.ref + '|' + m.day); if ((C.I[m.item] || {}).kind === 'fix') d.fix += n; });
  return { rows: Object.values(A), byDoc: Object.values(D).map(d => ({ doc: d.doc, n: d.n, val: d.val, fix: d.fix, pats: d.pats.size, surg: d.surg.size })) };
};
R2.monthly = async (db, C, q) => {
  const M = await i2Use(db, C, q.from, q.to, q.F, 1), A = {};
  M.forEach(m => { const g = inv2Grp(C.I[m.item]), k = m.day + '|' + g, x = A[k] || (A[k] = { day: m.day, grp: g, n: 0, val: 0 }); x.n += -(Number(m.delta) || 0); x.val += -Math.round(i2V(C, m)); });
  return { rows: Object.values(A) };
};
async function i2LastIn(db) { const L = {}; (await db.prepare(`SELECT item, day, sup, price FROM inv_moves WHERE type='in' AND delta>0 AND COALESCE(ref,'') NOT LIKE 'loan:%' ORDER BY day, at`).all()).results.forEach(m => { L[m.item] = { day: m.day, sup: m.sup || '', price: m.price }; }); return L; }
R2.suggest = async (db, C, q) => {
  const N = i2Num(q.p.n, 90, 7, 730), cov = i2Num(q.p.cover, 60, 7, 365), td = tehranDay(), since = addDays(-N + 1, td), U = {}, L = await i2LastIn(db);
  (await db.prepare(`SELECT item, -SUM(delta) n FROM inv_moves WHERE ${INV_USED} AND day>=? AND day<=? GROUP BY item`).bind(since, td).all()).results.forEach(x => { U[x.item] = Math.max(0, Number(x.n) || 0); });
  const rows = Object.values(C.I).filter(i => i.act && q.F.itemOk(i)).map(i => { const qty = Number(i.qty) || 0, used = U[i.id] || 0, daily = used / N, min = Number(i.min) || 0, target = Math.max(Math.ceil(cov * daily), min), sug = target - qty, l = L[i.id] || {};
    const up = l.price !== null && l.price !== undefined ? Number(l.price) : (i.avg !== null && i.avg !== undefined ? Math.round(i.avg) : inv2Fc(C.FC, i));
    return { item: i.id, qty, used, daily: Math.round(daily * 100) / 100, cover: daily ? Math.round(qty / daily) : null, min, target, sug: sug > 0 ? sug : 0, sup: l.sup || '', supName: C.S[l.sup] || '', price: up, cost: sug > 0 ? sug * up : 0 }; })
    .filter(x => x.sug > 0);
  return { rows, n: N, cover: cov };
};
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
R2.recon = async (db, C, q) => {
  const { rows: SS, plans } = await i2Sessions(db, q.from, q.to), K = {};
  const M = (await db.prepare(`SELECT * FROM inv_moves WHERE (type='use' OR (type='ret' AND COALESCE(ref,'')<>'')) AND (day>=? OR ref IN (${INV_BACK})) ORDER BY at, rowid LIMIT 30000`).bind(q.from, q.from).all()).results;
  Object.values(C.I).forEach(i => { K[i.k] = i.id; });
  const E = {}, A = {}, out = [], key = (p, t, c) => p + '|' + t + '|' + c, tOf = t => (String(t || '').match(/(UR|UL|LR|LL)[1-8]/) || [''])[0]; let checked = 0;
  /* what each session took from the store, as its stock rows are written (m43bBag; a paper file: a17Keys); a tooth can have several units (re-implant, second fixture) */
  SS.forEach(({ plan, s, day }) => (s.arc ? Object.values(a17Keys({ sessions: [s] })).map(w => [{ kind: w.kind, b: w.b, sys: w.sys, d: w.d, l: w.l }, 1, w.k]) : m43bBag(s)).forEach(([sp, n, t]) => { const c = sp.kind === 'fix' ? 'f' : 'h', k = key(plan.id, tOf(t), c);
    for (let i = 0; i < n; i++) { (E[k] = E[k] || []).push({ plan: plan.id, name: plan.name, t, c, day, by: s.by || '', k: invSpec(sp).k, spec: Object.assign({}, sp, { sys: sp.sys || '' }) }); checked++; } }));
  /* fa1 F: give-backs are netted before the check (invNet, inventory/016) — a positive 'use' row (session edit m42d / manager correction m43b) or a
     patient's 'ret' row takes off the use it cancels, also when it comes after the period or the use is before it. The fixture a manager correction took from the store has
     no tooth in its note: it belongs to the session it names and answers a «miss» of that patient and item, one per unit. */
  const Z = {}, PM = {}, SG = {}; let moves = 0;
  plans.forEach(p => { PM[p.id] = p; });
  const ses = ref => (ref in SG ? SG[ref] : (SG[ref] = PM[ref] ? (((parse(PM[ref].surg, null) || {}).sessions) || []) : null));
  invNet(M.filter(m => { const i = C.I[m.item]; return i && ['fix', 'heal', 'cover'].includes(i.kind); }), m => C.I[m.item].k, tOf, ses).forEach(u => { const m = u.m, c = C.I[m.item].kind === 'fix' ? 'f' : 'h';
    if (u.fx && !tOf(m.note)) { const s = (ses(m.ref) || [])[u.fx - 1], sd = s ? tehranDay(i2SesAt(s)) : m.day; if (sd < q.from || sd > q.to) return; moves += u.n; const z = Z[m.ref + '|' + c] = Z[m.ref + '|' + c] || []; for (let i = 0; i < u.n; i++) z.push(m); return; }
    if (m.day < q.from || m.day > q.to) return; moves += u.n; const k = key(m.ref, u.tooth, c); A[k] = A[k] || []; for (let i = 0; i < u.n; i++) A[k].push(m); });
  Object.keys(E).forEach(k => { const a = A[k] || []; /* the same item first, what is left is a «diff» or a «miss» */
    E[k].filter(e => !q.F.doc || e.by === q.F.doc).filter(e => { const j = a.findIndex(m => C.I[m.item].k === e.k); if (j >= 0) a.splice(j, 1); return j < 0; }).forEach(e => {
    if (!a.length) { const z = Z[e.plan + '|' + e.c] || [], j = z.findIndex(m => C.I[m.item].k === e.k); if (j >= 0) z.splice(j, 1); else out.push({ st: 'miss', day: e.day, ref: e.plan, name: e.name, tooth: e.t, exp: e.spec, item: '', doc: e.by }); }
    else out.push({ st: 'diff', day: e.day, ref: e.plan, name: e.name, tooth: e.t, exp: e.spec, item: a.shift().item, doc: e.by }); }); });
  Object.keys(Z).forEach(k => Z[k].forEach(m => { if (q.F.doc && m.by !== q.F.doc) return; out.push({ st: 'extra', day: m.day, ref: m.ref || '', name: m.refName || '', tooth: '', exp: null, item: m.item, doc: m.by || '' }); }));
  Object.keys(A).forEach(k => A[k].forEach(m => { if (q.F.doc && m.by !== q.F.doc) return; out.push({ st: 'extra', day: m.day, ref: m.ref || '', name: m.refName || '', tooth: tOf(m.note), exp: null, item: m.item, doc: m.by || '' }); }));
  return { rows: out.sort((a, b) => a.day.localeCompare(b.day)), checked, moves };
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
R2.abc = async (db, C, q) => {
  const M = await i2Use(db, C, q.from, q.to, q.F, 1), A = {};
  M.forEach(m => { const x = A[m.item] || (A[m.item] = { item: m.item, n: 0, val: 0 }); x.n += -(Number(m.delta) || 0); x.val += -Math.round(i2V(C, m)); });
  const R = Object.values(A).filter(x => x.val > 0 || x.n > 0).sort((a, b) => b.val - a.val || b.n - a.n), T = R.reduce((a, x) => a + x.val, 0); let cum = 0;
  return { rows: R.map((x, i) => { const prev = cum; cum += x.val; return Object.assign(x, { rank: i + 1, sh: T ? Math.round(x.val / T * 1000) / 10 : 0, cum: T ? Math.round(cum / T * 1000) / 10 : 0, cls: !T ? 'C' : prev / T < 0.8 ? 'A' : prev / T < 0.95 ? 'B' : 'C' }); }), total: T };
};
/* addendum reports 21–31 */
R2.fail = async (db, C, q) => {
  const { rows: SS, plans } = await i2Sessions(db, q.from, q.to), K = {}, rc = {};
  Object.values(C.I).forEach(i => { K[i.k] = i.id; });
  (await db.prepare(`SELECT item, day, sup FROM inv_moves WHERE type='in' AND delta>0 ORDER BY day, at`).all()).results.forEach(m => { (rc[m.item] = rc[m.item] || []).push(m); });
  const PS = {}; plans.forEach(o => { PS[o.id] = o; });
  const FL = {}; plans.forEach(o => { const pr = parse(o.pros, null); if (!pr) return; [].concat(pr.fails || [], pr.fail ? [pr.fail] : []).forEach(f => { (f.teeth || []).forEach(t => { (FL[o.id + '|' + t] = FL[o.id + '|' + t] || []).push(f.at); }); }); });
  const rows = [];
  SS.forEach(({ plan, sg, s, k, day }) => Object.keys(s.imp || {}).forEach(t => { const m = s.imp[t] || {}; if (!(m.b && m.d && m.l)) return;
    const spec = { kind: 'fix', b: m.b, sys: m.sys || '', d: m.d, l: m.l }, id = K[invSpec(spec).k] || '', at = i2SesAt(s);
    const nx = (sg.sessions || []).slice(k + 1).find(x => (x.imp || {})[t]), nextAt = (nx && i2SesAt(nx)) || '9999';
    const fa = (FL[plan.id + '|' + t] || []).filter(x => x > at && x < nextAt).sort()[0] || '';
    const r = { day, ref: plan.id, name: plan.name, tooth: t, item: id, b: m.b, sys: m.sys || '', d: m.d, l: m.l, g: m.g || C.G[nrm(m.b)] || '', doc: s.by || '', sup: id ? i2RecvSup(rc, id, day) : '', failed: fa ? 1 : 0, fday: fa ? tehranDay(fa) : '', ttf: fa ? i2Days(day, tehranDay(fa)) : null };
    r.supName = C.S[r.sup] || ''; if (q.F.doc && r.doc !== q.F.doc) return; if (q.F.b && nrm(r.b) !== q.F.b) return; if (q.F.sup && r.sup !== q.F.sup) return; rows.push(r); }));
  const n = rows.length, f = rows.filter(r => r.failed).length;
  return { rows, placed: n, failed: f, rate: n ? Math.round(f / n * 1000) / 10 : 0 };
};
R2.margin = async (db, C, q) => {
  const M = await i2Use(db, C, q.from, q.to, q.F), A = {};
  M.forEach(m => { if (!m.ref) return; const x = A[m.ref] || (A[m.ref] = { ref: m.ref, name: m.refName || '', day: m.day, doc: m.by || '', cost: 0, n: 0, fix: 0, est: false }); x.cost += -Math.round(i2V(C, m)); x.n += -(Number(m.delta) || 0); if ((C.I[m.item] || {}).kind === 'fix') x.fix += -(Number(m.delta) || 0); if (i2Est(m)) x.est = true; });
  const P = await i2Plans(db, Object.keys(A), 'id, data, surg, total'), rev = !!INV2_REV[q.role];
  const rows = Object.values(A).map(x => { const o = P[x.ref] || {}, d = parse(o.data, {}) || {}, sg = parse(o.surg, {}) || {};
    x.bg = ['ir', 'ko', 'it', 'sw', 'rt'].includes(sg.brand) ? sg.brand : (['ir', 'ko', 'it', 'sw', 'rt'].includes(d.brand) ? d.brand : '');
    if (rev) { x.rev = sg.finished && Number(sg.actual) > 0 ? Number(sg.actual) : (Number(o.total) || 0); x.margin = x.rev - x.cost; x.pct = x.rev ? Math.round(x.margin / x.rev * 1000) / 10 : null; }
    return x; });
  return { rows, rev };
};
R2.fore = async (db, C, q) => {
  const N = i2Num(q.p.n, 30, 1, 180), td = tehranDay(), to = addDays(N, td);
  const AP = (await db.prepare(`SELECT id, plan, name, day, time, kind, doc FROM appts WHERE st='set' AND kind IN ('surg','tooth','soft') AND day>=? AND day<=? ORDER BY day, time`).bind(td, to).all()).results;
  const P = await i2Plans(db, AP.map(a => a.plan), 'id, name, data, surg'), seen = new Set(), need = {}, list = [];
  // a size recorded in the plan (brand + diameter + length; system only when written) → those items; otherwise the plan's brand group
  const spKey = sp => 'k:' + [nrm(sp.b), nrm(sp.sys || ''), nnum(sp.d), nnum(sp.l)].join('|');
  const match = (i, sp) => i.kind === 'fix' && nrm(i.b) === nrm(sp.b) && (!sp.sys || nrm(i.sys) === nrm(sp.sys)) && nnum(i.d) === nnum(sp.d) && nnum(i.l) === nnum(sp.l);
  const fixes = Object.values(C.I).filter(i => i.kind === 'fix'), SP = {};
  const stockOf = key => key.startsWith('k:') ? fixes.filter(i => match(i, SP[key])).reduce((a, i) => a + Math.max(0, Number(i.qty) || 0), 0) : fixes.filter(i => (C.G[nrm(i.b)] || '') === key.slice(2)).reduce((a, i) => a + Math.max(0, Number(i.qty) || 0), 0);
  AP.forEach(a => { const o = P[a.plan]; if (!o || seen.has(a.plan)) return; seen.add(a.plan); const d = parse(o.data, {}) || {}, pl = i2Planned(d), sg = parse(o.surg, {}) || {}, done = new Set();
    (sg.sessions || []).forEach(s => Object.entries(s.imp || {}).forEach(([t, m]) => { if (m && m.rs === 'fail' && !Number(m.rep)) done.delete(t); else done.add(t); })); /* removed and not placed again = still to place */
    const req = {}; let left = pl.n - done.size;
    pl.teeth.filter(t => !done.has(t)).forEach(t => { const sp = pl.sp[t]; if (sp && sp.b && sp.d && sp.l) { const k = spKey(sp); SP[k] = { b: sp.b, sys: sp.sys || '', d: sp.d, l: sp.l }; req[k] = (req[k] || 0) + 1; left--; } });
    if (left > 0) { const k = 'g:' + (pl.g || '?'); req[k] = (req[k] || 0) + left; }
    if (!Object.keys(req).length) return;
    list.push({ day: a.day, time: a.time || '', plan: a.plan, name: a.name || o.name, doc: a.doc || '', n: Object.values(req).reduce((x, y) => x + y, 0), req });
    Object.keys(req).forEach(k => { const x = need[k] || (need[k] = { key: k, need: 0, first: a.day, risk: '', appts: 0, spec: k.startsWith('k:') ? SP[k] : null, g: k.startsWith('k:') ? (C.G[nrm(SP[k].b)] || '') : k.slice(2) }); x.need += req[k]; x.appts++; }); });
  // exact sizes take their own items first; the group need is checked against the group stock left after them
  const used = {}; Object.values(need).filter(x => x.spec).forEach(x => { used[x.g] = (used[x.g] || 0) + Math.min(x.need, stockOf(x.key)); });
  const rows = Object.values(need).map(x => { const st = x.spec ? stockOf(x.key) : Math.max(0, stockOf(x.key) - (used[x.g] || 0)); let cum = 0;
    for (const a of list) { if (!a.req[x.key]) continue; cum += a.req[x.key]; if (cum > st) { x.risk = a.day; break; } }
    return Object.assign(x, { stock: st, after: st - x.need, short: x.need > st ? x.need - st : 0 }); });
  return { rows, appts: list.map(a => Object.assign({}, a, { req: undefined })), n: N, to };
};
R2.pva = async (db, C, q) => {
  const { rows: SS } = await i2Sessions(db, q.from, q.to), BY = {}, SG = {};
  SS.forEach(r => { SG[r.plan.id] = r.sg.sessions || []; const x = BY[r.plan.id] || (BY[r.plan.id] = { plan: r.plan, sg: r.sg, day: r.day, doc: r.s.by || '' }); if (r.day >= x.day) { x.day = r.day; x.doc = r.s.by || x.doc; } });
  const ids = Object.keys(BY), U = {};
  for (let i = 0; i < ids.length; i += 300) { const part = ids.slice(i, i + 300); (await db.prepare(`SELECT * FROM inv_moves WHERE type IN ('use','ret') AND ref IN (${part.map(() => '?').join(',')}) ORDER BY at, rowid`).bind(...part).all()).results.forEach(m => { (U[m.ref] = U[m.ref] || []).push(m); }); }
  const rows = ids.map(id => { const x = BY[id], d = parse(x.plan.data, {}) || {}, pl = i2Planned(d), /* give-backs netted (invNet), also one after the period: a fixture that was corrected away is not «used»; the one a correction took is on the day of the session it names */
      fx = invNet((U[id] || []).filter(m => (C.I[m.item] || {}).kind === 'fix'), m => C.I[m.item].k, t => (t.match(/(UR|UL|LR|LL)[1-8]/) || [''])[0], ref => SG[ref] || null)
        .filter(u => { const s = u.fx ? SG[id][u.fx - 1] : null; return (s ? tehranDay(i2SesAt(s)) : u.m.day) <= q.to; }), un = fx.reduce((a, u) => a + u.n, 0);
    const ug = [...new Set(fx.map(u => C.G[nrm(C.I[u.m.item].b)] || ''))].filter(Boolean), mis = [];
    if (pl.n !== un) mis.push('count'); if (pl.g && ug.some(g => g !== pl.g)) mis.push('brand');
    fx.forEach(u => { const t = u.tooth, sp = pl.sp[t], i = C.I[u.m.item]; if (sp && sp.d && sp.l && i && (nnum(sp.d) !== nnum(i.d) || nnum(sp.l) !== nnum(i.l))) mis.push('size:' + t); });
    return { ref: id, name: x.plan.name || '', day: x.day, doc: x.doc, pn: pl.n, pg: pl.g, un, ug, items: fx.flatMap(u => Array(u.n).fill(u.m.item)), mis: [...new Set(mis)] }; }).filter(r => !q.F.doc || r.doc === q.F.doc);
  return { rows };
};
async function i2Kpi(db, C, from, to, F) {
  const O = await inv2Open(db, C, from), E = await inv2Open(db, C, addDays(1, to)), M = (await i2Use(db, C, from, to, F, 1)).concat(await inv2Mv(db, C, from, to, F, ['waste'])), days = i2Days(from, to) + 1;
  const ok = id => F.itemOk(C.I[id]), sum = (X, f) => Object.keys(X).filter(ok).reduce((a, id) => a + f(X[id]), 0);
  const ov = sum(O, x => x.v), cv = sum(E, x => x.v); let cogs = 0; const cons = new Set();
  M.forEach(m => { cogs += -i2Sv(C, m); if (m.type !== 'waste') cons.add(m.item); });
  const avgInv = (ov + cv) / 2, turn = avgInv > 0 ? Math.round(cogs / avgInv * 100) / 100 : null, doh = cogs > 0 ? Math.round(avgInv / (cogs / days) * 10) / 10 : null;
  // stock-out: running end-of-day balance per tracked item (min set or ever received)
  const D = {}; (await db.prepare(`SELECT item, day, SUM(delta) d FROM inv_moves WHERE day>=? AND day<=? GROUP BY item, day`).bind(from, to).all()).results.forEach(x => { (D[x.item] = D[x.item] || {})[x.day] = Number(x.d) || 0; });
  const recv = new Set((await db.prepare(`SELECT DISTINCT item FROM inv_moves WHERE type='in' AND day<=?`).bind(to).all()).results.map(x => x.item));
  const early = new Set((await db.prepare(`SELECT DISTINCT item FROM inv_moves WHERE type='in' AND day<?`).bind(from).all()).results.map(x => x.item));
  const per = []; let ev = 0, sd = 0;
  // a day counts as stock-out only once the item has been in stock (opening balance, an earlier receipt, or a positive balance in the period)
  Object.values(C.I).filter(i => ok(i.id) && (i.act || D[i.id]) && (Number(i.min) > 0 || recv.has(i.id))).forEach(i => { let b = (O[i.id] || {}).q || 0, e = 0, n = 0, prev = b, live = b > 0 || early.has(i.id);
    for (let k = 0, day = from; k < days; k++, day = addDays(1, day)) { b += (D[i.id] || {})[day] || 0; if (b > 0) live = true; if (live && b <= 0) { n++; if (prev > 0) e++; } prev = b; }
    if (n || e) per.push({ item: i.id, days: n, events: e }); ev += e; sd += n; });
  const cs = (await db.prepare('SELECT lines FROM inv_cnt WHERE day>=? AND day<=?').bind(from, to).all()).results; let cl = 0, cz = 0;
  cs.forEach(s => (parse(s.lines, []) || []).forEach(l => { if (!ok(l.item)) return; cl++; if (l.cnt === l.sys) cz++; }));
  const slow = Object.keys(E).filter(id => ok(id) && E[id].q > 0 && !cons.has(id)).reduce((a, id) => a + E[id].v, 0);
  return { from, to, open: Math.round(ov), close: Math.round(cv), cogs: Math.round(cogs), turn, doh, events: ev, soDays: sd, counted: cl, exact: cz, acc: cl ? Math.round(cz / cl * 1000) / 10 : null, tied: Math.round(cv), slow: Math.round(slow), per };
}
R2.kpi = async (db, C, q) => { const len = i2Days(q.from, q.to) + 1; const cur = await i2Kpi(db, C, q.from, q.to, q.F), prev = await i2Kpi(db, C, addDays(-len, q.from), addDays(-1, q.from), q.F); return { cur, prev, rows: cur.per }; };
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
R2.price = async (db, C, q) => {
  const M = (await inv2Mv(db, C, q.from, q.to, q.F, ['in'])).filter(m => m.price !== null && m.price !== undefined && Number(m.delta) > 0), A = {}, S = {};
  M.forEach(m => { const p = Number(m.price), n = Number(m.delta), x = A[m.item] || (A[m.item] = { item: m.item, first: p, fday: m.day, last: p, lday: m.day, min: p, max: p, qn: 0, qv: 0, lines: 0 });
    x.last = p; x.lday = m.day; x.min = Math.min(x.min, p); x.max = Math.max(x.max, p); x.qn += n; x.qv += n * p; x.lines++;
    const k = m.item + '|' + (m.sup || ''), s = S[k] || (S[k] = { item: m.item, sup: m.sup || '', supName: C.S[m.sup] || '', min: p, max: p, last: p, qn: 0, qv: 0, lines: 0 }); s.min = Math.min(s.min, p); s.max = Math.max(s.max, p); s.last = p; s.qn += n; s.qv += n * p; s.lines++; });
  const rows = Object.values(A).map(x => ({ item: x.item, first: x.first, fday: x.fday, last: x.last, lday: x.lday, min: x.min, max: x.max, avg: Math.round(x.qv / x.qn), n: x.qn, lines: x.lines, chg: x.first ? Math.round((x.last - x.first) / x.first * 1000) / 10 : null }));
  const bySup = Object.values(S).map(s => { const best = Math.min(...Object.values(S).filter(z => z.item === s.item).map(z => z.qv / z.qn)); return { item: s.item, sup: s.sup, supName: s.supName, min: s.min, max: s.max, last: s.last, avg: Math.round(s.qv / s.qn), n: s.qn, lines: s.lines, best: Math.round(s.qv / s.qn) === Math.round(best) ? 1 : 0 }; });
  return { rows, bySup };
};
R2.so = async (db, C, q) => {
  const M = (await i2Use(db, C, q.from, q.to, q.F)).filter(m => Number(m.delta) < 0 && Number(m.qty) <= 0);
  return { rows: M.map(m => ({ day: m.day, at: m.at, ref: m.ref || '', name: m.refName || '', item: m.item, doc: m.by || '', qty: Number(m.qty) || 0, note: m.note || '' })) };
};
R2.pers = async (db, C, q) => {
  const M = await i2Use(db, C, q.from, q.to, q.F), S = {};
  M.forEach(m => { const k = (m.ref || '') + '|' + m.day, x = S[k] || (S[k] = { doc: m.by || '', g: {} }), g = inv2Grp(C.I[m.item]); x.g[g] = (x.g[g] || 0) - (Number(m.delta) || 0); });
  const D = {}; Object.values(S).forEach(s => { (D[s.doc] = D[s.doc] || []).push(s); });
  const rows = []; Object.keys(D).forEach(doc => { const L = D[doc], gs = new Set(); L.forEach(s => Object.keys(s.g).forEach(g => gs.add(g)));
    INV2_GRP.filter(g => gs.has(g)).forEach(g => { const v = L.map(s => s.g[g] || 0), tot = v.reduce((a, b) => a + b, 0); rows.push({ doc, grp: g, surg: L.length, tot, avg: Math.round(tot / L.length * 100) / 100, min: Math.min(...v), max: Math.max(...v) }); }); });
  return { rows };
};
R2.bud = async (db, C, q) => {
  const months = (Array.isArray(q.p.months) ? q.p.months : []).slice(0, 36).filter(m => m && /^\d{4}-\d{2}$/.test(String(m.k)) && isDay(m.from) && isDay(m.to));
  if (!months.length) return { ok: false, error: 'ماه‌ها مشخص نیست.' };
  const B = {}; (await db.prepare(`SELECT * FROM inv_budget WHERE month IN (${months.map(() => '?').join(',')})`).bind(...months.map(m => m.k)).all()).results.forEach(b => { B[b.month + '|' + b.grp] = Number(b.amount) || 0; });
  const rows = [];
  for (const m of months) { const M = await inv2Mv(db, C, m.from, m.to, q.F, ['in']), A = {}; M.filter(x => !i2Loan(x)).forEach(x => { const g = inv2Grp(C.I[x.item]); A[g] = (A[g] || 0) + Math.round(i2V(C, x)); });
    INV2_GRP.forEach(g => { const b = B[m.k + '|' + g] || 0, a = A[g] || 0; if (b || a) rows.push({ month: m.k, grp: g, bud: b, act: a, var: a - b, pct: b ? Math.round(a / b * 1000) / 10 : null }); }); }
  return { rows };
};
async function i2PoData(db, from, to) {
  const P = await inv2PoReal(db, (await db.prepare(`SELECT * FROM inv_po WHERE day>=? AND day<=? OR st IN ('open','partial') OR (${INV2_PO_SHORT}) ORDER BY no`).bind(from, to).all()).results), ids = P.map(p => p.id), L = {}, MV = {};
  for (let i = 0; i < ids.length; i += 300) { const part = ids.slice(i, i + 300), ph = part.map(() => '?').join(',');
    (await db.prepare(`SELECT * FROM inv_po_line WHERE po IN (${ph}) ORDER BY rowid`).bind(...part).all()).results.forEach(l => { (L[l.po] = L[l.po] || []).push(l); });
    (await db.prepare(`SELECT * FROM inv_moves WHERE type='in' AND po IN (${ph}) ORDER BY day, at`).bind(...part).all()).results.forEach(m => { (MV[m.po] = MV[m.po] || []).push(m); }); }
  for (const k in L) { L[k].forEach(l => { l.got = (MV[k] || []).reduce((a, m) => a + (m.item === l.item ? Number(m.delta) : 0), 0); }); poLinesGot(L[k]); }
  return { P, L, MV };
}
R2.po = async (db, C, q) => {
  const { P, L, MV } = await i2PoData(db, q.from, q.to), td = tehranDay();
  const rows = P.filter(p => !q.F.sup || p.sup === q.F.sup).map(p => { const ord = (L[p.id] || []).reduce((a, l) => a + l.qty, 0), got = (MV[p.id] || []).reduce((a, m) => a + Number(m.delta), 0), val = (L[p.id] || []).reduce((a, l) => a + l.qty * (l.price || 0), 0);
    const open = p.st === 'open' || p.st === 'partial'; return { id: p.id, no: p.no, day: p.day, due: p.due || '', sup: p.sup, supName: C.S[p.sup] || '', st: p.st, lines: (L[p.id] || []).length, ord, got, left: (L[p.id] || []).reduce((a, l) => a + Math.max(0, l.qty - l.got), 0), val, late: open && p.due && p.due < td ? i2Days(p.due, td) : 0, note: p.note || '', by: p.by || '' }; });
  return { rows };
};
R2.po3 = async (db, C, q) => {
  const { P, L, MV } = await i2PoData(db, q.from, q.to), rows = [];
  P.filter(p => p.st !== 'cancel' && (!q.F.sup || p.sup === q.F.sup)).forEach(p => (L[p.id] || []).forEach(l => { if (!q.F.itemOk(C.I[l.item])) return; const ms = (MV[p.id] || []).filter(m => m.item === l.item), got = l.got;
    const pm = ms.filter(m => m.price !== null && m.price !== undefined), pn = pm.reduce((a, m) => a + Number(m.delta), 0), ip = pn ? Math.round(pm.reduce((a, m) => a + Number(m.delta) * Number(m.price), 0) / pn) : null;
    const st = []; if (got < l.qty) st.push('short'); if (got > l.qty) st.push('over'); if (ip !== null && l.price && ip !== l.price) st.push('price');
    rows.push({ po: p.id, no: p.no, day: p.day, sup: p.sup, supName: C.S[p.sup] || '', item: l.item, qty: l.qty, price: l.price, got, ip, dq: got - l.qty, dp: ip !== null && l.price ? ip - l.price : null, invs: [...new Set(ms.map(m => m.inv).filter(Boolean))].join('، '), st: st.length ? st : ['ok'], pst: p.st }); }));
  return { rows };
};
R2.lead = async (db, C, q) => {
  const { P, MV } = await i2PoData(db, q.from, q.to), A = {}, ev = [];
  P.filter(p => p.day >= q.from && p.day <= q.to && (!q.F.sup || p.sup === q.F.sup)).forEach(p => { const days = [...new Set((MV[p.id] || []).map(m => m.day))];
    days.forEach(d => { const lt = i2Days(p.day, d), on = !p.due || d <= p.due ? 1 : 0, x = A[p.sup] || (A[p.sup] = { sup: p.sup, name: C.S[p.sup] || '', n: 0, sum: 0, min: null, max: null, on: 0, pos: new Set() });
      x.n++; x.sum += lt; x.min = x.min === null ? lt : Math.min(x.min, lt); x.max = x.max === null ? lt : Math.max(x.max, lt); x.on += on; x.pos.add(p.id); ev.push({ no: p.no, sup: p.sup, supName: C.S[p.sup] || '', day: p.day, due: p.due || '', recv: d, lt, on }); }); });
  return { rows: Object.values(A).map(x => ({ sup: x.sup, name: x.name, pos: x.pos.size, n: x.n, avg: Math.round(x.sum / x.n * 10) / 10, min: x.min, max: x.max, on: x.on, rate: Math.round(x.on / x.n * 1000) / 10 })), ev };
};
async function invReport(db, req, role) {
  const kind = INV2_KINDS.includes(req.kind) ? req.kind : ''; if (!kind) return { ok: false, error: 'نوع گزارش نامعتبر است.' };
  const td = tehranDay(), to = isDay(req.to) ? req.to : td; let from = isDay(req.from) ? req.from : addDays(-29, td);
  if (['asof', 'stock', 'low', 'suggest', 'stale', 'age', 'fore'].includes(kind) && from > to) from = to; // these use only «تا» (or today)
  if (from > to) return { ok: false, error: 'تاریخ «از» بعد از «تا» است.' }; if (i2Days(from, to) > 1830) return { ok: false, error: 'بازه‌ی گزارش حداکثر پنج سال است.' };
  const C = await inv2Ctx(db), F = inv2Filt(req.f), q = { from, to, F, role, p: req.p && typeof req.p === 'object' ? req.p : {} };
  const r = await R2[kind](db, C, q); if (r && r.ok === false) return r;
  const ids = new Set(); const walk = a => (a || []).forEach(x => { if (x && x.item) ids.add(x.item); if (x && Array.isArray(x.items)) x.items.forEach(i => ids.add(i)); });
  Object.keys(r).forEach(k => { if (Array.isArray(r[k])) walk(r[k]); }); if (r.cur) walk(r.cur.per);
  return Object.assign({ ok: true, kind, from, to, today: td, items: i2ItemOut(C, [...ids]), sups: C.S }, r);
}
