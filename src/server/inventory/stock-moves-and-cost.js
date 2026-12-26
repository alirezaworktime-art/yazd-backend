/* every move of the stock (receipt, use, return, waste, adjustment) and the moving-average cost */
/* ---- receipt details (supplier, invoice, unit price, business day), moving-average valuation, returns, waste,
   stock-count sessions, purchase orders, purchase budget and the inventory reports (getInventoryReport) ---- */
const STOCK_MOVE_TYPES = ['in', 'out', 'adj', 'use', 'ret', 'waste'];
const ROLES_SEEING_STOCK_PRICES = { inventory: 1, manager: 1, accountant: 1 };
const ROLES_SEEING_REVENUE = { manager: 1, accountant: 1 };
const STOCK_BUDGET_GROUPS = ['fix', 'hc', 'mem', 'graft', 'sut', 'oth'];
const TOOTH_KEY_PATTERN = /^(UR|UL|LR|LL)[1-8]$/;
async function initInventoryTables(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_sup (id TEXT PRIMARY KEY, name TEXT, phone TEXT, note TEXT, act INTEGER DEFAULT 1, at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_cnt (id TEXT PRIMARY KEY, at TEXT, day TEXT, by TEXT, note TEXT, lines TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_budget (month TEXT, grp TEXT, amount INTEGER, PRIMARY KEY (month, grp))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_po (id TEXT PRIMARY KEY, no INTEGER, sup TEXT, day TEXT, due TEXT, st TEXT, note TEXT, by TEXT, at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_po_line (id TEXT PRIMARY KEY, po TEXT, item TEXT, qty INTEGER, price INTEGER)`)]);
  for (const c of ['sup TEXT', 'inv TEXT', 'price INTEGER', 'cost REAL', 'val INTEGER', 'day TEXT', 'cid TEXT', 'po TEXT']) { try { await db.prepare('ALTER TABLE inv_moves ADD COLUMN ' + c).run(); } catch (e) { } }
  for (const c of ['avg REAL', 'val INTEGER']) { try { await db.prepare('ALTER TABLE inv_items ADD COLUMN ' + c).run(); } catch (e) { } }
  try { await db.batch([db.prepare('CREATE INDEX IF NOT EXISTS inv_moves_day ON inv_moves(day)'), db.prepare('CREATE INDEX IF NOT EXISTS inv_moves_item ON inv_moves(item, day)'), db.prepare('CREATE INDEX IF NOT EXISTS inv_po_line_po ON inv_po_line(po)')]); } catch (e) { }
  if (!(await kvGet(db, 'inv2day'))) { await fillMissingMoveDays(db); await kvSet(db, 'inv2day', nowIso()).run(); }
}
// business day (Tehran) for rows written before inv2 or restored from an older backup
async function fillMissingMoveDays(db) {
  for (let k = 0; k < 400; k++) {
    const r = (await db.prepare(`SELECT id, at FROM inv_moves WHERE day IS NULL OR day='' LIMIT 500`).all()).results;
    if (!r.length) return;
    await db.batch(r.map(m => db.prepare('UPDATE inv_moves SET day=? WHERE id=?').bind(tehranDay(m.at) || tehranDay(), m.id)));
  }
}
const parseNonNegativeInteger = (v, max = 1e12) => { if (v === null || v === undefined || v === '') return null; const n = Math.round(Number(toEnglishDigits(v).replace(/[,٬،\s]/g, ''))); return Number.isFinite(n) && n >= 0 && n <= max ? n : NaN; };
function getStockBudgetGroup(i) {
  if (!i) return 'oth'; if (i.kind === 'fix') return 'fix'; if (i.kind === 'heal' || i.kind === 'cover') return 'hc';
  const n = normalizeText(i.name);
  if (/ممبران|membrane|تگ|tag|pin/.test(n)) return 'mem'; if (/استخوان|graft|bone|بون|cgf|prf/.test(n)) return 'graft'; if (/بخیه|suture|نخ/.test(n)) return 'sut'; return 'oth';
}
async function loadDefaultItemCosts(db) { const M = {}; try { (await db.prepare('SELECT k, cost FROM fin_cost').all()).results.forEach(r => { M[r.k] = Number(r.cost) || 0; }); } catch (e) { } return M; }
const getDefaultItemCost = (FC, i) => (i ? (FC[i.kind + ':' + i.b] || FC[i.kind] || 0) : 0);
/* rows of units really consumed: surgery use, plain issues (a loan and its return, ref «loan:…», are not) and a patient's give-back («ret» row with a ref) */
const INV_USED = `(type='use' OR (type='out' AND COALESCE(ref,'') NOT LIKE 'loan:%') OR (type='ret' AND COALESCE(ref,'')<>''))`;
/* a move of the stock other than a receipt. Unit cost = moving average at that moment; only the clinic's own units (delta + cu) have a value.
   cu = the supplier's (consigned) units in the move: an issue takes them first (a return to another supplier takes our own first); what comes back with a ref (patient or loan) names its units
   (x.unit, from held-units-give-back.js): the supplier's among them are a negative cu, so the debt to the supplier and the clinic's own value are right again.
   Value of the move (mq = its own units):
   - an issue that leaves stock: units × average;
   - an issue that empties the item or goes below zero: the value still on the item, and the average for every unit the stock did not have. A shortage is
     so carried below zero at its cost, the use has its cost at once, and the receipt that covers the shortage brings the value back;
   - units a ref gives back: the value those very units left with, not today's average and not a share of all the ref holds;
   - units the same ref takes again before anything else moved the item (a session saved again, a restored file) undo the give-back: the last one given back is taken first, at what it came back with, the supplier's
     units among them are the supplier's again, and the item is as if only the units that stayed had come back (value, average and the settlement of a shortage below). Once another row of
     the item is written (a receipt, another patient, a count) what came back is part of the average, and a later use of that ref costs the average;
   - a count that finds stock where the books had a shortage: the units on the shelf × average, as a receipt does;
   - anything else that comes in: units × average.
   A use recorded below zero before this rule has no value (x.unit.free), and the shortage it left is carried without one (fz short units). A unit a ref gives back covers the units
   short at a cost first, then those: the box the books had is the one still used there, so that unit returns no value, its cost stays with the use it was recorded on, and nothing is
   settled. The unit without a value returns none while such a shortage stands, after a receipt settled it the average. When the value of a move is not its units × average and stock is left, the average follows the value, as with a receipt
   (units received free of charge that come back onto an empty shelf are worth 0, so the average is 0, as after their receipt).
   Units a ref gives back onto a shortage cover it, as a receipt does: the short units were consumed at the value of the units that came back, so a row
   of its own (RETURN_COVER_NOTE) holds the difference to what the books carried the shortage at. What is left on the shelf
   is worth what came back (the average follows); a shortage that stays keeps its share of the value it was carried at. */
const RETURN_COVER_NOTE = 'تسویه‌ی کسری قبلی با ارزش واحدهای برگشتی';
/* one row about the move, read from the item as it is before it: u (consigned units), mq (own units), v (value of the move), v1 and a1 (value and average of the item after it).
   It stands after FROM, so the statement still starts as «INSERT … SELECT» and gets the recorder's stamp (auth/record-author-stamp.js, which also skips a statement of more than one select joined).
   uc, uv, uf = the units a ref gives back: how many are the supplier's, the value of our own (null = not known), and whether they left without a value; w = the item's rows; p = where the last give-back of this ref begins, when no other row of the item followed; b = the rows since then: bn own units, bc consigned units, bv value, cv shortage settled by it, a0 the average before it */
const STOCK_MOVE_SQL = `(WITH x(item,delta,ref,back,id,cover,uc,uv,uf) AS (SELECT ?,CAST(? AS INTEGER),?,?,?,?,CAST(? AS INTEGER),CAST(? AS INTEGER),CAST(? AS INTEGER)),
  w AS MATERIALIZED (SELECT r.delta d, r.delta+COALESCE(r.cu,0) g, COALESCE(r.cu,0) cu, r.val, r.cost, r.at||printf('%012d',r.rowid) o, COALESCE(r.ref,'')=x.ref mine, (r.type='adj' AND r.note='${RETURN_COVER_NOTE}') cov
    FROM x, inv_moves r WHERE x.ref<>'' AND r.item=x.item AND r.id<>x.id AND r.id<>x.cover),
  p AS MATERIALIZED (SELECT MIN(o) o FROM w WHERE mine AND d>0 AND o>MAX(COALESCE((SELECT MAX(o) FROM w WHERE mine AND d<0 AND o<(SELECT MAX(o) FROM w WHERE mine AND d>0)),''), COALESCE((SELECT MAX(o) FROM w WHERE NOT mine AND NOT cov),''))),
  b AS MATERIALIZED (SELECT MAX(0,COALESCE(SUM(CASE WHEN mine THEN g END),0)) bn, MAX(0,COALESCE(-SUM(cu),0)) bc, COALESCE(SUM(CASE WHEN mine THEN val END),0) bv, COALESCE(SUM(CASE WHEN mine THEN 0 ELSE val END),0) cv,
    (SELECT cost FROM w, p WHERE w.o=p.o) a0, COALESCE(-SUM(CASE WHEN mine AND d<0 THEN d END),0) bt FROM w, p WHERE w.o>=p.o),
  /* the units given back last are taken again first (bt of them already were), in a row the supplier's before our own: ac = how many of those this move takes are the supplier's, av0 = what our own among them came back with */
  g AS MATERIALIZED (SELECT -cu c, d n, val, cost, w.o, SUM(d) OVER (ORDER BY w.o DESC)-d lo FROM w, p WHERE w.o>=p.o AND mine AND d>0),
  y AS MATERIALIZED (SELECT COALESCE(SUM(MAX(0, MIN(lo+c, bt-x.delta)-MAX(lo, bt))),0) ac, COALESCE(SUM(CASE WHEN MIN(lo+n, bt-x.delta)>MAX(lo+c, bt)
      THEN CAST(ROUND(val*1.0*(MIN(lo+n, bt-x.delta)-lo-c)/(n-c)) AS INTEGER)-CAST(ROUND(val*1.0*(MAX(lo+c, bt)-lo-c)/(n-c)) AS INTEGER) END),0) av0 FROM x, b, g),
  /* when whole rows are taken again the item is as it was before the first of them: ea = the average then, es = what the rows since then hold, with the shortages they settled */
  e AS MATERIALIZED (SELECT g.cost ea, (SELECT COALESCE(SUM(w.val),0) FROM w WHERE w.o>=g.o) es FROM x, b, g WHERE g.lo+g.n=b.bt-x.delta),
  i AS MATERIALIZED (SELECT inv_items.id, COALESCE(qty,0) qty, COALESCE(cq,0) cq, COALESCE(qty,0)-COALESCE(cq,0) own, avg, COALESCE(val,0) val, x.delta, x.ref, uv, uf, av0, ea, es, b.*,
      CASE WHEN x.delta>=0 THEN -MIN(x.delta, uc) WHEN bn+bc>0 THEN MIN(COALESCE(cq,0), MIN(ac, bc)+MAX(0, MIN(-x.delta-bn-bc, COALESCE(cq,0)-bc)))
        ELSE MIN(COALESCE(cq,0), MAX(0, -x.delta-(CASE WHEN x.back<>'' AND NOT EXISTS (SELECT 1 FROM inv_moves c WHERE c.item=x.item AND c.consign=1 AND c.sup=x.back) THEN MAX(0, COALESCE(qty,0)-COALESCE(cq,0)) ELSE 0 END))) END u
    FROM x, b, y, inv_items LEFT JOIN e WHERE inv_items.id=x.item),
  /* o0, v0, av = the item an issue is taken from: without the units it takes again (k of the bn given back, worth bk; w1 stays) */
  j AS MATERIALIZED (SELECT *, again AND avg IS NOT NULL re, CASE WHEN again THEN own-bn ELSE own END o0, CASE WHEN again THEN val-bv-cv ELSE val END v0, CASE WHEN again THEN a0 ELSE avg END av,
      CASE WHEN again THEN k ELSE 0 END k1, CASE WHEN NOT again THEN 0 WHEN k=bn THEN bv ELSE av0 END bk
    FROM (SELECT *, delta+u mq, MIN(-delta-u, bn) k, delta+u<0 AND bn>0 AND a0 IS NOT NULL again FROM i)),
  /* fz = the units the item (o0, v0) is short of without a value, where units come back (c1 = how many); fc = how many of those they cover */
  f AS MATERIALIZED (SELECT *, bn-k1 g1, bv-bk w1, CASE WHEN re THEN bn-k1 ELSE mq END c1, CASE WHEN ref<>'' AND o0<0 AND av>0 AND (CASE WHEN re THEN bn-k1 ELSE mq END)>0 THEN MAX(0, -o0-MAX(0, CAST(ROUND(-v0*1.0/av) AS INTEGER))) ELSE 0 END fz FROM j),
  h AS MATERIALIZED (SELECT *, MIN(fz, MAX(0, c1-(CASE WHEN uf=1 AND mq>0 THEN 0 ELSE MAX(0, -o0-fz) END))) fc FROM f),
  m AS MATERIALIZED (SELECT *, CASE WHEN avg IS NULL THEN NULL
      WHEN mq<0 THEN -bk-(CASE WHEN -mq=k1 THEN 0 WHEN o0+mq+k1<=0 THEN MAX(0, v0)+CAST(ROUND((-mq-k1-MAX(0, o0))*av) AS INTEGER) ELSE CAST(ROUND((-mq-k1)*av) AS INTEGER) END)
      WHEN mq>0 AND uv IS NOT NULL AND uf=0 THEN CAST(ROUND(uv*1.0*(mq-fc)/mq) AS INTEGER)
      WHEN mq>0 AND ref='' AND own<0 AND own+mq>=0 THEN CAST(ROUND((own+mq)*avg) AS INTEGER)-val
      ELSE CAST(ROUND((mq-fc)*avg) AS INTEGER) END v FROM h),
  /* s0 = the item o0 without its valueless shortage; gb, gv = own units given back and their value that it (s0, v0) now holds; covers = they came onto a shortage that has a cost */
  n AS MATERIALIZED (SELECT *, o0+fz s0, c1-fc gb, CASE WHEN re THEN w1 ELSE v END gv, ref<>'' AND o0+fz<0 AND c1>fc covers FROM m),
  t AS MATERIALIZED (SELECT *, CASE WHEN avg IS NULL THEN val WHEN re AND ea IS NOT NULL THEN val-es WHEN covers AND s0+gb>0 THEN CAST(ROUND((s0+gb)*(CASE WHEN gv>=0 THEN gv*1.0/gb ELSE av END)) AS INTEGER) WHEN covers THEN CAST(ROUND(v0*1.0*(s0+gb)/s0) AS INTEGER)
      WHEN re AND g1>0 THEN v0+w1 WHEN re THEN v0+bk+v ELSE val+v END v1 FROM n),
  z AS MATERIALIZED (SELECT id, qty, cq, avg, val, u, v, v1, CASE WHEN avg IS NULL THEN NULL WHEN re AND ea IS NOT NULL THEN ea WHEN covers THEN CASE WHEN gv>=0 AND s0+gb>0 THEN gv*1.0/gb ELSE av END
      WHEN s0>=0 AND gb<>0 AND s0+gb>0 AND v1>=0 AND ABS(gv-ROUND(gb*av))>(CASE WHEN re THEN 1 ELSE 0 END) THEN v1*1.0/(s0+gb) ELSE av END a1 FROM t) SELECT * FROM z)`;
function buildStockMoveOps(db, item, delta, type, by, note, ref, refName, x) {
  x = x || {}; const unit = x.unit || { cu: 0, val: null }; const at = nowIso(), id = uuid(), cover = uuid(), day = x.day || tehranDay(), back = type === 'ret' && !ref && x.sup || '', r = trimToLength(ref, 60), who = trimToLength(by, 60), move = [item, delta, r, back, id, cover, unit.cu, unit.val, unit.free ? 1 : 0];
  return [db.prepare(`INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,sup,inv,price,cost,val,day,cid,po,cu) SELECT ?, id, ?, qty+?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, avg, v, ?, ?, NULL, u FROM ${STOCK_MOVE_SQL}`)
    .bind(id, delta, delta, type, at, who, trimToLength(note, 300), r, trimToLength(refName, 200), x.sup || null, x.inv || null, day, x.cid || null, ...move),
    db.prepare(`INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,cost,val,day) SELECT ?, id, 0, qty+?, 'adj', ?, ?, ?, '', '', a1, v1-val-v, ? FROM ${STOCK_MOVE_SQL} WHERE v1-val-v<>0`).bind(cover, delta, at, who, RETURN_COVER_NOTE, day, ...move),
    db.prepare(`UPDATE inv_items SET (qty, cq, val, avg)=(SELECT qty+?, cq-u, v1, a1 FROM ${STOCK_MOVE_SQL}), upd=?, act=1 WHERE id=?`).bind(delta, ...move, at, item)];
}
// receipt line: moving weighted average (qty_before ≤ 0 → avg = price); S carries the item state across the lines of one invoice
function buildReceiptOps(db, S, it, n, price, FC, x) {
  const s = S[it.id] || (S[it.id] = { q: (Number(it.qty) || 0) - (Number(it.cq) || 0), v: Number(it.val) || 0, st: Number(it.val) || 0, a: it.avg === null || it.avg === undefined ? null : Number(it.avg) }); /* sec8 X2: owned units only */
  const ops = [], at = nowIso(), day = x.day || tehranDay(), ins = (id, d, type, cost, val, pr, note) => db.prepare('INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,sup,inv,price,cost,val,day,cid,po) VALUES (?,?,?,(SELECT qty FROM inv_items WHERE id=?),?,?,?,?,\'\',\'\',?,?,?,?,?,?,NULL,?)')
    .bind(id, it.id, d, it.id, type, at, trimToLength(x.by, 60), trimToLength(note, 300), x.sup || null, x.inv || null, pr, cost, val, day, x.po || null);
  let cost = null, val = null, rv = null;
  if (price !== null) {
    if (s.a === null) { const fc = getDefaultItemCost(FC, it); if (s.q > 0 && !fc) { s.v = s.q * price; rv = ins(uuid(), 0, 'adj', price, s.v, null, 'ارزش‌گذاری اولیه‌ی موجودی قبلی (بدون قیمت)'); } else s.v = s.q * fc; }
    cost = price; val = n * price; s.a = s.q <= 0 ? price : (s.v + val) / (s.q + n);
  } else if (s.a !== null) { cost = s.a; val = Math.round(n * s.a); }
  const q0 = s.q; if (val !== null) s.v += val; s.q += n;
  // a receipt on a shortage: the units that were short were consumed at this cost (the average, when no price is typed), so the item value is reset to
  // qty × that cost; the books already carry the shortage at its cost, so this row holds only the difference
  if (cost !== null && q0 < 0) { const corr = Math.round(s.q * s.a) - s.v; if (corr) { s.v += corr; ops.push(ins(uuid(), 0, 'adj', cost, corr, null, 'تسویه‌ی کسری قبلی با قیمت این رسید')); } }
  const dv = val === null && s.a === null ? 0 : s.v - s.st; s.st = s.v;
  if (rv) ops.push(rv);
  ops.push(db.prepare('UPDATE inv_items SET qty=COALESCE(qty,0)+?, val=COALESCE(val,0)+?, avg=?, upd=?, act=1 WHERE id=?').bind(n, dv, s.a, at, it.id));
  ops.push(ins(uuid(), n, 'in', cost, val, price, x.note));
  return ops;
}
function getValidReceiptDay(v) { const td = tehranDay(); if (!v) return td; if (!isDay(v) || v > td || v < addDays(-30)) return ''; return v; }
async function getSupplier(db, id) { if (!id) return null; return db.prepare('SELECT * FROM inv_sup WHERE id=?').bind(trimToLength(id, 60)).first(); }
const INV_RET_SUP = 'این قلم هم کالای خودمان دارد و هم امانی؛ تأمین‌کننده را انتخاب کنید.';
async function recordStockMove(db, req) { /* the count is checked before the item is looked up */
  const type = ['in', 'out', 'adj', 'ret', 'waste'].includes(req.type) ? req.type : '';
  if (!type) return { ok: false, error: 'نوع جابه‌جایی مشخص نیست.' };
  /* fix7e: a stock move with a wrong count is refused before the item is looked up (no empty item is created) */
  if (!req.item && req.spec) { const n = parseInt(toEnglishDigits(req.n), 10); if (!isFinite(n) || n < 0 || n > 100000 || (type !== 'adj' && n === 0)) return { ok: false, error: 'تعداد را درست وارد کنید.' }; }
  let it = null;
  if (req.item) it = await db.prepare('SELECT * FROM inv_items WHERE id=?').bind(String(req.item)).first();
  else if (req.spec) { const o = buildStockItemSpec(req.spec), e = checkStockItem(o); if (e) return { ok: false, error: e }; it = await findOrCreateStockItem(db, req.spec); }
  if (!it) return { ok: false, error: 'این قلم در انبار پیدا نشد.' };
  const n = parseInt(toEnglishDigits(req.n), 10);
  if (!isFinite(n) || n < 0 || n > 100000 || (type !== 'adj' && n === 0)) return { ok: false, error: 'تعداد را درست وارد کنید.' };
  const sup = req.sup ? await getSupplier(db, req.sup) : null; if (req.sup && !sup) return { ok: false, error: 'تأمین‌کننده پیدا نشد.' };
  if (type === 'ret' && !sup && Number(it.cq) > 0 && (Number(it.qty) || 0) > Number(it.cq)) return { ok: false, error: INV_RET_SUP }; /* whose units go back decides what is owed */
  if (type === 'waste' && !trimToLength(req.note, 300)) return { ok: false, error: 'دلیل ضایعات را بنویسید (مثلاً شکسته، آلوده، تاریخ گذشته).' };
  if (type === 'in') {
    const price = parseNonNegativeInteger(req.price); if (Number.isNaN(price)) return { ok: false, error: 'قیمت واحد را درست وارد کنید.' };
    const day = getValidReceiptDay(req.day); if (!day) return { ok: false, error: 'تاریخ رسید باید امروز یا حداکثر ۳۰ روز قبل باشد.' };
    const ops = buildReceiptOps(db, {}, it, n, price, await loadDefaultItemCosts(db), { by: req.by, note: req.note, sup: sup ? sup.id : null, inv: trimToLength(req.inv, 40) || null, day });
    await db.batch([...ops, bumpInventoryVersion(db)]);
  } else {
    const delta = type === 'adj' ? n - (Number(it.qty) || 0) : -n;
    if (type === 'adj' && delta === 0) return { ok: true, id: it.id, qty: it.qty };
    await db.batch([...buildStockMoveOps(db, it.id, delta, type, req.by, req.note, '', '', { sup: sup ? sup.id : null, inv: trimToLength(req.inv, 40) || null }), bumpInventoryVersion(db)]);
  }
  const r = await db.prepare('SELECT qty FROM inv_items WHERE id=?').bind(it.id).first();
  return { ok: true, id: it.id, qty: r.qty };
}
async function getInventory(db, ver, role) {
  const v = (await kvGet(db, 'iver')) || '0';
  if (ver && String(ver) === v) return { ok: true, same: true, ver: v };
  const since = new Date(Date.now() - 30 * 864e5).toISOString(), P = !!ROLES_SEEING_STOCK_PRICES[role];
  const [it, mv, us, sp] = await db.batch([
    db.prepare('SELECT id,kind,b,sys,d,l,name,unit,min,qty,upd,avg,cq,val FROM inv_items WHERE act=1 OR qty<>0'),
    db.prepare('SELECT m.id,m.item,m.delta,m.qty,m.type,m.at,m.by,m.note,m.ref,m.refName,m.sup,m.inv,m.price,m.cost,m.val,m.day FROM inv_moves m ORDER BY m.at DESC LIMIT 300'),
    db.prepare(`SELECT item, -SUM(delta) AS n FROM inv_moves WHERE ${INV_USED} AND at>=? GROUP BY item`).bind(since),
    db.prepare('SELECT id,name,phone,note,act FROM inv_sup ORDER BY name')]);
  /* val = the value the item holds (the stock report shows the same figure), only for the roles that see prices */
  const items = it.results.map(x => { const o = Object.assign({}, x); if (P) { o.avg = o.avg === null ? null : Math.round(o.avg); o.val = Number(o.val) || 0; } else { delete o.avg; delete o.val; } return o; });
  const moves = mv.results.map(m => { const o = Object.assign({}, m); if (!P) { delete o.sup; delete o.inv; delete o.price; delete o.cost; delete o.val; } else if (o.cost !== null) o.cost = Math.round(o.cost); return o; });
  return Object.assign({ ok: true, ver: v, items, moves, usage: us.results }, P ? { sups: sp.results, price: 1 } : {});
}
