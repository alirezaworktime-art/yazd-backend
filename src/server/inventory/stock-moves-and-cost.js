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
   cu = the supplier's (consigned) units in the move: an issue takes them first (a return to another supplier takes our own first); what comes back with a ref (patient or loan) puts back the ones that ref
   took, as a negative cu, so the debt to the supplier and the clinic's own value are right again.
   Value of the move (mq = its own units):
   - an issue that leaves stock: units × average;
   - an issue that empties the item or goes below zero: the value still on the item, and the average for every unit the stock did not have. A shortage is
     so carried below zero at its cost, the use has its cost at once, and the receipt that covers the shortage brings the value back;
   - units a ref gives back: the value they left with (the share of what that ref still holds of the item), not today's average; units the same ref
     takes again after that (a session saved again, a restored file) before anything else moved the item: the value they came back with. Once another
     row of the item is written (a receipt, another patient, a count) what came back is part of the average, and a later use of that ref costs the average;
   - a count that finds stock where the books had a shortage: the units on the shelf × average, as a receipt does;
   - anything else that comes in: units × average.
   A use recorded below zero before this rule has no value (hz): given back while the item is still short it returns that, after a receipt settled the
   shortage the average. When the value of a move is not its units × average and stock is left, the average follows the value, as with a receipt.
   Units a ref gives back onto a shortage cover it, as a receipt does: the short units were consumed at the value of the units that came back, so a row
   of its own («تسویه‌ی کسری قبلی با ارزش واحدهای برگشتی») holds the difference to what the books carried the shortage at. What is left on the shelf
   is worth what came back (the average follows); a shortage that stays keeps its share of the value it was carried at. */
function buildStockMoveOps(db, item, delta, type, by, note, ref, refName, x) {
  x = x || {}; const at = nowIso(), id = uuid(), cover = uuid(), day = x.day || tehranDay(), back = type === 'ret' && !ref && x.sup || '', r = trimToLength(ref, 60);
  const ORD = a => `${a}.at||printf('%012d',${a}.rowid)`, OWN = a => `${a}.delta+COALESCE(${a}.cu,0)`, HAD = 'COALESCE(inv_items.qty,0)-COALESCE(inv_items.cq,0)';
  return [db.prepare(`INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,sup,inv,price,cost,val,day,cid,po,cu) SELECT ?, id, ?, COALESCE(qty,0)+?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, avg, CASE WHEN avg IS NULL THEN NULL
        WHEN mq<0 AND own+mq<=0 THEN -MAX(0, COALESCE(val,0))-CAST(ROUND((-mq-MAX(0, own))*avg) AS INTEGER)
        WHEN mq<0 AND bn>0 AND hx=0 THEN -(CASE WHEN -mq<=bn THEN CAST(ROUND(bv*1.0*(-mq)/bn) AS INTEGER) ELSE bv+CAST(ROUND((-mq-bn)*avg) AS INTEGER) END)
        WHEN mq>0 AND hn>0 AND hx=0 AND (own<0 OR hz=0) THEN CASE WHEN mq<=hn THEN CAST(ROUND(hv*1.0*mq/hn) AS INTEGER) ELSE hv+CAST(ROUND((mq-hn)*avg) AS INTEGER) END
        WHEN mq>0 AND ?='' AND own<0 AND own+mq>=0 THEN CAST(ROUND((own+mq)*avg) AS INTEGER)-COALESCE(val,0)
        ELSE CAST(ROUND(mq*avg) AS INTEGER) END, ?, ?, NULL, u
      FROM (SELECT t.*, ?+u mq FROM (SELECT inv_items.*, ${HAD} own, CASE WHEN ?<0 THEN MIN(MAX(0, -?-(CASE WHEN ?<>'' AND NOT EXISTS (SELECT 1 FROM inv_moves c WHERE c.item=inv_items.id AND c.consign=1 AND c.sup=?) THEN MAX(0, ${HAD}) ELSE 0 END)), COALESCE(cq,0)) ELSE -MIN(?, MAX(0, COALESCE((SELECT SUM(m.cu) FROM inv_moves m WHERE m.item=inv_items.id AND m.ref=? AND m.ref<>''),0))) END u, h.*
        FROM inv_items, (SELECT COALESCE(-SUM(g),0) hn, COALESCE(-SUM(COALESCE(val,0)),0) hv, COALESCE(SUM(val IS NULL AND g<>0),0) hx, COALESCE(SUM(g<0 AND val>=0 AND cost>0),0) hz, COALESCE(SUM(CASE WHEN o>e AND o>f THEN g ELSE 0 END),0) bn, COALESCE(SUM(CASE WHEN o>e AND o>f THEN COALESCE(val,0) ELSE 0 END),0) bv
          FROM (SELECT ${OWN('m')} g, m.val, m.cost, ${ORD('m')} o, COALESCE((SELECT MAX(${ORD('n')}) FROM inv_moves n WHERE n.item=m.item AND n.ref=m.ref AND ${OWN('n')}<0 AND ${ORD('n')}<(SELECT MAX(${ORD('p')}) FROM inv_moves p WHERE p.item=m.item AND p.ref=m.ref AND ${OWN('p')}>0)),'') e,
              COALESCE((SELECT MAX(${ORD('x')}) FROM inv_moves x WHERE x.item=m.item AND COALESCE(x.ref,'')<>m.ref),'') f
            FROM inv_moves m WHERE m.item=? AND m.ref=? AND m.ref<>'')) h WHERE id=?) t)`)
    .bind(id, delta, delta, type, at, trimToLength(by, 60), trimToLength(note, 300), r, trimToLength(refName, 200), x.sup || null, x.inv || null, r, day, x.cid || null, delta, delta, delta, back, back, delta, r, item, r, item),
    db.prepare(`INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,cost,val,day) SELECT ?, item, 0, qty, 'adj', at, by, ?, '', '', u, t-v0-v, day
      FROM (SELECT s.*, CASE WHEN own+g>0 THEN CAST(ROUND((own+g)*u) AS INTEGER) ELSE CAST(ROUND(v0*1.0*(own+g)/own) AS INTEGER) END t
        FROM (SELECT m.item, m.qty, m.at, m.by, m.day, m.val v, ${OWN('m')} g, ${HAD} own, COALESCE(inv_items.val,0) v0, CASE WHEN m.val>0 AND ${HAD}+${OWN('m')}>0 THEN m.val*1.0/(${OWN('m')}) ELSE inv_items.avg END u
          FROM inv_moves m, inv_items WHERE m.id=? AND inv_items.id=m.item AND m.ref<>'' AND m.val IS NOT NULL AND inv_items.avg IS NOT NULL AND ${OWN('m')}>0 AND ${HAD}<0) s) WHERE t-v0-v<>0`).bind(cover, 'تسویه‌ی کسری قبلی با ارزش واحدهای برگشتی', id),
    db.prepare(`UPDATE inv_items SET qty=COALESCE(qty,0)+?, cq=COALESCE(cq,0)-COALESCE((SELECT cu FROM inv_moves WHERE id=?),0), val=COALESCE(val,0)+COALESCE((SELECT SUM(val) FROM inv_moves WHERE id IN (?,?)),0),
      avg=COALESCE((SELECT (COALESCE(inv_items.val,0)+m.val)*1.0/(${HAD}+${OWN('m')}) FROM inv_moves m WHERE m.id=? AND m.val IS NOT NULL AND inv_items.avg IS NOT NULL AND m.val<>CAST(ROUND((${OWN('m')})*inv_items.avg) AS INTEGER)
        AND ${HAD}>=0 AND ${HAD}+${OWN('m')}>0 AND COALESCE(inv_items.val,0)+m.val>0),
        (SELECT m.val*1.0/(${OWN('m')}) FROM inv_moves m WHERE m.id=? AND m.ref<>'' AND m.val>0 AND inv_items.avg IS NOT NULL AND ${HAD}<0 AND ${HAD}+${OWN('m')}>0), avg), upd=?, act=1 WHERE id=?`).bind(delta, id, id, cover, id, id, at, item)];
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
