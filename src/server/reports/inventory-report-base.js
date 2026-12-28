/* inventory reports: the table of reports, its entry point, filters and what the reports share */
const INVENTORY_REPORT_KINDS = ['stock', 'asof', 'kardex', 'flow', 'buy', 'bysup', 'bypat', 'bybrand', 'bydoc', 'monthly', 'suggest', 'stale', 'low', 'count', 'waste', 'value', 'recon', 'users', 'daily', 'abc',
  'fail', 'margin', 'fore', 'pva', 'kpi', 'age', 'price', 'so', 'pers', 'bud', 'po', 'po3', 'lead'];
const countDaysBetweenDates = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const parseClampedInteger = (v, d, lo, hi) => { const n = parseInt(toEnglishDigits(v), 10); return isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
async function loadInventoryReportContext(db) {
  const [it, sp, np] = await db.batch([db.prepare('SELECT * FROM inv_items'), db.prepare('SELECT * FROM inv_sup'),
    db.prepare('SELECT item, SUM(COALESCE(val,0)) v, SUM(CASE WHEN val IS NULL THEN delta+COALESCE(cu,0) ELSE 0 END) nq FROM inv_moves GROUP BY item HAVING nq<>0')]);
  const I = {}; it.results.forEach(x => { I[x.id] = x; });
  // unpriced rows of an item that has a price since: what its value holds for them, per unit (0 when the first priced receipt valued them in a row of its own)
  const NU = {}; np.results.forEach(x => { const i = I[x.item]; if (i && i.avg !== null && i.avg !== undefined) NU[x.item] = ((Number(i.val) || 0) - (Number(x.v) || 0)) / Number(x.nq); });
  const S = {}; sp.results.forEach(x => { S[x.id] = x.name; });
  const st = parseJsonOr(await kvGet(db, 'settings'), {}) || {}, G = {}; (st.catalog || []).forEach(c => { if (c && c.b) G[normalizeText(c.b)] = c.g || ''; });
  return { I, S, G, NU, MK: await loadMergedItemKeys(db), FC: await loadDefaultItemCosts(db), clinic: st.clinic || '' };
}
// filters: item, kind (fix / heal / cover / other / hc), b, sys, d, l (item); sup, doc, by, type (move)
function buildInventoryFilter(f) {
  f = f && typeof f === 'object' ? f : {}; const g = k => trimToLength(f[k], 80);
  const F = { item: g('item'), kind: g('kind'), b: normalizeText(g('b')), sys: normalizeText(g('sys')), d: g('d') ? normalizeSize(g('d')) : '', l: g('l') ? normalizeSize(g('l')) : '', sup: g('sup'), doc: g('doc'), by: g('by'), type: STOCK_MOVE_TYPES.includes(f.type) ? f.type : '' };
  F.itemOk = i => !!i && (!F.item || i.id === F.item) && (!F.kind || (F.kind === 'hc' ? (i.kind === 'heal' || i.kind === 'cover') : i.kind === F.kind)) && (!F.b || normalizeText(i.b) === F.b) && (!F.sys || normalizeText(i.sys) === F.sys) && (!F.d || normalizeSize(i.d) === F.d) && (!F.l || normalizeSize(i.l) === F.l);
  F.moveOk = m => (!F.type || m.type === F.type) && (!F.sup || m.sup === F.sup) && (!F.by || m.by === F.by) && (!F.doc || (m.type === 'use' && m.by === F.doc));
  return F;
}
const countOwnUnitsMoved = m => (Number(m.delta) || 0) + (Number(m.cu) || 0); // the clinic's own units of a move, without the supplier's (consigned) ones
const getHolderId = (C, id) => (C.I[id] && C.I[id].mto) || id; // the item that holds the stock of an item that was merged
const getStockMoveValue = (C, m) => (m.val !== null && m.val !== undefined ? Number(m.val) : countOwnUnitsMoved(m) * getDefaultItemCost(C.FC, C.I[m.was || m.item]));
// the same for the stock value: an unpriced row counts as the item value holds it, so a cost typed later does not move stock that has a price
const getUnpricedUnitCost = (C, id) => (C.NU[id] !== undefined ? C.NU[id] : getDefaultItemCost(C.FC, C.I[id]));
const getStockBalanceMoveValue = (C, m) => (m.val !== null && m.val !== undefined ? Number(m.val) : countOwnUnitsMoved(m) * getUnpricedUnitCost(C, m.was || m.item));
const isMoveValueEstimated = m => (m.val === null || m.val === undefined) && countOwnUnitsMoved(m) !== 0;
const isLoanMove = m => String(m.ref || '').startsWith('loan:');
async function loadOpeningStock(db, C, before) {
  const r = (await db.prepare(`SELECT item, SUM(delta) q, SUM(COALESCE(val,0)) v, SUM(CASE WHEN val IS NULL THEN delta+COALESCE(cu,0) ELSE 0 END) nq FROM inv_moves WHERE day<? GROUP BY item`).bind(before).all()).results, O = {};
  r.forEach(x => { O[x.item] = { q: Number(x.q) || 0, v: (Number(x.v) || 0) + (Number(x.nq) || 0) * getUnpricedUnitCost(C, x.item), est: !!Number(x.nq) }; });
  return O;
}
async function loadStockMoves(db, C, from, to, F, types) {
  const r = (await db.prepare(`SELECT * FROM inv_moves WHERE day>=? AND day<=?${types ? ` AND type IN (${types.map(t => `'${t}'`).join(',')})` : ''} ORDER BY day, at LIMIT 30001`).bind(from, to).all()).results;
  const out = r.slice(0, 30000).filter(m => F.itemOk(C.I[m.item]) && F.moveOk(m)); out.trunc = r.length > 30000; return out;
}
/* consumption rows of a period: surgery use and, with out, the storekeeper's issues (out 'pat': only those for a patient; a loan is not consumption, an issue that was taken back in the period is not listed). A patient's give-back («ret» row, e.g. of a deleted
   file) is a negative use of the doctor whose use it takes back, a restored file gives it to him again; a patient who has nothing left is not listed.
   What was used under the name of an item merged since is a use of the item that holds the stock now, where its give-back is written: every row carries that item (was: the item it is written on, whose cost an unpriced row keeps). */
async function loadConsumptionMoves(db, C, from, to, F, out) {
  const L = await loadStockMoves(db, C, from, to, buildInventoryFilter({}), out ? ['use', 'out', 'ret'] : ['use', 'ret']), M = L.map(m => Object.assign({}, m, { item: getHolderId(C, m.item), was: m.item })), RS = /بازگردانی پرونده‌ی حذف‌شده/;
  const ids = [...new Set(M.filter(m => m.type === 'ret' && m.ref).map(m => m.ref).concat(M.filter(m => m.ref && RS.test(m.note || '')).map(m => m.ref)))], open = {}, shut = {}, who = {};
  for (let i = 0; i < ids.length; i += 90) { const part = ids.slice(i, i + 90);
    (await db.prepare(`SELECT id, item, ref, delta, type, by, note FROM inv_moves WHERE type IN ('use','ret') AND ref IN (${part.map(() => '?').join(',')}) ORDER BY at, rowid`).bind(...part).all()).results.forEach(m => {
      const k = m.ref + '|' + getHolderId(C, m.item), L = open[k] || (open[k] = []), X = shut[k] || (shut[k] = []), d = Number(m.delta) || 0, rs = d < 0 && RS.test(m.note || ''), P = []; let n = Math.abs(d);
      const take = (A, j) => { const u = A[j], t = Math.min(u.n, n); u.n -= t; n -= t; if (!u.n) A.splice(j, 1); P.push({ by: u.by, n: t }); };
      if (rs) while (n > 0 && X.length) take(X, X.length - 1);
      if (d > 0) while (n > 0 && L.length) { let j = L.length - 1; if (m.type === 'use') for (let i = j; i >= 0; i--) if (L[i].by === m.by) { j = i; break; } take(L, j); }
      if (n > 0) P.push({ by: m.by, n });
      if (d < 0) P.forEach(p => L.push(Object.assign({}, p))); else if (m.type === 'ret') P.forEach(p => X.push(Object.assign({}, p)));
      if (rs || m.type === 'ret') who[m.id] = P; }); }
  const all = []; M.forEach(m => { if (isLoanMove(m) || (m.type === 'ret' && !m.ref)) return; if (!who[m.id]) { all.push(m); return; }
    let n = Math.abs(Number(m.delta)), v = m.val, c = Number(m.cu) || 0; const g = Math.sign(Number(m.delta));
    who[m.id].forEach(p => { const pv = v === null || v === undefined ? null : Math.round(Number(v) * p.n / n), pc = Math.sign(c) * Math.min(Math.abs(c), p.n); all.push(Object.assign({}, m, { type: 'use', by: p.by, delta: g * p.n, val: pv, cu: pc })); n -= p.n; if (pv !== null) v -= pv; c -= pc; }); });
  const X = {}, issue = m => m.type === 'out', xk = m => (m.cid || m.id) + '|' + m.item; all.filter(issue).forEach(m => { X[xk(m)] = (X[xk(m)] || 0) + (Number(m.delta) || 0); });
  const R = all.filter(m => F.itemOk(C.I[m.item]) && F.moveOk(m) && (!issue(m) || (X[xk(m)] !== 0 && (out !== 'pat' || m.ref)))), net = {}, left = {};
  R.forEach(m => { if (m.ref && !issue(m)) { const x = net[m.ref] || (net[m.ref] = {}); x[m.item] = (x[m.item] || 0) + (Number(m.delta) || 0); } });
  Object.keys(net).forEach(p => { left[p] = Object.values(net[p]).some(Boolean); });
  const o = R.filter(m => !m.ref || issue(m) || left[m.ref]); o.trunc = L.trunc; return o;
}
const describeStockItems = (C, ids) => { const o = {}; ids.forEach(id => { const i = C.I[id]; if (i && !o[id]) o[id] = { id, kind: i.kind, b: i.b, sys: i.sys, d: i.d, l: i.l, name: i.name, unit: i.unit, g: C.G[normalizeText(i.b)] || '' }; }); return o; };
const listChosenTeeth = s => (Array.isArray(s) ? s : Object.keys(s || {}).filter(k => s[k]));
function getPlannedImplants(d) {
  const s = (d && d.s) || {}, imp = s.imp || {}, teeth = listChosenTeeth(imp.sel).filter(k => TOOTH_KEY_PATTERN.test(k)), sp = {};
  (Array.isArray(imp.sp) ? imp.sp : []).forEach(r => { if (r && r.k) sp[r.k] = r; });
  let n = teeth.length; ['aox', 'ovd'].forEach(id => { listChosenTeeth((s[id] || {}).sel).filter(k => !TOOTH_KEY_PATTERN.test(k) && k.includes(':')).forEach(k => { n += parseInt(k.split(':')[1], 10) || 0; }); });
  return { n, teeth, sp, g: ['ir', 'ko', 'it', 'sw', 'rt'].includes(d && d.brand) ? d.brand : '' };
}
/* the teeth with an implant in the paper sessions of a file up to a day: the plan of a paper file is the treatment written in it (owner, 2026-12-24). A tooth
   counts once, also when it was implanted again; sessions of a later plan on the file are not paper sessions, so nothing is counted twice */
function listPaperImplantTeeth(sg, to) {
  const T = new Set(); ((sg && sg.sessions) || []).forEach(s => { if (s && s.arc && (!to || tehranDay(getSurgerySessionTime(s)) <= to)) Object.keys(s.imp || {}).forEach(k => T.add(k.replace(/b+$/, ''))); });
  return [...T];
}
async function loadPlansByIds(db, ids, cols) {
  const out = {}; ids = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < ids.length; i += 300) { const part = ids.slice(i, i + 300); (await db.prepare(`SELECT ${cols} FROM plans WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results.forEach(o => { out[o.id] = o; }); }
  return out;
}
// the time of a surgery session: a paper file's session is on its real day (as its stock use, getPaperImplantStockKeys), the others when they were saved
const getSurgerySessionTime = s => (s.arc && isDay(String(s.at || '').slice(0, 10)) ? s.at : s.savedAt || s.at || '');
// surgery sessions (their day in range) with their implants
async function loadSurgerySessionsInRange(db, from, to) {
  const r = (await db.prepare(`SELECT id, name, data, surg, pros, total FROM plans WHERE surg IS NOT NULL AND surg<>'' AND surgAt IS NOT NULL`).all()).results, out = [];
  r.forEach(o => { const sg = parseJsonOr(o.surg, null); if (!sg) return; (sg.sessions || []).forEach((s, k) => { const day = tehranDay(getSurgerySessionTime(s)); if (day >= from && day <= to) out.push({ plan: o, sg, s, k, day }); }); });
  return { rows: out, plans: r };
}
const findSupplierOnDay = (rc, id, day) => { const L = rc[id] || []; let s = ''; for (const x of L) { if (x.day > day) break; if (x.sup) s = x.sup; } return s; };
const INVENTORY_REPORTS = {};
async function getInventoryReport(db, req, role) {
  const kind = INVENTORY_REPORT_KINDS.includes(req.kind) ? req.kind : ''; if (!kind) return { ok: false, error: 'نوع گزارش نامعتبر است.' };
  const td = tehranDay(), to = isDay(req.to) ? req.to : td; let from = isDay(req.from) ? req.from : addDays(-29, td);
  if (['asof', 'stock', 'low', 'suggest', 'stale', 'age', 'fore'].includes(kind) && from > to) from = to; // these use only «تا» (or today)
  if (from > to) return { ok: false, error: 'تاریخ «از» بعد از «تا» است.' }; if (countDaysBetweenDates(from, to) > 1830) return { ok: false, error: 'بازه‌ی گزارش حداکثر پنج سال است.' };
  const C = await loadInventoryReportContext(db), F = buildInventoryFilter(req.f), q = { from, to, F, role, p: req.p && typeof req.p === 'object' ? req.p : {} };
  const r = await INVENTORY_REPORTS[kind](db, C, q); if (r && r.ok === false) return r;
  const ids = new Set(); const walk = a => (a || []).forEach(x => { if (x && x.item) ids.add(x.item); if (x && Array.isArray(x.items)) x.items.forEach(i => ids.add(i)); });
  Object.keys(r).forEach(k => { if (Array.isArray(r[k])) walk(r[k]); }); if (r.cur) walk(r.cur.per);
  return Object.assign({ ok: true, kind, from, to, today: td, items: describeStockItems(C, [...ids]), sups: C.S }, r);
}
