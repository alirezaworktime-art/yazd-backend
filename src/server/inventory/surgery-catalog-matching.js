/* stocked fixtures the surgery catalog never reaches: map them or mark them «خارج از فهرست» */
const EXCLUDED_CATALOG_KEY = 'fx6b:invx';
async function runInventoryCatalogOp(db, req, role) {
  if (role !== 'inventory') return { ok: false, error: 'این بخش با ورود انباردار است.' };
  const op = ['list', 'map', 'out'].includes(req.op) ? req.op : 'list';
  const s = await readSettings(db), combos = new Map();
  for (const r of (Array.isArray(s.catalog) ? s.catalog : [])) for (const d of (r.d || [])) for (const l of (r.l || [])) { const sp = buildStockItemSpec({ kind: 'fix', b: r.b, sys: r.sys, d, l }); if (sp.b && sp.d && sp.l && !combos.has(sp.k)) combos.set(sp.k, { b: sp.b, sys: sp.sys, d: sp.d, l: sp.l, k: sp.k }); }
  const outS = new Set((parseJsonOr(await kvGet(db, EXCLUDED_CATALOG_KEY), []) || []).map(String));
  const saveOut = () => kvSet(db, EXCLUDED_CATALOG_KEY, JSON.stringify([...outS].slice(-2000)));
  if (op === 'out') {
    const it = await db.prepare("SELECT id FROM inv_items WHERE id=? AND kind='fix'").bind(trimToLength(req.item, 60)).first(); if (!it) return { ok: false, error: 'این قلم پیدا نشد.' };
    if (req.on) outS.add(it.id); else outS.delete(it.id); await db.batch([saveOut(), bumpInventoryVersion(db)]); return { ok: true };
  }
  if (op === 'map') {
    const it = await db.prepare('SELECT * FROM inv_items WHERE id=?').bind(trimToLength(req.item, 60)).first(); if (!it || it.kind !== 'fix') return { ok: false, error: 'این قلم پیدا نشد.' };
    const c = combos.get(buildStockItemSpec({ kind: 'fix', b: req.b, sys: req.sys, d: req.d, l: req.l }).k); if (!c) return { ok: false, error: 'این ترکیب در فهرست ایمپلنت‌های جراحی نیست.' };
    if (c.k === it.k) return { ok: true, same: 1 };
    const tg = await db.prepare('SELECT * FROM inv_items WHERE k=?').bind(c.k).first(), at = nowIso(), day = tehranDay(), by = trimToLength(req.by, 60);
    const note = 'تطبیق با فهرست جراحی: ' + [it.b, it.sys, (it.d || '') + '×' + (it.l || '')].filter(Boolean).join(' ') + ' ← ' + [c.b, c.sys, c.d + '×' + c.l].filter(Boolean).join(' ');
    const mv = (item, delta, qty, val, nt) => db.prepare('INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,val,day) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), item, delta, qty, 'adj', at, by, trimToLength(nt, 300), '', '', val, day);
    outS.delete(it.id);
    if (!tg) { await db.batch([db.prepare('UPDATE inv_items SET k=?, b=?, sys=?, d=?, l=?, upd=?, act=1 WHERE id=?').bind(c.k, c.b, c.sys, c.d, c.l, at, it.id), mv(it.id, 0, Number(it.qty) || 0, 0, note), saveOut(), bumpInventoryVersion(db)]); return { ok: true, id: it.id }; }
    /* units the old item holds, or is short of, without a price come over at the cost the reports hold them at (the cost table; without one the average of the listed item, as a receipt without a price does,
       or the listed item's cost in the table when it has no average either — valued first in a row of their own); the old item keeps that cost for its unpriced rows, so what leaves it and
       what it received cancel in every report, whatever the cost table says later. When nothing gives them a cost they move as units without a price (rows without a value; consigned
       units, which never have one, in a row of their own), and the listed item stays without an average. */
    const FC = await loadDefaultItemCosts(db), q = Number(it.qty) || 0, cq = Number(it.cq) || 0, o = q - cq, lq = Number(tg.qty) || 0, L = lq - (Number(tg.cq) || 0), costT = getDefaultItemCost(FC, tg);
    const bare = it.avg == null && o !== 0, listed = bare ? getDefaultItemCost(FC, it) : 0, est = bare ? listed || Number(tg.avg) || costT : 0, none = bare && !est;
    const v = bare ? Math.round(o * est) : Number(it.val) || 0, tq = lq + q, tcq = (Number(tg.cq) || 0) + cq, own = L + o, more = [], first = [];
    /* units the listed item itself holds, or is short of, without a price get the value the reports hold them at (its cost in the table; for units on the shelf without one the cost of the units
       that come over, in a row of their own, as a priced receipt does), so they keep it when the item gets an average. When no own units come over there is no such cost: they stay without a price */
    let la = tg.avg == null ? null : Number(tg.avg), lv = Number(tg.val) || 0;
    const over = !o || none ? null : v / o > 0 ? v / o : Number(it.avg) || 0; /* what a unit that comes over costs (0 = free of charge, null = not known) */
    if (la === null && L !== 0 && (costT || (L > 0 && over))) { la = costT || over; lv = Math.round(L * la); if (!costT) first.push(mv(tg.id, 0, lq, lv, 'ارزش‌گذاری اولیه‌ی موجودی قبلی (بدون قیمت)')); }
    /* one of the two is short and the other is not: the units cover the shortage as a receipt does. The short units were consumed at the cost of the units that cover them, the item is
       worth units × that cost and a row of its own holds the difference to what the books carried the shortage at. Otherwise the values add up and the average is value / units. */
    const known = la !== null ? la : L > 0 ? null : it.avg != null ? Number(it.avg) : est || null, cross = (L < 0 && o > 0) || (o < 0 && L > 0);
    const avg = L < 0 && o > 0 ? (over !== null ? over : known) : o < 0 && L > 0 ? known : own > 0 && (la !== null || (L <= 0 && !none)) ? (lv + v) / own : known;
    const tv = cross && avg !== null ? Math.round(own * avg) : lv + v, cover = tv - lv - v;
    const rows = (item, sign, after, nt) => none ? (cq ? [mv(item, sign * o, after - sign * cq, null, nt), mv(item, sign * cq, after, 0, nt)] : [mv(item, sign * q, after, null, nt)]) : [mv(item, sign * q, after, sign * v, nt)];
    /* consigned units keep their supplier and price; an item has one of each, so a merge that would change those of consigned units or of an open debt on the listed item (also one recorded without a price or supplier) is refused */
    /* the supplier's units that are lent out go with their open loan: back on the old item and out again on the listed one, so what is owed for them moves too and they return as the supplier's. Only as many as are still owed: a unit already settled is paid for.
       When the listed item holds, or owes for, units of another lot (supplier or price), the merge is not refused for the lent ones: their debt stays on the old item and they return as our own */
    const lent = (await db.prepare("SELECT m.ref, MAX(m.refName) who, SUM(m.cu) n FROM inv_moves m JOIN inv_loan l ON m.ref='loan:'||l.id WHERE m.item=? AND l.item=m.item AND l.st='open' GROUP BY m.ref HAVING SUM(m.cu)>0").bind(it.id).all()).results;
    let due = lent.length ? Math.max(0, (await getConsignmentState(db, it.id)).owed) : 0;
    for (const x of lent) { x.n = Math.min(Number(x.n), due); due -= x.n; }
    if (cq > 0 || lent.some(x => x.n)) { const a = await getConsignmentState(db, it.id), b = await getConsignmentState(db, tg.id);
      const otherLot = (Number(tg.cq) > 0 || b.owed > 0) && ((it.csup && it.csup !== tg.csup) || (a.price && a.price !== b.price));
      if (otherLot && cq > 0) return { ok: false, error: 'کالای امانی این دو قلم از دو تأمین‌کننده یا با دو قیمت است و یکی کردنشان بدهی امانی را عوض می‌کند. اول امانی قلم فهرست را تمام و تسویه کنید.' };
      if (otherLot) lent.forEach(x => { x.n = 0; }); else {
        if (it.csup) more.push(db.prepare('UPDATE inv_items SET csup=? WHERE id=?').bind(it.csup, tg.id));
        if (a.price) more.push(db.prepare("INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,sup,price,cost,val,day,consign) VALUES (?,?,0,?,'adj',?,?,?,'','',?,?,0,0,?,1)").bind(uuid(), tg.id, tq, at, by, trimToLength('امانی · ' + note, 300), it.csup || null, a.price, day)); } }
    for (const x of lent) if (x.n) { const go = (item, delta, qty, ref, who, cu) => more.push(db.prepare('INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,cost,val,day,cu) VALUES (?,?,?,?,?,?,?,?,?,?,0,0,?,?)').bind(uuid(), item, delta, qty, 'adj', at, by, trimToLength('امانت باز · ' + note, 300), ref, who, day, cu));
      go(it.id, x.n, x.n, x.ref, x.who || '', -x.n); go(it.id, -x.n, 0, '', '', 0); go(tg.id, x.n, tq + x.n, '', '', 0); go(tg.id, -x.n, tq, x.ref, x.who || '', x.n); }
    /* what is still to come lands on the listed item: open loans, and the part of open orders that has not arrived (what arrived stays on the old line, like its stock rows) */
    more.push(db.prepare("UPDATE inv_loan SET item=? WHERE item=? AND st='open'").bind(tg.id, it.id));
    const PL = {}; (await db.prepare("SELECT l.*, COALESCE((SELECT SUM(delta) FROM inv_moves m WHERE m.po=l.po AND m.item=l.item AND m.type='in'),0) AS got FROM inv_po_line l JOIN inv_po p ON p.id=l.po WHERE l.item=? AND p.st<>'cancel' ORDER BY l.rowid").bind(it.id).all()).results.forEach(l => { (PL[l.po] = PL[l.po] || []).push(l); });
    for (const l of Object.values(PL).flatMap(allocateReceivedToOrderLines)) { if (l.got >= l.qty) continue;
      if (!l.got) more.push(db.prepare('UPDATE inv_po_line SET item=? WHERE id=?').bind(tg.id, l.id));
      else more.push(db.prepare('UPDATE inv_po_line SET qty=? WHERE id=?').bind(l.got, l.id), db.prepare('INSERT INTO inv_po_line (id,po,item,qty,price) VALUES (?,?,?,?,?)').bind(uuid(), l.po, tg.id, l.qty - l.got, l.price)); }
    await db.batch([db.prepare('UPDATE inv_items SET qty=0, cq=0, val=0, avg=COALESCE(?, avg), act=0, upd=? WHERE id=?').bind(bare && est ? est : null, at, it.id),
      ...(bare && est && !listed ? [mv(it.id, 0, q, v, 'ارزش‌گذاری اولیه‌ی موجودی قبلی (بدون قیمت)')] : []), ...rows(it.id, -1, 0, note + ' (یکی شد)'),
      db.prepare('UPDATE inv_items SET qty=?, cq=?, val=?, avg=?, upd=?, act=1 WHERE id=?').bind(tq, tcq, tv, avg == null ? null : avg, at, tg.id), ...first, ...rows(tg.id, 1, tq, note),
      ...(cover ? [mv(tg.id, 0, tq, cover, 'تسویه‌ی کسری قبلی با ارزش واحدهای یکی‌شده')] : []), ...more, saveOut(), bumpInventoryVersion(db)]);
    for (const p in PL) await refreshPurchaseOrderStatus(db, p); /* an excess of the listed item may cover the moved line */
    return { ok: true, id: tg.id, merged: 1 };
  }
  const items = (await db.prepare("SELECT id, k, b, sys, d, l, qty FROM inv_items WHERE kind='fix'").all()).results, have = new Set(items.map(i => i.k));
  const pick = i => ({ id: i.id, b: i.b || '', sys: i.sys || '', d: i.d || '', l: i.l || '', qty: Number(i.qty) || 0 });
  return { ok: true,
    orphans: items.filter(i => Number(i.qty) > 0 && !combos.has(i.k) && !outS.has(i.id)).map(pick).sort((a, b) => (a.b + a.sys).localeCompare(b.b + b.sys) || b.qty - a.qty),
    out: items.filter(i => outS.has(i.id)).map(pick), neg: items.filter(i => Number(i.qty) < 0 && combos.has(i.k)).map(pick),
    missing: [...combos.values()].filter(c => !have.has(c.k)).map(c => ({ b: c.b, sys: c.sys, d: c.d, l: c.l })),
    cat: [...combos.values()].map(c => ({ b: c.b, sys: c.sys, d: c.d, l: c.l })) };
}
