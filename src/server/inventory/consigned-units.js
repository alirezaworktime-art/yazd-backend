/* the supplier's (consigned) units one by one in time order: the price of the lot each was taken from, what is still owed, and a settled unit that comes back */
/* Nothing is stored about it: the stock rows and the settlements are read in write order. A unit is taken from the oldest lot that still has one and is owed at the price of that lot; one that comes back
   returns to its lot. A settlement pays owed units of its own price first, then the oldest. Of the units of one patient the ones not settled yet come back first.
   ids = the items (null: every consigned item) → { item: { lots: [{ price, n }], out: [{ id, ref, price, n, paid, at }], ahead: [{ price, n }] } }; n - paid = owed, ahead = settled beyond what was used,
   price null = taken beyond the lots, was = the price it was settled at. */
const CONSIGN_OWN_NOTE = 'واحد امانی تسویه‌شده — ارزش کالای خودمان با قیمت تسویه', CONSIGN_OWN_ID = 'own:';
async function readConsignedUnits(db, ids) {
  /* a brand merge: the lots left on the old item go to the listed one, whose row of the price was written at the same time */
  const MERGED = `SELECT c.item tg, m.item src, c.at FROM inv_moves c JOIN inv_moves m ON m.at=c.at AND m.item<>c.item AND m.type='adj' WHERE c.consign=1 AND c.type='adj'`, IN = L => `(${L.map(() => '?').join(',')})`;
  let links = []; if (ids) { ids = [...new Set(ids)]; for (let i = 0; i < ids.length; i++) { const { results } = await db.prepare(MERGED + ' AND c.item=?').bind(ids[i]).all(); results.forEach(x => { links.push(x); if (!ids.includes(x.src)) ids.push(x.src); }); } } else links = (await db.prepare(MERGED).all()).results;
  const COLS = 'id, item, at, delta, type, ref, sup, price, val, cu, consign, rowid r', X = `(type='ret' AND COALESCE(ref,'')='')`, W = ids ? ` item IN ${IN(ids)} AND` : '', B = ids || [];
  const [a, b, c, s] = await db.batch([db.prepare(`SELECT ${COLS}, ${X} AND (COALESCE(sup,'')='' OR EXISTS (SELECT 1 FROM inv_moves c WHERE c.item=inv_moves.item AND c.consign=1 AND c.sup=inv_moves.sup)) bk FROM inv_moves WHERE${W} cu<>0`).bind(...B),
    db.prepare(`SELECT ${COLS}, 0 bk FROM inv_moves WHERE${W} consign=1`).bind(...B), db.prepare(`SELECT ${COLS}, 0 bk FROM inv_moves WHERE${W} type='adj' AND note='${CONSIGN_OWN_NOTE}'`).bind(...B), db.prepare(`SELECT item, n, price, at FROM inv_cset WHERE${W} 1=1 ORDER BY at, rowid`).bind(...B)]);
  const rows = [...a.results, ...b.results, ...c.results].sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : x.r - y.r)), Q = {}, of = id => Q[id] || (Q[id] = { lots: [], out: [], ahead: [] });
  const from = L => { const x = L[0]; return x && x.n > 0 ? x : null; }, group = id => [id, ...links.filter(l => l.tg === id).map(l => l.src)];
  const take = (q, m, n) => { while (n > 0) { const l = from(q.lots), k = l ? Math.min(l.n, n) : n, o = { id: m.id, ref: m.ref || '', price: l ? l.price : null, n: k, paid: 0, at: m.at }; if (l && !(l.n -= k)) q.lots.shift(); n -= k; q.out.push(o);
    while (o.paid < o.n && from(q.ahead)) { const h = q.ahead[0], t = Math.min(h.n, o.n - o.paid); o.paid += t; o.was = h.price; if (!(h.n -= t)) q.ahead.shift(); } } };
  const back = (m, n) => { const O = group(m.item).flatMap(id => of(id).out.filter(o => (String(m.id).startsWith('back:') ? 'back:' + o.id === m.id : m.ref && o.ref === m.ref))).reverse(); /* back: = an issue taken back (takeBackStockExit) */
    for (const paid of [0, 1]) for (const o of O) { const k = Math.min(n, paid ? o.n : o.n - o.paid); if (k <= 0) continue; o.n -= k; n -= k; of(m.item).lots.unshift({ price: o.price, n: k }); if (paid) { o.paid -= k; of(m.item).ahead.push({ price: o.was, n: k }); } }
    if (n > 0) { of(m.item).lots.unshift({ price: null, n }); of(m.item).ahead.push({ price: null, n }); } };
  const pay = s => { const q = of(s.item); let n = Number(s.n) || 0; const p = Number(s.price) || 0;
    for (const same of [1, 0]) for (const o of q.out) { if (n > 0 && o.n > o.paid && (!same || o.price === p)) { const k = Math.min(n, o.n - o.paid); o.paid += k; o.was = p || o.price; n -= k; } } if (n > 0) q.ahead.push({ price: p || null, n }); };
  let i = 0; for (const m of rows) { const q = of(m.item), cu = Number(m.cu) || 0; while (i < s.results.length && s.results[i].at < m.at) pay(s.results[i++]);
    if (Number(m.consign) === 1) { if (m.type === 'in') q.lots.push({ price: Number(m.price) || null, n: Number(m.delta) || 0 }); else links.filter(l => l.tg === m.item && l.at === m.at).forEach(l => q.lots.push(...of(l.src).lots.splice(0))); }
    else if (String(m.id).startsWith(CONSIGN_OWN_ID)) { const o = group(m.item).flatMap(id => of(id).out).filter(o => o.ref === (m.ref || '') && o.paid > 0 && o.was === Number(m.price)).pop(); /* a settled unit that came back as our own, or was taken again by the restored file */
      if (Number(m.val) < 0) q.out.push({ ref: m.ref || '', price: Number(m.price), was: Number(m.price), n: 1, paid: 1, at: m.at }); else if (o) { o.n--; o.paid--; } }
    else if (m.bk) { let n = cu; while (n > 0 && from(q.lots)) { const k = Math.min(n, q.lots[0].n); n -= k; if (!(q.lots[0].n -= k)) q.lots.shift(); } } else if (cu > 0) take(q, m, cu); else back(m, -cu); }
  while (i < s.results.length) pay(s.results[i++]); return Q;
}
/* what is owed of an item, one entry for each price, the oldest first; last = the price of a unit taken beyond the lots or from one without a price */
function sumOwedByPrice(q, last) { const P = []; if (q) { for (const [L, s] of [[q.out.map(o => ({ price: o.price, n: o.n - o.paid })), 1], [q.ahead, -1]]) for (const o of L) { if (!o.n) continue; const price = o.price || last, p = P.find(x => x.price === price); if (p) p.n += s * o.n; else P.push({ price, n: s * o.n }); } } return P.filter(p => p.n); }
/* the settled units of a patient that come back are our own: bought at the price of their settlement. → a function (n = the consigned units of the item that come back now) → the prices of the settled ones of them */
async function readSettledUnits(db, item, ref, row) { /* row: only what this stock row took */
  const h = await db.prepare('SELECT COALESCE(mto,id) id FROM inv_items WHERE id=?').bind(item).first(), ids = (await db.prepare('SELECT id FROM inv_items WHERE id=? OR mto=?').bind(h.id, h.id).all()).results.map(x => x.id);
  const Q = await readConsignedUnits(db, ids), O = Object.values(Q).flatMap(q => q.out).filter(o => (row ? o.id === row : o.ref === ref) && o.n).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)), last = O.some(o => o.paid && !o.was) ? (await getConsignmentState(db, h.id)).price : 0;
  let open = O.reduce((a, o) => a + o.n - o.paid, 0); const paid = O.flatMap(o => Array(o.paid).fill(o.was || o.price || last));
  return n => { const k = Math.min(open, n); open -= k; return paid.splice(0, n - k); };
}
/* the moves { n, x } of a give-back (x: cu, val) with every settled unit as a move of its own: our own unit, nothing for the patient as when it was used, worth the price of its settlement in the store */
function splitSettledUnits(P, settled) {
  return P.flatMap(p => { const c = Math.max(0, -(Number(p.x.cu) || 0)), S = c ? settled(c) : []; if (!S.length) return [p];
    const rest = p.n - S.length; return [...(rest > 0 ? [{ n: rest, x: Object.assign({}, p.x, { cu: -(c - S.length) }) }] : []), ...S.map(price => ({ n: 1, x: { cu: 0, val: 0, worth: price } }))]; });
}
