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
  for (const c of ['avg REAL', 'val INTEGER', 'mto TEXT']) /* mto: the item that holds the stock of this one since «تطبیق با فهرست جراحی» (getMergedItemHolder) */ { try { await db.prepare('ALTER TABLE inv_items ADD COLUMN ' + c).run(); } catch (e) { } }
  try { await db.batch([db.prepare('CREATE INDEX IF NOT EXISTS inv_moves_day ON inv_moves(day)'), db.prepare('CREATE INDEX IF NOT EXISTS inv_moves_item ON inv_moves(item, day)'), db.prepare('CREATE INDEX IF NOT EXISTS inv_moves_ref ON inv_moves(ref)'), db.prepare('CREATE INDEX IF NOT EXISTS inv_po_line_po ON inv_po_line(po)')]); } catch (e) { }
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
/* the rows of an item and of the items that were merged into it, for a query over inv_items as the holder; the supplier's units of a merged item only when the holder has the same supplier */
const ITEM_AND_MERGED = `(SELECT x.id FROM inv_items x WHERE x.id=inv_items.id OR (x.mto=inv_items.id AND COALESCE(x.csup,'')=COALESCE(inv_items.csup,'')))`;
const INV_USED = `(type='use' OR (type='out' AND COALESCE(ref,'') NOT LIKE 'loan:%') OR (type='ret' AND COALESCE(ref,'')<>''))`;
/* the units used per item, for a condition on the moves. What an item used before it was merged into another one counts for the item that holds the stock now: a give-back is written there, so it lowers the use it takes back */
const buildUsedPerItemSql = when => `SELECT COALESCE(i.mto, m.item) AS item, -SUM(m.delta) AS n FROM inv_moves m LEFT JOIN inv_items i ON i.id=m.item WHERE ${INV_USED} AND ${when} GROUP BY COALESCE(i.mto, m.item)`;
/* issue / adjustment: unit cost = moving average at that moment; the move that empties the item takes the whole remaining value. Units taken beyond the stock cost the average too: the item then holds a
   value below zero, which the next receipt or a count settles. Of an item without a price yet they have no value (null, «بدون قیمت»).
   cu = the supplier's (consigned) units in the move: an issue takes them first (a return to another supplier takes our own first); what comes back with a ref (patient or loan) puts back the ones that ref
   took, as a negative cu, so the debt to the supplier and the clinic's own value are right again. Only the clinic's own units (delta + cu) have a value.
   What the storekeeper issued for a patient (type 'out') is not what a session took: a give-back of the patient does not count it, taking the issue back names its own row.
   x.id: the id of the new row; x.cu: the supplier's units of the move when the caller knows them; x.val: the value of its own units when the caller knows it (what comes back is worth what it left with: readGiveBackValues), see buildKnownValueOps;
   x.worth: what they are worth in the store when that is not x.val (a settled unit of the supplier, splitSettledUnits).
   An item that was merged into another one never moves again: its move is written on the item that holds the stock (mto). */
function buildStockMoveOps(db, item, delta, type, by, note, ref, refName, x) {
  x = x || {}; const at = nowIso(), id = x.id || uuid(), day = x.day || tehranDay(), back = type === 'ret' && !ref && x.sup || '', known = x.val !== undefined && x.val !== null, cu = x.cu === undefined || x.cu === null ? null : x.cu;
  /* o0, o1 = the clinic's own units before and after, om = those of the move */
  return [db.prepare(`INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,sup,inv,price,cost,val,day,cid,po,cu) SELECT ?, id, ?, COALESCE(qty,0)+?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, avg, ${known ? '?' : `CASE WHEN avg IS NULL THEN NULL WHEN om=0 THEN 0
        WHEN (o0>=0 AND o1<=0) OR (o0<0 AND o1>=0) THEN CAST(ROUND(o1*avg) AS INTEGER)-COALESCE(val,0) WHEN o0<0 AND om>0 THEN MAX(0, MIN(CAST(ROUND(om*avg) AS INTEGER), -COALESCE(val,0))) ELSE CAST(ROUND(om*avg) AS INTEGER) END`}, ?, ?, NULL, u
      FROM (SELECT *, o0+om o1 FROM (SELECT *, COALESCE(qty,0)-COALESCE(cq,0) o0, ?+u om FROM (SELECT *, ${cu !== null ? 'MIN(?, COALESCE(cq,0))' : `CASE WHEN ?<0 THEN MIN(MAX(0, -?-(CASE WHEN ?<>'' AND NOT EXISTS (SELECT 1 FROM inv_moves c WHERE c.item=inv_items.id AND c.consign=1 AND c.sup=?) THEN MAX(0, COALESCE(qty,0)-COALESCE(cq,0)) ELSE 0 END)), COALESCE(cq,0)) ELSE -MIN(?, MAX(0, COALESCE((SELECT SUM(m.cu) FROM inv_moves m WHERE m.item IN ${ITEM_AND_MERGED} AND m.ref=? AND m.ref<>'' AND (m.type<>'out' OR m.ref LIKE 'loan:%')),0))) END`} u FROM inv_items WHERE id=(SELECT COALESCE(mto,id) FROM inv_items WHERE id=?))))`)
    .bind(id, delta, delta, type, at, trimToLength(by, 60), trimToLength(note, 300), trimToLength(ref, 60), trimToLength(refName, 200), x.sup || null, x.inv || null, ...(known ? [x.val] : []), day, x.cid || null, delta, ...(cu !== null ? [cu] : [delta, delta, back, back, delta, trimToLength(ref, 60)]), item),
    db.prepare('UPDATE inv_items SET qty=COALESCE(qty,0)+?, cq=COALESCE(cq,0)-COALESCE((SELECT cu FROM inv_moves WHERE id=?),0), val=COALESCE(val,0)+COALESCE((SELECT val FROM inv_moves WHERE id=?),0), upd=?, act=1 WHERE id=(SELECT COALESCE(mto,id) FROM inv_items WHERE id=?)').bind(delta, id, id, at, item),
    ...(known ? buildKnownValueOps(db, item, id, x.val, { at, by, day, worth: x.worth, ref, refName }) : [])];
}
/* after a move whose value is not «units × average of now» (row id, value v; x.worth: another value for the store): the average follows it, as with a receipt. Where the item would be left with a value that does not fit its units (an empty or
   short stock, a unit that left without a value) the difference gets a row of its own, like the one of a receipt after a shortage, so the value of the item stays the sum of its rows */
const KNOWN_VALUE_NOTE = 'تطبیق ارزش موجودی با کالای برگشتی';
function buildKnownValueOps(db, item, id, v0, x) {
  const own = Number(x.worth) || 0, v = own || v0, more = Math.round(v - v0);
  const S = `(SELECT *, CASE WHEN o1>0 AND om>0 AND (o0<=0 OR avg IS NULL) AND v>0 THEN v/om WHEN o1>0 AND o0>0 AND v<>0 AND o0*avg+v>0 THEN (o0*avg+v)/o1 ELSE avg END a1 FROM (SELECT *, o1-om o0 FROM (SELECT i.*, COALESCE(i.qty,0)-COALESCE(i.cq,0) o1, m.delta+COALESCE(m.cu,0) om, ?*1.0 v FROM inv_items i JOIN inv_moves m ON m.id=? WHERE i.id=(SELECT COALESCE(mto,id) FROM inv_items WHERE id=?))) WHERE om<>0)`;
  const T = `CAST(ROUND(CASE WHEN o1>0 AND o0>=0 AND v=0 THEN COALESCE(val,0)+om*COALESCE(avg,0) WHEN o1>0 AND o0>0 AND avg IS NOT NULL AND COALESCE(val,0)+${more}>0 THEN COALESCE(val,0)+${more} ELSE o1*COALESCE(a1,0) END) AS INTEGER)`, B = [v, id, item];
  return [db.prepare(`INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,price,cost,val,day) SELECT ?, id, 0, qty, 'adj', ?, ?, ?, ?, ?, ?, a1, ${T}-COALESCE(val,0), ? FROM ${S} WHERE ${T}<>COALESCE(val,0)`).bind(own ? CONSIGN_OWN_ID + id : uuid(), x.at, trimToLength(x.by, 60), own ? CONSIGN_OWN_NOTE : KNOWN_VALUE_NOTE, own ? trimToLength(x.ref, 60) : '', own ? trimToLength(x.refName, 200) : '', own ? Math.abs(own) : null, x.day, ...B),
    db.prepare(`UPDATE inv_items SET (val, avg)=(SELECT ${T}, a1 FROM ${S}) WHERE id=(SELECT COALESCE(mto,id) FROM inv_items WHERE id=?) AND EXISTS (SELECT 1 FROM ${S})`).bind(...B, item, ...B)];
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
  // a receipt that covers an earlier deficit: the missing units were consumed at this price, so the item value is reset to qty × price
  if (price !== null && q0 < 0) { const corr = Math.round(s.q * s.a) - s.v; if (corr) { s.v += corr; ops.push(ins(uuid(), 0, 'adj', price, corr, null, 'تسویه‌ی کسری قبلی با قیمت این رسید')); } }
  const dv = val === null && s.a === null ? 0 : s.v - s.st; s.st = s.v;
  if (rv) ops.push(rv);
  ops.push(db.prepare('UPDATE inv_items SET qty=COALESCE(qty,0)+?, val=COALESCE(val,0)+?, avg=?, upd=?, act=1 WHERE id=?').bind(n, dv, s.a, at, it.id));
  ops.push(ins(uuid(), n, 'in', cost, val, price, x.note));
  return ops;
}
function getValidReceiptDay(v) { const td = tehranDay(); if (!v) return td; if (!isDay(v) || v > td || v < addDays(-30)) return ''; return v; }
async function getSupplier(db, id) { if (!id) return null; return db.prepare('SELECT * FROM inv_sup WHERE id=?').bind(trimToLength(id, 60)).first(); }
const INV_RET_SUP = 'این قلم هم کالای خودمان دارد و هم امانی؛ تأمین‌کننده را انتخاب کنید.';
/* «خروج کالا»: the storekeeper takes several items out in one entry, for a patient's file or for the clinic: covers, healings and consumables. Fixtures leave with the surgery session (or from the sheet of the item).
   The rows of one entry share a cid; the ref is the file. A count above the stock is only a warning of the page: the stock may go below zero until the next count. */
async function recordStockExit(db, req) {
  const L = Array.isArray(req.lines) ? req.lines : [], P = []; if (!L.length) return { ok: false, error: 'هیچ قلمی انتخاب نشده است.' }; if (L.length > 100) return { ok: false, error: 'در هر ثبت حداکثر ۱۰۰ ردیف.' };
  for (const [k, x] of L.entries()) { const row = 'ردیف ' + (k + 1) + ': ', n = parseInt(toEnglishDigits(x && x.n), 10);
    if (!isFinite(n) || n <= 0 || n > 100000) return { ok: false, error: row + 'تعداد را درست وارد کنید.' };
    const it = x.item ? await getMergedItemHolder(db, await db.prepare('SELECT * FROM inv_items WHERE id=?').bind(trimToLength(x.item, 60)).first()) : null, o = x.item ? it : buildStockItemSpec(x.spec);
    if (!o || (!it && o.kind === 'other')) return { ok: false, error: row + 'این قلم در انبار پیدا نشد.' };
    if (o.kind === 'fix') return { ok: false, error: row + 'فیکسچر با ثبت جراحی کم می‌شود؛ خروج دستی آن از برگه‌ی همان قلم است.' };
    const e = it ? '' : checkStockItem(o); if (e) return { ok: false, error: row + e };
    P.push({ it, spec: x.spec, n }); }
  const plan = trimToLength(req.plan, 60), file = plan ? await getRow(db, plan) : null; if (plan && !file) return { ok: false, error: 'پرونده‌ی بیمار پیدا نشد.' };
  const N = {}; for (const p of P) { const id = (p.it || await findOrCreateStockItem(db, p.spec)).id; N[id] = (N[id] || 0) + p.n; }
  const cid = uuid(); await db.batch([...Object.keys(N).flatMap(id => buildStockMoveOps(db, id, -N[id], 'out', req.by, req.note, file ? file.id : '', file ? file.name : '', { cid })), bumpInventoryVersion(db)]);
  return { ok: true, cid, n: Object.keys(N).length };
}
/* «برگشت» of a wrong issue: the whole entry comes back once, in rows of its own beside the wrong ones. The id of a row is made from the row it takes back, so a second one cannot be written. */
async function takeBackStockExit(db, req) {
  const cid = trimToLength(req.cid, 60), load = async () => (await db.prepare(`SELECT m.*, o.csup own, h.csup hold FROM inv_moves m JOIN inv_items o ON o.id=m.item JOIN inv_items h ON h.id=COALESCE(o.mto,o.id) WHERE m.cid=? AND m.type='out' ORDER BY m.rowid`).bind(cid).all()).results, R = cid ? await load() : [];
  if (!R.length) return { ok: false, error: 'این خروج پیدا نشد.' };
  const DONE = { ok: false, error: 'این خروج قبلاً برگشت خورده است.' }, isBack = m => Number(m.delta) > 0; if (R.some(isBack)) return DONE;
  const P = []; for (const m of R) { const cu = (m.own || '') === (m.hold || '') ? Number(m.cu) || 0 : 0, one = [{ n: -Number(m.delta), x: { cu: -cu, val: m.val === null || m.val === undefined ? null : -Number(m.val) } }];
    (cu ? splitSettledUnits(one, await readSettledUnits(db, m.item, m.ref || '', m.id)) : one).forEach((p, i) => P.push({ m, n: p.n, x: Object.assign(p.x, { cid, id: 'back:' + m.id + (i ? ':' + i : '') }) })); }
  try { await db.batch([...P.flatMap(({ m, n, x }) => buildStockMoveOps(db, m.item, n, 'out', req.by, 'برگشت خروج کالا' + (m.note ? ' — ' + m.note : ''), m.ref || '', m.refName || '', x)), bumpInventoryVersion(db)]); }
  catch (e) { if ((await load()).some(isBack)) return DONE; throw e; }
  return { ok: true, n: R.length };
}
async function recordStockMove(db, req) { /* the count is checked before the item is looked up */
  if (req.type === 'back') return takeBackStockExit(db, req); if (req.type === 'out' && req.lines) return recordStockExit(db, req);
  const type = ['in', 'out', 'adj', 'ret', 'waste'].includes(req.type) ? req.type : '';
  if (!type) return { ok: false, error: 'نوع جابه‌جایی مشخص نیست.' };
  /* fix7e: a stock move with a wrong count is refused before the item is looked up (no empty item is created) */
  if (!req.item && req.spec) { const n = parseInt(toEnglishDigits(req.n), 10); if (!isFinite(n) || n < 0 || n > 100000 || (type !== 'adj' && n === 0)) return { ok: false, error: 'تعداد را درست وارد کنید.' }; }
  let it = null;
  if (req.item) it = await db.prepare('SELECT * FROM inv_items WHERE id=?').bind(String(req.item)).first();
  else if (req.spec) { const o = buildStockItemSpec(req.spec), e = checkStockItem(o); if (e) return { ok: false, error: e }; it = await findOrCreateStockItem(db, req.spec); }
  if (!it) return { ok: false, error: 'این قلم در انبار پیدا نشد.' };
  if (it.mto) { if (type === 'adj') return { ok: false, error: MERGED_ITEM_COUNT }; it = await getMergedItemHolder(db, it); }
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
    await db.batch([...buildStockMoveOps(db, it.id, delta, type, req.by, req.note, '', '', { sup: sup ? sup.id : null, inv: trimToLength(req.inv, 40) || null, cid: type === 'out' ? uuid() : null }), bumpInventoryVersion(db)]);
  }
  const r = await db.prepare('SELECT qty FROM inv_items WHERE id=?').bind(it.id).first();
  return { ok: true, id: it.id, qty: r.qty };
}
async function getInventory(db, ver, role) {
  const v = (await kvGet(db, 'iver')) || '0';
  if (ver && String(ver) === v) return { ok: true, same: true, ver: v };
  const since = new Date(Date.now() - 30 * 864e5).toISOString(), P = !!ROLES_SEEING_STOCK_PRICES[role];
  const [it, mv, us, sp] = await db.batch([
    db.prepare('SELECT id,kind,b,sys,d,l,name,unit,min,qty,upd,avg,cq FROM inv_items WHERE act=1 OR qty<>0'),
    db.prepare('SELECT m.id,m.item,m.delta,m.qty,m.type,m.at,m.by,m.note,m.ref,m.refName,m.sup,m.inv,m.price,m.cost,m.val,m.day,m.cid FROM inv_moves m ORDER BY m.at DESC LIMIT 300'),
    db.prepare(buildUsedPerItemSql('m.at>=?')).bind(since),
    db.prepare('SELECT id,name,phone,note,act FROM inv_sup ORDER BY name')]);
  const items = it.results.map(x => { const o = Object.assign({}, x); if (P) o.avg = o.avg === null ? null : Math.round(o.avg); else delete o.avg; return o; });
  const moves = mv.results.map(m => { const o = Object.assign({}, m); if (!P) { delete o.sup; delete o.inv; delete o.price; delete o.cost; delete o.val; } else if (o.cost !== null) o.cost = Math.round(o.cost); return o; });
  return Object.assign({ ok: true, ver: v, items, moves, usage: us.results }, P ? { sups: sp.results, price: 1 } : {});
}
