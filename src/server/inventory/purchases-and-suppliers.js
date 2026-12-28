/* purchase receipts, suppliers, the purchase budget and purchase orders */
// multi-line receipt (one invoice): validated first, then one atomic batch
async function recordStockReceipt(db, req) {
  const r = req.r && typeof req.r === 'object' ? req.r : {}, L = Array.isArray(r.lines) ? r.lines : [];
  if (!L.length) return { ok: false, error: 'حداقل یک ردیف وارد کنید.' }; if (L.length > 60) return { ok: false, error: 'حداکثر ۶۰ ردیف در یک رسید.' };
  const day = getValidReceiptDay(r.day); if (!day) return { ok: false, error: 'تاریخ رسید باید امروز یا حداکثر ۳۰ روز قبل باشد.' };
  let po = null; if (r.po) { po = await db.prepare('SELECT * FROM inv_po WHERE id=?').bind(trimToLength(r.po, 60)).first(); if (!po) return { ok: false, error: 'سفارش خرید پیدا نشد.' }; await correctPurchaseOrderStatuses(db, [po]); if (po.st === 'cancel' || po.st === 'received') return { ok: false, error: 'این سفارش خرید ' + (po.st === 'cancel' ? 'لغو شده' : 'کامل دریافت شده') + ' است.' }; }
  const supId = po ? po.sup : r.sup; const sup = supId ? await getSupplier(db, supId) : null; if (supId && !sup) return { ok: false, error: 'تأمین‌کننده پیدا نشد.' };
  const invNo = trimToLength(r.inv, 40);
  if (invNo && sup && !r.again && await db.prepare(`SELECT id FROM inv_moves WHERE type='in' AND sup=? AND inv=? LIMIT 1`).bind(sup.id, invNo).first()) return { ok: false, dup: 1, error: 'این شماره فاکتور برای این تأمین‌کننده قبلاً ثبت شده است.' };
  const P = [];
  for (const [k, x] of L.entries()) {
    const n = parseInt(toEnglishDigits(x && x.n), 10), price = parseNonNegativeInteger(x && x.price), row = 'ردیف ' + (k + 1) + ': ';
    if (!isFinite(n) || n <= 0 || n > 100000) return { ok: false, error: row + 'تعداد را درست وارد کنید.' };
    if (Number.isNaN(price)) return { ok: false, error: row + 'قیمت واحد را درست وارد کنید.' };
    if (x.item) { const it = await db.prepare('SELECT * FROM inv_items WHERE id=?').bind(trimToLength(x.item, 60)).first(); if (!it) return { ok: false, error: row + 'قلم پیدا نشد.' }; P.push({ it, n, price }); }
    else if (x.spec) { const o = buildStockItemSpec(x.spec), e = checkStockItem(o); if (e) return { ok: false, error: row + e }; P.push({ spec: x.spec, n, price }); }
    else return { ok: false, error: row + 'قلم را انتخاب کنید.' };
  }
  /* a receipt form opened before the item was merged into the surgery list (invCat map): the order waits for the listed item now */
  if (po && P.some(p => p.it && p.it.act === 0)) { const W = (await loadPurchaseOrderLines(db, po.id)).filter(l => l.got < l.qty).map(l => l.item);
    const k = P.findIndex(p => p.it && p.it.act === 0 && !W.includes(p.it.id)); if (k >= 0) return { ok: false, error: 'ردیف ' + (k + 1) + ': این قلم با فهرست جراحی یکی شده است. «دریافت کالا» را از فهرست سفارش‌ها دوباره باز کنید.' }; }
  for (const p of P) p.it = p.it ? await getMergedItemHolder(db, p.it) : await findOrCreateStockItem(db, p.spec);
  const FC = await loadDefaultItemCosts(db), S = {}, ops = [], meta = { by: req.by, note: r.note, sup: sup ? sup.id : null, inv: invNo || null, day, po: po ? po.id : null };
  for (const p of P) ops.push(...buildReceiptOps(db, S, p.it, p.n, p.price, FC, meta));
  await db.batch([...ops, bumpInventoryVersion(db)]);
  if (po) await refreshPurchaseOrderStatus(db, po.id);
  return { ok: true, n: P.length, total: P.reduce((a, p) => a + (p.price || 0) * p.n, 0), id: P[0].it.id };
}
async function saveSupplier(db, req) {
  const s = req.s && typeof req.s === 'object' ? req.s : {}, name = trimToLength(s.name, 80);
  if (!name) return { ok: false, error: 'نام تأمین‌کننده را بنویسید.' };
  const old = s.id ? await getSupplier(db, s.id) : null; if (s.id && !old) return { ok: false, error: 'تأمین‌کننده پیدا نشد.' };
  if (!old) { const same = (await db.prepare('SELECT id, name FROM inv_sup').all()).results.find(x => normalizeText(x.name) === normalizeText(name)); if (same) return { ok: true, id: same.id, same: 1 }; }
  const id = old ? old.id : 's' + createRandomHex(6);
  await db.batch([db.prepare('INSERT OR REPLACE INTO inv_sup (id,name,phone,note,act,at) VALUES (?,?,?,?,?,?)').bind(id, name, trimToLength(toEnglishDigits(s.phone), 30), trimToLength(s.note, 200), s.act === false || s.act === 0 ? 0 : 1, old ? old.at : nowIso()), bumpInventoryVersion(db)]);
  return { ok: true, id };
}
async function savePurchaseBudget(db, req) {
  const R = (Array.isArray(req.rows) ? req.rows : []).slice(0, 600), ops = [];
  for (const r of R) { const m = String(r && r.month || ''), g = String(r && r.grp || ''); if (!/^\d{4}-\d{2}$/.test(m) || !STOCK_BUDGET_GROUPS.includes(g)) return { ok: false, error: 'ماه یا گروه نامعتبر است.' };
    const a = parseNonNegativeInteger(r.amount); if (Number.isNaN(a)) return { ok: false, error: 'مبلغ بودجه نامعتبر است.' };
    ops.push(a ? db.prepare('INSERT OR REPLACE INTO inv_budget (month,grp,amount) VALUES (?,?,?)').bind(m, g, a) : db.prepare('DELETE FROM inv_budget WHERE month=? AND grp=?').bind(m, g)); }
  if (!ops.length) return { ok: false, error: 'چیزی برای ذخیره نیست.' };
  await db.batch(ops); return { ok: true, n: ops.length };
}
/* purchase orders: open → partial → received (from the linked receipts) or cancel */
/* the received count of an item (got, the same on each of its lines in one order) is shared out over those lines in order; an excess stays on the last one */
function allocateReceivedToOrderLines(L) {
  const left = {}, n = {}; L.forEach(l => { left[l.item] = Number(l.got) || 0; n[l.item] = (n[l.item] || 0) + 1; });
  L.forEach(l => { l.got = --n[l.item] ? Math.min(l.qty, left[l.item]) : left[l.item]; left[l.item] -= l.got; });
  return L;
}
async function loadPurchaseOrderLines(db, id) {
  return allocateReceivedToOrderLines((await db.prepare(`SELECT l.*, COALESCE((SELECT SUM(delta) FROM inv_moves m WHERE m.po=l.po AND m.item=l.item AND m.type='in'),0) AS got FROM inv_po_line l WHERE l.po=? ORDER BY rowid`).bind(id).all()).results);
}
/* an order stored as received whose lines still wait for goods (closed too early by an older version) is partly received; nobody closes an order by hand, only «لغو» */
const INCOMPLETE_RECEIVED_ORDER_SQL = "st='received' AND EXISTS (SELECT 1 FROM inv_po_line l WHERE l.po=inv_po.id GROUP BY l.item HAVING SUM(l.qty)>COALESCE((SELECT SUM(m.delta) FROM inv_moves m WHERE m.po=inv_po.id AND m.item=l.item AND m.type='in'),0))";
async function correctPurchaseOrderStatuses(db, P) {
  if (P.some(p => p.st === 'received')) { const S = new Set((await db.prepare('SELECT id FROM inv_po WHERE ' + INCOMPLETE_RECEIVED_ORDER_SQL).all()).results.map(x => x.id)); P.forEach(p => { if (S.has(p.id)) p.st = 'partial'; }); }
  return P;
}
async function refreshPurchaseOrderStatus(db, id) {
  const po = await db.prepare('SELECT * FROM inv_po WHERE id=?').bind(id).first(); if (!po || po.st === 'cancel') return;
  const L = await loadPurchaseOrderLines(db, id);
  const any = await db.prepare(`SELECT COUNT(*) n FROM inv_moves WHERE po=? AND type='in'`).bind(id).first();
  const st = L.length && L.every(l => l.got >= l.qty) ? 'received' : (any && any.n ? 'partial' : 'open');
  if (st !== po.st) await db.prepare('UPDATE inv_po SET st=? WHERE id=?').bind(st, id).run();
}
async function runPurchaseOrderOp(db, req, role) {
  const op = String(req.op || 'list');
  if (op === 'list') { const L = (await db.prepare(`SELECT * FROM inv_po WHERE st IN ('open','partial') OR day>=? OR (${INCOMPLETE_RECEIVED_ORDER_SQL}) ORDER BY no DESC LIMIT 300`).bind(addDays(-120)).all()).results; return { ok: true, items: await correctPurchaseOrderStatuses(db, L) }; }
  if (op === 'get') { const po = await db.prepare('SELECT * FROM inv_po WHERE id=?').bind(trimToLength(req.id, 60)).first(); if (!po) return { ok: false, error: 'سفارش خرید پیدا نشد.' };
    const L = await loadPurchaseOrderLines(db, po.id); await correctPurchaseOrderStatuses(db, [po]);
    return { ok: true, po, lines: L }; }
  if (role !== 'inventory') return { ok: false, error: 'ثبت سفارش خرید فقط با ورود انباردار ممکن است.' };
  if (op === 'cancel') { const po = await db.prepare('SELECT * FROM inv_po WHERE id=?').bind(trimToLength(req.id, 60)).first(); if (!po) return { ok: false, error: 'سفارش خرید پیدا نشد.' };
    await correctPurchaseOrderStatuses(db, [po]); if (po.st === 'received') return { ok: false, error: 'سفارش کامل دریافت شده و لغو نمی‌شود.' };
    await db.prepare(`UPDATE inv_po SET st='cancel', note=? WHERE id=?`).bind(trimToLength((po.note ? po.note + ' — ' : '') + 'لغو: ' + trimToLength(req.note, 120), 300), po.id).run(); return { ok: true, id: po.id }; }
  if (op !== 'new') return { ok: false, error: 'عملیات نامعتبر' };
  const x = req.po && typeof req.po === 'object' ? req.po : {}, L = Array.isArray(x.lines) ? x.lines : [];
  const sup = await getSupplier(db, x.sup); if (!sup) return { ok: false, error: 'تأمین‌کننده را انتخاب کنید.' };
  if (!L.length || L.length > 60) return { ok: false, error: 'بین ۱ تا ۶۰ ردیف وارد کنید.' };
  const day = isDay(x.day) ? x.day : tehranDay(), due = isDay(x.due) ? x.due : ''; if (due && due < day) return { ok: false, error: 'تاریخ تحویل نباید قبل از تاریخ سفارش باشد.' };
  const P = [];
  for (const [k, l] of L.entries()) { const n = parseInt(toEnglishDigits(l && l.n), 10), price = parseNonNegativeInteger(l && l.price), row = 'ردیف ' + (k + 1) + ': ';
    if (!isFinite(n) || n <= 0 || n > 100000) return { ok: false, error: row + 'تعداد را درست وارد کنید.' }; if (Number.isNaN(price)) return { ok: false, error: row + 'قیمت را درست وارد کنید.' };
    if (l.item) { const it = await getMergedItemHolder(db, await db.prepare('SELECT * FROM inv_items WHERE id=?').bind(trimToLength(l.item, 60)).first()); if (!it) return { ok: false, error: row + 'قلم پیدا نشد.' }; P.push({ id: it.id, n, price }); }
    else if (l.spec) { const o = buildStockItemSpec(l.spec), e = checkStockItem(o); if (e) return { ok: false, error: row + e }; P.push({ spec: l.spec, n, price }); }
    else return { ok: false, error: row + 'قلم را انتخاب کنید.' }; }
  for (const p of P) if (!p.id) p.id = (await findOrCreateStockItem(db, p.spec)).id;
  const id = uuid(), mx = await db.prepare('SELECT MAX(no) m FROM inv_po').first(), no = ((mx && mx.m) || 0) + 1;
  await db.batch([db.prepare('INSERT INTO inv_po (id,no,sup,day,due,st,note,by,at) VALUES (?,?,?,?,?,?,?,?,?)').bind(id, no, sup.id, day, due, 'open', trimToLength(x.note, 300), trimToLength(req.by, 60), nowIso()),
    ...P.map(p => db.prepare('INSERT INTO inv_po_line (id,po,item,qty,price) VALUES (?,?,?,?,?)').bind(uuid(), id, p.id, p.n, p.price)), bumpInventoryVersion(db)]);
  return { ok: true, id, no };
}

/* ---- pa9: «خرید و بهای انبار» for the storekeeper — purchases + supplier balances (read only), inventory cost per patient
   (no revenue / profit / doctor shares), and item purchase costs (view + edit; the same fin_cost table the accountant edits) ---- */
async function runStorekeeperFinanceOp(db, req, role) {
  if (role !== 'inventory') return { ok: false, error: 'این بخش برای انباردار است.' };
  const op = String(req.op || ''), from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay();
  if (op === 'buy') {
    const j = await getJournal(db, { from, to, src: 'buy' }), v = await listPartyBalances(db, { acc: '2101', all: 1 });
    return { ok: true, from, to, more: j.more,
      buys: j.docs.map(d => ({ no: d.no, day: d.day, desc: d.desc, pname: ((d.lines || []).find(l => l.pname) || {}).pname || '', amount: (d.lines || []).reduce((a, l) => a + (Number(l.dr) || 0), 0) })),
      vendors: v.rows.map(r => ({ pname: r.pname || '', buy: r.cr || 0, paid: r.dr || 0, owe: -(r.bal || 0), last: r.last || '' })) };
  }
  if (op === 'cost') {
    const j = await getProfitReport(db, { from, to });
    return { ok: true, from, to, rows: j.rows.filter(r => r.imp).map(r => ({ name: r.name || '', docs: r.docs || '', imp: r.imp })).sort((a, b) => b.imp - a.imp) };
  }
  if (op === 'items' || op === 'costSave') {
    const kinds = (await db.prepare(`SELECT DISTINCT kind, b FROM inv_items WHERE kind IN ('fix','heal','cover','abut','other') ORDER BY kind, b`).all()).results;
    if (op === 'costSave') {
      const ok = {}; kinds.forEach(x => { ok[x.kind + ':' + (x.b || '')] = 1; });
      const rows = (Array.isArray(req.rows) ? req.rows : []).slice(0, 500).filter(r => r && ok[String(r.k)]);
      if (rows.length) await db.batch(rows.map(r => db.prepare('INSERT OR REPLACE INTO fin_cost (k,cost) VALUES (?,?)').bind(trimToLength(r.k, 80), parseNonNegativeAmount(r.cost))));
      return { ok: true, n: rows.length };
    }
    const co = (await db.prepare('SELECT * FROM fin_cost').all()).results;
    return { ok: true, kinds, costs: co };
  }
  return { ok: false, error: 'درخواست نامعتبر.' };
}
