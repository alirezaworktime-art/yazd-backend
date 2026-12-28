/* inventory reports about use: per patient, brand and doctor, reconciliation with sessions, margin, KPIs */
/* what each patient took: with the surgery session (doc: the surgeon) and what the storekeeper issued for him (out 1, doc: the storekeeper) */
INVENTORY_REPORTS.bypat = async (db, C, q) => {
  const M = await loadConsumptionMoves(db, C, q.from, q.to, q.F, 'pat'), P = {};
  const nidOk = q.role === 'inventory' || q.role === 'accountant', pl = nidOk ? await loadPlansByIds(db, M.map(m => m.ref), 'id, nid, data') : {};
  const rows = M.map(m => { const n = -(Number(m.delta) || 0), v = -Math.round(getStockMoveValue(C, m)), x = P[m.ref] || (P[m.ref] = { ref: m.ref, name: m.refName || '', n: 0, val: 0, lines: 0 }); x.n += n; x.val += v; x.lines++;
    const r = { day: m.day, ref: m.ref || '', name: m.refName || '', item: m.item, n, cost: n ? Math.round(v / n) : 0, val: v, est: isMoveValueEstimated(m), doc: m.by || '', note: m.note || '', out: m.type === 'out' ? 1 : 0 }; if (nidOk) { const o = pl[m.ref] || {}; r.nid = o.nid || ((parseJsonOr(o.data, {}) || {}).h || {}).nid || ''; } return r; });
  return { rows, byPat: Object.values(P), trunc: M.trunc };
};
const getStockGroupLabel = (C, id, g) => { const i = C.I[id] || {}; if (i.kind === 'other') return i.name || ''; const bs = [i.b, i.sys].filter(Boolean).join(' ');
  if (g === 'b') return i.b || ''; if (g === 'sys') return bs; return bs + ' ' + (i.kind === 'fix' ? i.d + '×' + i.l : (i.kind === 'heal' ? 'هیلینگ ' : 'کاور ') + i.d); };
INVENTORY_REPORTS.bybrand = async (db, C, q) => {
  const g = ['b', 'sys', 'size'].includes(q.p.g) ? q.p.g : 'b', len = countDaysBetweenDates(q.from, q.to) + 1, pf = addDays(-len, q.from), pt = addDays(-1, q.from);
  const [M, P] = [await loadConsumptionMoves(db, C, q.from, q.to, q.F, 1), await loadConsumptionMoves(db, C, pf, pt, q.F, 1)], A = {};
  const add = (m, cur) => { const k = getStockGroupLabel(C, m.item, g), x = A[k] || (A[k] = { k, kind: (C.I[m.item] || {}).kind || '', n: 0, val: 0, pn: 0, pval: 0 }), n = -(Number(m.delta) || 0), v = -Math.round(getStockMoveValue(C, m)); if (cur) { x.n += n; x.val += v; } else { x.pn += n; x.pval += v; } };
  M.forEach(m => add(m, 1)); P.forEach(m => add(m, 0));
  const tn = Object.values(A).reduce((a, x) => a + x.n, 0), tv = Object.values(A).reduce((a, x) => a + x.val, 0);
  return { rows: Object.values(A).map(x => Object.assign(x, { shq: tn ? Math.round(x.n / tn * 1000) / 10 : 0, shv: tv ? Math.round(x.val / tv * 1000) / 10 : 0, chg: x.pval ? Math.round((x.val - x.pval) / x.pval * 1000) / 10 : null })), g, prev: { from: pf, to: pt } };
};
INVENTORY_REPORTS.bydoc = async (db, C, q) => {
  const M = await loadConsumptionMoves(db, C, q.from, q.to, q.F), A = {}, D = {};
  M.forEach(m => { const doc = m.by || '', b = (C.I[m.item] || {}).b || (C.I[m.item] || {}).name || '', n = -(Number(m.delta) || 0), v = -Math.round(getStockMoveValue(C, m));
    const x = A[doc + '|' + b] || (A[doc + '|' + b] = { doc, b, n: 0, val: 0 }); x.n += n; x.val += v;
    const d = D[doc] || (D[doc] = { doc, n: 0, val: 0, pats: new Set(), surg: new Set(), fix: 0 }); d.n += n; d.val += v; d.pats.add(m.ref); d.surg.add(m.ref + '|' + m.day); if ((C.I[m.item] || {}).kind === 'fix') d.fix += n; });
  return { rows: Object.values(A), byDoc: Object.values(D).map(d => ({ doc: d.doc, n: d.n, val: d.val, fix: d.fix, pats: d.pats.size, surg: d.surg.size })) };
};
INVENTORY_REPORTS.monthly = async (db, C, q) => {
  const M = await loadConsumptionMoves(db, C, q.from, q.to, q.F, 1), A = {};
  M.forEach(m => { const g = getStockBudgetGroup(C.I[m.item]), k = m.day + '|' + g, x = A[k] || (A[k] = { day: m.day, grp: g, n: 0, val: 0 }); x.n += -(Number(m.delta) || 0); x.val += -Math.round(getStockMoveValue(C, m)); });
  return { rows: Object.values(A) };
};
INVENTORY_REPORTS.recon = async (db, C, q) => {
  const { rows: SS, plans } = await loadSurgerySessionsInRange(db, q.from, q.to);
  const M = (await db.prepare(`SELECT * FROM inv_moves WHERE (type='use' OR (type='ret' AND COALESCE(ref,'')<>'')) AND (day>=? OR ref IN (${INV_BACK})) ORDER BY at, rowid LIMIT 30000`).bind(q.from, q.from).all()).results;
  const keyOf = m => getHolderKey(C.MK, C.I[m.item].k);
  const E = {}, A = {}, out = [], key = (p, t, c) => p + '|' + t + '|' + c, tOf = t => (String(t || '').match(/(UR|UL|LR|LL)[1-8]/) || [''])[0]; let checked = 0;
  /* what each session took from the store, as its stock rows are written (listSessionStockItems; a paper file: getPaperImplantStockKeys); a tooth can have several units (re-implant, second fixture) */
  SS.forEach(({ plan, s, day }) => (s.arc ? Object.values(getPaperImplantStockKeys({ sessions: [s] })).map(w => [{ kind: w.kind, b: w.b, sys: w.sys, d: w.d, l: w.l }, 1, w.k]) : listSessionStockItems(s)).forEach(([sp, n, t]) => { const c = sp.kind === 'fix' ? 'f' : 'h', k = key(plan.id, tOf(t), c);
    for (let i = 0; i < n; i++) { (E[k] = E[k] || []).push({ plan: plan.id, name: plan.name, t, c, day, by: s.by || '', k: getHolderKey(C.MK, buildStockItemSpec(sp).k), spec: Object.assign({}, sp, { sys: sp.sys || '' }) }); checked++; } }));
  /* fa1 F: give-backs are netted before the check (matchReturnsToUses) — a positive 'use' row (session edit m42d / manager correction m43b) or a
     patient's 'ret' row takes off the use it cancels, also when it comes after the period or the use is before it. The fixture a manager correction took from the store has
     no tooth in its note: it belongs to the session it names and answers a «miss» of that patient and item, one per unit. */
  const Z = {}, PM = {}, SG = {}; let moves = 0;
  plans.forEach(p => { PM[p.id] = p; });
  const ses = ref => (ref in SG ? SG[ref] : (SG[ref] = PM[ref] ? (((parseJsonOr(PM[ref].surg, null) || {}).sessions) || []) : null));
  matchReturnsToUses(M.filter(m => { const i = C.I[m.item]; return i && ['fix', 'heal', 'cover'].includes(i.kind); }), m => C.I[m.item].k, tOf, ses, C.MK).forEach(u => { const m = u.m, c = C.I[m.item].kind === 'fix' ? 'f' : 'h';
    if (u.fx && !tOf(m.note)) { const s = (ses(m.ref) || [])[u.fx - 1], sd = s ? tehranDay(getSurgerySessionTime(s)) : m.day; if (sd < q.from || sd > q.to) return; moves += u.n; const z = Z[m.ref + '|' + c] = Z[m.ref + '|' + c] || []; for (let i = 0; i < u.n; i++) z.push(m); return; }
    if (m.day < q.from || m.day > q.to) return; moves += u.n; const k = key(m.ref, u.tooth, c); A[k] = A[k] || []; for (let i = 0; i < u.n; i++) A[k].push(m); });
  Object.keys(E).forEach(k => { const a = A[k] || []; /* the same item first, what is left is a «diff» or a «miss» */
    E[k].filter(e => !q.F.doc || e.by === q.F.doc).filter(e => { const j = a.findIndex(m => keyOf(m) === e.k); if (j >= 0) a.splice(j, 1); return j < 0; }).forEach(e => {
    if (!a.length) { const z = Z[e.plan + '|' + e.c] || [], j = z.findIndex(m => keyOf(m) === e.k); if (j >= 0) z.splice(j, 1); else out.push({ st: 'miss', day: e.day, ref: e.plan, name: e.name, tooth: e.t, exp: e.spec, item: '', doc: e.by }); }
    else out.push({ st: 'diff', day: e.day, ref: e.plan, name: e.name, tooth: e.t, exp: e.spec, item: a.shift().item, doc: e.by }); }); });
  Object.keys(Z).forEach(k => Z[k].forEach(m => { if (q.F.doc && m.by !== q.F.doc) return; out.push({ st: 'extra', day: m.day, ref: m.ref || '', name: m.refName || '', tooth: '', exp: null, item: m.item, doc: m.by || '' }); }));
  Object.keys(A).forEach(k => A[k].forEach(m => { if (q.F.doc && m.by !== q.F.doc) return; out.push({ st: 'extra', day: m.day, ref: m.ref || '', name: m.refName || '', tooth: tOf(m.note), exp: null, item: m.item, doc: m.by || '' }); }));
  return { rows: out.sort((a, b) => a.day.localeCompare(b.day)), checked, moves };
};
INVENTORY_REPORTS.abc = async (db, C, q) => {
  const M = await loadConsumptionMoves(db, C, q.from, q.to, q.F, 1), A = {};
  M.forEach(m => { const x = A[m.item] || (A[m.item] = { item: m.item, n: 0, val: 0 }); x.n += -(Number(m.delta) || 0); x.val += -Math.round(getStockMoveValue(C, m)); });
  const R = Object.values(A).filter(x => x.val > 0 || x.n > 0).sort((a, b) => b.val - a.val || b.n - a.n), T = R.reduce((a, x) => a + x.val, 0); let cum = 0;
  return { rows: R.map((x, i) => { const prev = cum; cum += x.val; return Object.assign(x, { rank: i + 1, sh: T ? Math.round(x.val / T * 1000) / 10 : 0, cum: T ? Math.round(cum / T * 1000) / 10 : 0, cls: !T ? 'C' : prev / T < 0.8 ? 'A' : prev / T < 0.95 ? 'B' : 'C' }); }), total: T };
};
/* addendum reports 21–31 */
INVENTORY_REPORTS.fail = async (db, C, q) => {
  const { rows: SS, plans } = await loadSurgerySessionsInRange(db, q.from, q.to), K = {}, rc = {};
  Object.values(C.I).forEach(i => { K[i.k] = i.id; });
  (await db.prepare(`SELECT item, day, sup FROM inv_moves WHERE type='in' AND delta>0 ORDER BY day, at`).all()).results.forEach(m => { (rc[m.item] = rc[m.item] || []).push(m); });
  const PS = {}; plans.forEach(o => { PS[o.id] = o; });
  const FL = {}; plans.forEach(o => { const pr = parseJsonOr(o.pros, null); if (!pr) return; [].concat(pr.fails || [], pr.fail ? [pr.fail] : []).forEach(f => { (f.teeth || []).forEach(t => { (FL[o.id + '|' + t] = FL[o.id + '|' + t] || []).push(f.at); }); }); });
  const rows = [];
  SS.forEach(({ plan, sg, s, k, day }) => Object.keys(s.imp || {}).forEach(t => { const m = s.imp[t] || {}; if (!(m.b && m.d && m.l)) return;
    const spec = { kind: 'fix', b: m.b, sys: m.sys || '', d: m.d, l: m.l }, id = K[getHolderKey(C.MK, buildStockItemSpec(spec).k)] || '', at = getSurgerySessionTime(s);
    const nx = (sg.sessions || []).slice(k + 1).find(x => (x.imp || {})[t]), nextAt = (nx && getSurgerySessionTime(nx)) || '9999';
    const fa = (FL[plan.id + '|' + t] || []).filter(x => x > at && x < nextAt).sort()[0] || '';
    const r = { day, ref: plan.id, name: plan.name, tooth: t, item: id, b: m.b, sys: m.sys || '', d: m.d, l: m.l, g: m.g || C.G[normalizeText(m.b)] || '', doc: s.by || '', sup: id ? findSupplierOnDay(rc, id, day) : '', failed: fa ? 1 : 0, fday: fa ? tehranDay(fa) : '', ttf: fa ? countDaysBetweenDates(day, tehranDay(fa)) : null };
    r.supName = C.S[r.sup] || ''; if (q.F.doc && r.doc !== q.F.doc) return; if (q.F.b && normalizeText(r.b) !== q.F.b) return; if (q.F.sup && r.sup !== q.F.sup) return; rows.push(r); }));
  const n = rows.length, f = rows.filter(r => r.failed).length;
  return { rows, placed: n, failed: f, rate: n ? Math.round(f / n * 1000) / 10 : 0 };
};
INVENTORY_REPORTS.margin = async (db, C, q) => {
  const M = await loadConsumptionMoves(db, C, q.from, q.to, q.F, 'pat'), A = {};
  M.forEach(m => { if (!m.ref) return; const x = A[m.ref] || (A[m.ref] = { ref: m.ref, name: m.refName || '', day: m.day, doc: '', cost: 0, n: 0, fix: 0, est: false }); if (!x.doc && m.type !== 'out') { x.doc = m.by || ''; x.day = m.day; } x.cost += -Math.round(getStockMoveValue(C, m)); x.n += -(Number(m.delta) || 0); if ((C.I[m.item] || {}).kind === 'fix') x.fix += -(Number(m.delta) || 0); if (isMoveValueEstimated(m)) x.est = true; });
  const P = await loadPlansByIds(db, Object.keys(A), 'id, data, surg, total'), rev = !!ROLES_SEEING_REVENUE[q.role];
  const rows = Object.values(A).map(x => { const o = P[x.ref] || {}, d = parseJsonOr(o.data, {}) || {}, sg = parseJsonOr(o.surg, {}) || {};
    x.bg = ['ir', 'ko', 'it', 'sw', 'rt'].includes(sg.brand) ? sg.brand : (['ir', 'ko', 'it', 'sw', 'rt'].includes(d.brand) ? d.brand : '');
    if (rev) { x.rev = sg.finished && Number(sg.actual) > 0 ? Number(sg.actual) : (Number(o.total) || 0); x.margin = x.rev - x.cost; x.pct = x.rev ? Math.round(x.margin / x.rev * 1000) / 10 : null; }
    return x; });
  return { rows, rev };
};
INVENTORY_REPORTS.pva = async (db, C, q) => {
  const { rows: SS } = await loadSurgerySessionsInRange(db, q.from, q.to), BY = {}, SG = {};
  SS.forEach(r => { SG[r.plan.id] = r.sg.sessions || []; const x = BY[r.plan.id] || (BY[r.plan.id] = { plan: r.plan, sg: r.sg, day: r.day, doc: r.s.by || '' }); if (r.day >= x.day) { x.day = r.day; x.doc = r.s.by || x.doc; } });
  const ids = Object.keys(BY), U = {};
  for (let i = 0; i < ids.length; i += 300) { const part = ids.slice(i, i + 300); (await db.prepare(`SELECT * FROM inv_moves WHERE type IN ('use','ret') AND ref IN (${part.map(() => '?').join(',')}) ORDER BY at, rowid`).bind(...part).all()).results.forEach(m => { (U[m.ref] = U[m.ref] || []).push(m); }); }
  const rows = ids.map(id => { const x = BY[id], d = parseJsonOr(x.plan.data, {}) || {}, pl = getPlannedImplants(d), paper = listPaperImplantTeeth(x.sg, q.to).length, isPaper = u => !u.fx && String(u.m.note || '').startsWith('پرونده‌ی کاغذی') /* a fixture of the paper treatment: neither the brand nor the size of a later plan is its plan */, /* give-backs netted (matchReturnsToUses), also one after the period: a fixture that was corrected away is not «used»; the one a correction took is on the day of the session it names */
      fx = matchReturnsToUses((U[id] || []).filter(m => (C.I[m.item] || {}).kind === 'fix'), m => C.I[m.item].k, t => (t.match(/(UR|UL|LR|LL)[1-8]/) || [''])[0], ref => SG[ref] || null, C.MK)
        .filter(u => { const s = u.fx ? SG[id][u.fx - 1] : null; return (s ? tehranDay(getSurgerySessionTime(s)) : u.m.day) <= q.to; }), un = fx.reduce((a, u) => a + u.n, 0);
    const groups = L => [...new Set(L.map(u => C.G[normalizeText(C.I[u.m.item].b)] || ''))].filter(Boolean), ug = groups(fx), mis = [], pn = pl.n + paper;
    if (pn !== un) mis.push('count'); if (pl.g && groups(fx.filter(u => !isPaper(u))).some(g => g !== pl.g)) mis.push('brand');
    fx.forEach(u => { if (isPaper(u)) return; const t = u.tooth, sp = pl.sp[t], i = C.I[u.m.item]; if (sp && sp.d && sp.l && i && (normalizeSize(sp.d) !== normalizeSize(i.d) || normalizeSize(sp.l) !== normalizeSize(i.l))) mis.push('size:' + t); });
    return { ref: id, name: x.plan.name || '', day: x.day, doc: x.doc, pn, pg: pl.g || (paper && ug.length === 1 ? ug[0] : ''), paper: paper ? 1 : 0, un, ug, items: fx.flatMap(u => Array(u.n).fill(u.m.item)), mis: [...new Set(mis)] }; }).filter(r => !q.F.doc || r.doc === q.F.doc);
  return { rows };
};
async function calculateInventoryKpis(db, C, from, to, F) {
  const O = await loadOpeningStock(db, C, from), E = await loadOpeningStock(db, C, addDays(1, to)), M = (await loadConsumptionMoves(db, C, from, to, F, 1)).concat(await loadStockMoves(db, C, from, to, F, ['waste'])), days = countDaysBetweenDates(from, to) + 1;
  const ok = id => F.itemOk(C.I[id]), sum = (X, f) => Object.keys(X).filter(ok).reduce((a, id) => a + f(X[id]), 0);
  const ov = sum(O, x => x.v), cv = sum(E, x => x.v); let cogs = 0; const cons = new Set();
  M.forEach(m => { cogs += -getStockBalanceMoveValue(C, m); if (m.type !== 'waste') cons.add(m.item); });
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
  cs.forEach(s => (parseJsonOr(s.lines, []) || []).forEach(l => { if (!ok(l.item)) return; cl++; if (l.cnt === l.sys) cz++; }));
  const slow = Object.keys(E).filter(id => ok(id) && E[id].q > 0 && !cons.has(id)).reduce((a, id) => a + E[id].v, 0);
  return { from, to, open: Math.round(ov), close: Math.round(cv), cogs: Math.round(cogs), turn, doh, events: ev, soDays: sd, counted: cl, exact: cz, acc: cl ? Math.round(cz / cl * 1000) / 10 : null, tied: Math.round(cv), slow: Math.round(slow), per };
}
INVENTORY_REPORTS.kpi = async (db, C, q) => { const len = countDaysBetweenDates(q.from, q.to) + 1; const cur = await calculateInventoryKpis(db, C, q.from, q.to, q.F), prev = await calculateInventoryKpis(db, C, addDays(-len, q.from), addDays(-1, q.from), q.F); return { cur, prev, rows: cur.per }; };
INVENTORY_REPORTS.so = async (db, C, q) => {
  const M = (await loadConsumptionMoves(db, C, q.from, q.to, q.F)).filter(m => Number(m.delta) < 0 && Number(m.qty) <= 0);
  return { rows: M.map(m => ({ day: m.day, at: m.at, ref: m.ref || '', name: m.refName || '', item: m.item, doc: m.by || '', qty: Number(m.qty) || 0, note: m.note || '' })) };
};
INVENTORY_REPORTS.pers = async (db, C, q) => {
  const M = await loadConsumptionMoves(db, C, q.from, q.to, q.F), S = {};
  M.forEach(m => { const k = (m.ref || '') + '|' + m.day, x = S[k] || (S[k] = { doc: m.by || '', g: {} }), g = getStockBudgetGroup(C.I[m.item]); x.g[g] = (x.g[g] || 0) - (Number(m.delta) || 0); });
  const D = {}; Object.values(S).forEach(s => { (D[s.doc] = D[s.doc] || []).push(s); });
  const rows = []; Object.keys(D).forEach(doc => { const L = D[doc], gs = new Set(); L.forEach(s => Object.keys(s.g).forEach(g => gs.add(g)));
    STOCK_BUDGET_GROUPS.filter(g => gs.has(g)).forEach(g => { const v = L.map(s => s.g[g] || 0), tot = v.reduce((a, b) => a + b, 0); rows.push({ doc, grp: g, surg: L.length, tot, avg: Math.round(tot / L.length * 100) / 100, min: Math.min(...v), max: Math.max(...v) }); }); });
  return { rows };
};
