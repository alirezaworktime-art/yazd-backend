/* ---- inv2: inventory v2 — receipt details (supplier, invoice, unit price, business day), moving-average valuation, returns, waste,
   stock-count sessions, purchase orders, purchase budget and the inventory reports (invReport) ---- */
const INV2_TYPES = ['in', 'out', 'adj', 'use', 'ret', 'waste'];
const INV2_PRICE = { inventory: 1, manager: 1, accountant: 1 };
const INV2_REV = { manager: 1, accountant: 1 };
const INV2_GRP = ['fix', 'hc', 'mem', 'graft', 'sut', 'oth'];
const I2_TOOTH = /^(UR|UL|LR|LL)[1-8]$/;
async function inv2Init(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_sup (id TEXT PRIMARY KEY, name TEXT, phone TEXT, note TEXT, act INTEGER DEFAULT 1, at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_cnt (id TEXT PRIMARY KEY, at TEXT, day TEXT, by TEXT, note TEXT, lines TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_budget (month TEXT, grp TEXT, amount INTEGER, PRIMARY KEY (month, grp))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_po (id TEXT PRIMARY KEY, no INTEGER, sup TEXT, day TEXT, due TEXT, st TEXT, note TEXT, by TEXT, at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_po_line (id TEXT PRIMARY KEY, po TEXT, item TEXT, qty INTEGER, price INTEGER)`)]);
  for (const c of ['sup TEXT', 'inv TEXT', 'price INTEGER', 'cost REAL', 'val INTEGER', 'day TEXT', 'cid TEXT', 'po TEXT']) { try { await db.prepare('ALTER TABLE inv_moves ADD COLUMN ' + c).run(); } catch (e) { } }
  for (const c of ['avg REAL', 'val INTEGER']) { try { await db.prepare('ALTER TABLE inv_items ADD COLUMN ' + c).run(); } catch (e) { } }
  try { await db.batch([db.prepare('CREATE INDEX IF NOT EXISTS inv_moves_day ON inv_moves(day)'), db.prepare('CREATE INDEX IF NOT EXISTS inv_moves_item ON inv_moves(item, day)'), db.prepare('CREATE INDEX IF NOT EXISTS inv_po_line_po ON inv_po_line(po)')]); } catch (e) { }
  if (!(await kvGet(db, 'inv2day'))) { await inv2Fill(db); await kvSet(db, 'inv2day', nowIso()).run(); }
}
// business day (Tehran) for rows written before inv2 or restored from an older backup
async function inv2Fill(db) {
  for (let k = 0; k < 400; k++) {
    const r = (await db.prepare(`SELECT id, at FROM inv_moves WHERE day IS NULL OR day='' LIMIT 500`).all()).results;
    if (!r.length) return;
    await db.batch(r.map(m => db.prepare('UPDATE inv_moves SET day=? WHERE id=?').bind(tehranDay(m.at) || tehranDay(), m.id)));
  }
}
const i2Int = (v, max = 1e12) => { if (v === null || v === undefined || v === '') return null; const n = Math.round(Number(toEnD(v).replace(/[,٬،\s]/g, ''))); return Number.isFinite(n) && n >= 0 && n <= max ? n : NaN; };
function inv2Grp(i) {
  if (!i) return 'oth'; if (i.kind === 'fix') return 'fix'; if (i.kind === 'heal' || i.kind === 'cover') return 'hc';
  const n = nrm(i.name);
  if (/ممبران|membrane|تگ|tag|pin/.test(n)) return 'mem'; if (/استخوان|graft|bone|بون|cgf|prf/.test(n)) return 'graft'; if (/بخیه|suture|نخ/.test(n)) return 'sut'; return 'oth';
}
async function inv2FcMap(db) { const M = {}; try { (await db.prepare('SELECT k, cost FROM fin_cost').all()).results.forEach(r => { M[r.k] = Number(r.cost) || 0; }); } catch (e) { } return M; }
const inv2Fc = (FC, i) => (i ? (FC[i.kind + ':' + i.b] || FC[i.kind] || 0) : 0);
/* rows of units really consumed: surgery use, plain issues (a loan and its return, ref «loan:…», are not) and a patient's give-back («ret» row with a ref) */
const INV_USED = `(type='use' OR (type='out' AND COALESCE(ref,'') NOT LIKE 'loan:%') OR (type='ret' AND COALESCE(ref,'')<>''))`;
/* issue / adjustment: unit cost = moving average at that moment; the move that empties the item takes the whole remaining value.
   cu = the supplier's (consigned) units in the move: an issue takes them first (a return to another supplier takes our own first); what comes back with a ref (patient or loan) puts back the ones that ref
   took, as a negative cu, so the debt to the supplier and the clinic's own value are as before. Only the clinic's own units (delta + cu) have a value. */
function invMoveOps(db, item, delta, type, by, note, ref, refName, x) {
  x = x || {}; const at = nowIso(), id = uuid(), day = x.day || tehranDay(), back = type === 'ret' && !ref && x.sup || '';
  return [db.prepare(`INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,sup,inv,price,cost,val,day,cid,po,cu) SELECT ?, id, ?, COALESCE(qty,0)+?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, avg, CASE WHEN avg IS NULL THEN NULL WHEN COALESCE(qty,0)-COALESCE(cq,0)+?+u<=0 THEN -COALESCE(val,0) ELSE CAST(ROUND((?+u)*avg) AS INTEGER) END, ?, ?, NULL, u
      FROM (SELECT *, CASE WHEN ?<0 THEN MIN(MAX(0, -?-(CASE WHEN ?<>'' AND NOT EXISTS (SELECT 1 FROM inv_moves c WHERE c.item=inv_items.id AND c.consign=1 AND c.sup=?) THEN MAX(0, COALESCE(qty,0)-COALESCE(cq,0)) ELSE 0 END)), COALESCE(cq,0)) ELSE -MIN(?, MAX(0, COALESCE((SELECT SUM(m.cu) FROM inv_moves m WHERE m.item=inv_items.id AND m.ref=? AND m.ref<>''),0))) END u FROM inv_items WHERE id=?)`) /* sec8 X2 */
    .bind(id, delta, delta, type, at, tcut(by, 60), tcut(note, 300), tcut(ref, 60), tcut(refName, 200), x.sup || null, x.inv || null, delta, delta, day, x.cid || null, delta, delta, back, back, delta, tcut(ref, 60), item),
    db.prepare('UPDATE inv_items SET qty=COALESCE(qty,0)+?, cq=COALESCE(cq,0)-COALESCE((SELECT cu FROM inv_moves WHERE id=?),0), val=COALESCE(val,0)+COALESCE((SELECT val FROM inv_moves WHERE id=?),0), upd=?, act=1 WHERE id=?').bind(delta, id, id, at, item)];
}
/* fa1 F: what each patient really took, from the stock rows in write order (M: 'use' rows and a patient's 'ret' rows) → the units that are still out, each
   with its tooth. A give-back (a positive row) takes off a use of the same patient and item: first one whose tooth no longer holds that item in the
   patient's record (a manager correction names no tooth; a paper file: on that day, its use is on the session's day), otherwise the latest one. «بازگردانی پرونده‌ی حذف‌شده» re-opens what the deletion of the file gave
   back. The fixture a correction took («مصرف اضافه», no tooth, one row for several teeth) is one unit per tooth, read from the corrected session.
   kOf(row) = stock key of the item; toothOf(note); sesOf(ref) = the sessions recorded for the patient now (null when the file is not there). */
function invNet(M, kOf, toothOf, sesOf) {
  const FX = /اصلاح جلسه‌ی (\d+) جراحی/, RS = /بازگردانی پرونده‌ی حذف‌شده/, open = {}, shut = {}, all = [];
  const teeth = (m, n) => { const S = sesOf(m.ref); if (!S) return null; const ik = kOf(m), T = [];
    (n ? [S[n - 1]] : S).forEach(s => m43bBag(s).forEach(([spec, q, tk]) => { if (invSpec(spec).k === ik) for (let i = 0; i < q; i++) T.push(String(tk).replace(/b+$/, '')); })); return T; };
  const held = (m, t) => sesOf(m.ref).some(s => (!s.arc || !m.day || String(s.at || '').slice(0, 10) === m.day) && m43bBag(s).some(([spec, , tk]) => invSpec(spec).k === kOf(m) && String(tk).replace(/b+$/, '') === t));
  M.forEach((m, seq) => { const d = Number(m.delta) || 0, k = m.ref + '|' + m.item, S = open[k] || (open[k] = []);
    if (d > 0) { let g = d; const T = S.length > 1 && sesOf(m.ref);
      while (g > 0 && S.length) { let j = S.length - 1; if (T) for (let i = j; i >= 0; i--) if (S[i].tooth && !held(S[i].m, S[i].tooth)) { j = i; break; }
        const u = S[j], t = Math.min(u.n, g); u.n -= t; g -= t; if (m.type === 'ret') (shut[k] = shut[k] || []).push({ u, t }); if (!u.n) S.splice(j, 1); }
      return; }
    if (!d || m.type !== 'use') return; let n = -d;
    if (RS.test(m.note || '')) { const X = shut[k] || [];
      while (n > 0 && X.length) { const h = X[X.length - 1], t = Math.min(h.t, n); if (!h.u.n) { S.push(h.u); S.sort((a, b) => a.seq - b.seq); } h.u.n += t; h.t -= t; n -= t; if (!h.t) X.pop(); }
      if (!n) return; }
    const fx = FX.exec(m.note || ''), u = { m, seq, n, tooth: toothOf(m.note || ''), fx: fx ? Number(fx[1]) : 0 }; all.push(u); S.push(u); });
  const out = [];
  for (const u of all) { if (!u.n) continue; out.push(u); if (u.tooth || !u.fx) continue;
    const S = open[u.m.ref + '|' + u.m.item], A = teeth(u.m, 0); if (!A) continue;
    S.forEach(o => { const i = o.tooth ? A.indexOf(o.tooth) : -1; if (i >= 0) A.splice(i, 1); });
    const T = teeth(u.m, u.fx).filter(t => { const i = A.indexOf(t); if (i >= 0) A.splice(i, 1); return i >= 0; });
    while (u.n > 1 && T.length) { const v = { m: u.m, seq: u.seq, n: 1, tooth: T.shift(), fx: u.fx }; u.n--; S.push(v); out.splice(out.length - 1, 0, v); }
    if (u.n === 1 && T.length) u.tooth = T.shift(); }
  return out;
}
/* fa1 F: the patients who have a give-back (or a restored file) on or after a day (one bind) — the netting needs their earlier stock rows too, to know what
   the give-back cancels */
const INV_BACK = `SELECT g.ref FROM inv_moves g WHERE g.type IN ('use','ret') AND (g.delta>0 OR g.note LIKE 'بازگردانی پرونده%') AND COALESCE(g.ref,'')<>'' AND g.day>=?`;
/* fa1 F: the stock rows behind «بهای مواد مصرفی» of a period, in write order: 'use' rows and a patient's 'ret' rows of the period and, for a patient who
   has a give-back in the period, the earlier rows too */
function invMatQ(db, from, to) {
  return db.prepare(`SELECT m.day, m.delta, m.val, m.type, m.note, m.ref, m.item, m.refName, i.kind, i.b, i.sys, i.d, i.l, i.name FROM inv_moves m JOIN inv_items i ON i.id=m.item WHERE (m.type='use' OR (m.type='ret' AND COALESCE(m.ref,'')<>'')) AND m.day<=? AND (m.day>=? OR m.ref IN (${INV_BACK} AND g.day<=?)) ORDER BY m.at, m.rowid`).bind(to, from, from, to);
}
/* fa1 F: material cost from those rows — one definition for «مالی» and «هزینه در برابر درآمد». A use costs its value. A give-back (a positive row) takes
   its value off; when the use it cancels (latest earlier use of the same patient and item) had no price it takes nothing off and that unit leaves the
   «بدون قیمت» count, and when the give-back itself has no value it takes off what that use cost — so a returned item never costs and never earns.
   → rows: per stock row of the period { day, n, cost (null = no price), nc (units without price) }; list: the lines to show { m, n, cost, back } —
   a give-back lowers the line of its use, or is a minus line (back) when that use is before the period; a restored file raises them again. */
function invMatNet(M, from) {
  const open = {}, shut = {}, rows = [], list = [], RS = /بازگردانی پرونده‌ی حذف‌شده/; let seq = 0;
  for (const m of M) { const d = Number(m.delta) || 0; if (!d) continue;
    const inP = m.day >= from, k = m.ref ? m.ref + '|' + m.item : '', S = k ? (open[k] || (open[k] = [])) : [];
    let n = Math.abs(d), rv = m.val === null || m.val === undefined ? null : Math.round(-Number(m.val)), cost = null, nc = 0, own = null;
    const take = t => { if (rv === null) return null; const p = Math.round(rv * t / n); rv -= p; return p; };
    const line = back => own || (own = inP ? (list.push({ m, n: 0, cost: null, back }), list[list.length - 1]) : null);
    const put = (r, t, p, bare) => { if (p !== null) cost = (cost || 0) + p; if (r) { r.n += t; if (p !== null && !bare) r.cost = (r.cost || 0) + p; } };
    if (d < 0) {
      if (k && RS.test(m.note || '')) { const X = shut[k] || [];
        while (n > 0 && X.length) { const h = X[X.length - 1], t = Math.min(h.t, n), p = take(t); n -= t; h.t -= t; if (!h.t) X.pop();
          if (!h.u.left) { S.push(h.u); S.sort((a, b) => a.seq - b.seq); } h.u.left += t; h.u.unit = p === null ? null : p / t; if (p === null) nc += t; put((inP && h.row) || line(0), t, p); } }
      if (n > 0) { const p = take(n), r = line(0); if (p === null) nc += n; put(r, n, p); if (k) S.push({ seq: seq++, left: n, unit: p === null ? null : p / n, row: r }); }
    } else {
      while (n > 0 && S.length) { const u = S[S.length - 1], t = Math.min(u.left, n); let p = take(t); const bare = u.unit === null;
        if (bare) { p = 0; nc -= t; } else if (p === null) p = -Math.round(u.unit * t);
        n -= t; u.left -= t; if (!u.left) S.pop(); const r = (inP && u.row) || line(1); put(r, -t, p, bare); if (m.type === 'ret') (shut[k] = shut[k] || []).push({ u, t, row: r }); }
      if (n > 0) { const p = take(n); if (p === null) nc -= n; put(line(1), -n, p); }
    }
    if (inP) rows.push({ day: m.day, n: -d, cost, nc }); }
  return { rows, list };
}
// receipt line: moving weighted average (qty_before ≤ 0 → avg = price); S carries the item state across the lines of one invoice
function inv2InOps(db, S, it, n, price, FC, x) {
  const s = S[it.id] || (S[it.id] = { q: (Number(it.qty) || 0) - (Number(it.cq) || 0), v: Number(it.val) || 0, st: Number(it.val) || 0, a: it.avg === null || it.avg === undefined ? null : Number(it.avg) }); /* sec8 X2: owned units only */
  const ops = [], at = nowIso(), day = x.day || tehranDay(), ins = (id, d, type, cost, val, pr, note) => db.prepare('INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,sup,inv,price,cost,val,day,cid,po) VALUES (?,?,?,(SELECT qty FROM inv_items WHERE id=?),?,?,?,?,\'\',\'\',?,?,?,?,?,?,NULL,?)')
    .bind(id, it.id, d, it.id, type, at, tcut(x.by, 60), tcut(note, 300), x.sup || null, x.inv || null, pr, cost, val, day, x.po || null);
  let cost = null, val = null, rv = null;
  if (price !== null) {
    if (s.a === null) { const fc = inv2Fc(FC, it); if (s.q > 0 && !fc) { s.v = s.q * price; rv = ins(uuid(), 0, 'adj', price, s.v, null, 'ارزش‌گذاری اولیه‌ی موجودی قبلی (بدون قیمت)'); } else s.v = s.q * fc; }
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
function inv2Day(v) { const td = tehranDay(); if (!v) return td; if (!isDay(v) || v > td || v < addDays(-30)) return ''; return v; }
async function inv2Sup(db, id) { if (!id) return null; return db.prepare('SELECT * FROM inv_sup WHERE id=?').bind(tcut(id, 60)).first(); }
const INV_RET_SUP = 'این قلم هم کالای خودمان دارد و هم امانی؛ تأمین‌کننده را انتخاب کنید.';
async function invMove(db, req) { /* layers: inv2 (base) + fix7e (count check before the item lookup) */
  const type = ['in', 'out', 'adj', 'ret', 'waste'].includes(req.type) ? req.type : '';
  if (!type) return { ok: false, error: 'نوع جابه‌جایی مشخص نیست.' };
  /* fix7e: a stock move with a wrong count is refused before the item is looked up (no empty item is created) */
  if (!req.item && req.spec) { const n = parseInt(toEnD(req.n), 10); if (!isFinite(n) || n < 0 || n > 100000 || (type !== 'adj' && n === 0)) return { ok: false, error: 'تعداد را درست وارد کنید.' }; }
  let it = null;
  if (req.item) it = await db.prepare('SELECT * FROM inv_items WHERE id=?').bind(String(req.item)).first();
  else if (req.spec) { const o = invSpec(req.spec), e = invValid(o); if (e) return { ok: false, error: e }; it = await invFind(db, req.spec); }
  if (!it) return { ok: false, error: 'این قلم در انبار پیدا نشد.' };
  const n = parseInt(toEnD(req.n), 10);
  if (!isFinite(n) || n < 0 || n > 100000 || (type !== 'adj' && n === 0)) return { ok: false, error: 'تعداد را درست وارد کنید.' };
  const sup = req.sup ? await inv2Sup(db, req.sup) : null; if (req.sup && !sup) return { ok: false, error: 'تأمین‌کننده پیدا نشد.' };
  if (type === 'ret' && !sup && Number(it.cq) > 0 && (Number(it.qty) || 0) > Number(it.cq)) return { ok: false, error: INV_RET_SUP }; /* whose units go back decides what is owed */
  if (type === 'waste' && !tcut(req.note, 300)) return { ok: false, error: 'دلیل ضایعات را بنویسید (مثلاً شکسته، آلوده، تاریخ گذشته).' };
  if (type === 'in') {
    const price = i2Int(req.price); if (Number.isNaN(price)) return { ok: false, error: 'قیمت واحد را درست وارد کنید.' };
    const day = inv2Day(req.day); if (!day) return { ok: false, error: 'تاریخ رسید باید امروز یا حداکثر ۳۰ روز قبل باشد.' };
    const ops = inv2InOps(db, {}, it, n, price, await inv2FcMap(db), { by: req.by, note: req.note, sup: sup ? sup.id : null, inv: tcut(req.inv, 40) || null, day });
    await db.batch([...ops, invBump(db)]);
  } else {
    const delta = type === 'adj' ? n - (Number(it.qty) || 0) : -n;
    if (type === 'adj' && delta === 0) return { ok: true, id: it.id, qty: it.qty };
    await db.batch([...invMoveOps(db, it.id, delta, type, req.by, req.note, '', '', { sup: sup ? sup.id : null, inv: tcut(req.inv, 40) || null }), invBump(db)]);
  }
  const r = await db.prepare('SELECT qty FROM inv_items WHERE id=?').bind(it.id).first();
  return { ok: true, id: it.id, qty: r.qty };
}
// multi-line receipt (one invoice): validated first, then one atomic batch
async function invRecv(db, req) {
  const r = req.r && typeof req.r === 'object' ? req.r : {}, L = Array.isArray(r.lines) ? r.lines : [];
  if (!L.length) return { ok: false, error: 'حداقل یک ردیف وارد کنید.' }; if (L.length > 60) return { ok: false, error: 'حداکثر ۶۰ ردیف در یک رسید.' };
  const day = inv2Day(r.day); if (!day) return { ok: false, error: 'تاریخ رسید باید امروز یا حداکثر ۳۰ روز قبل باشد.' };
  let po = null; if (r.po) { po = await db.prepare('SELECT * FROM inv_po WHERE id=?').bind(tcut(r.po, 60)).first(); if (!po) return { ok: false, error: 'سفارش خرید پیدا نشد.' }; await inv2PoReal(db, [po]); if (po.st === 'cancel' || po.st === 'received') return { ok: false, error: 'این سفارش خرید ' + (po.st === 'cancel' ? 'لغو شده' : 'کامل دریافت شده') + ' است.' }; }
  const supId = po ? po.sup : r.sup; const sup = supId ? await inv2Sup(db, supId) : null; if (supId && !sup) return { ok: false, error: 'تأمین‌کننده پیدا نشد.' };
  const invNo = tcut(r.inv, 40);
  if (invNo && sup && !r.again && await db.prepare(`SELECT id FROM inv_moves WHERE type='in' AND sup=? AND inv=? LIMIT 1`).bind(sup.id, invNo).first()) return { ok: false, dup: 1, error: 'این شماره فاکتور برای این تأمین‌کننده قبلاً ثبت شده است.' };
  const P = [];
  for (const [k, x] of L.entries()) {
    const n = parseInt(toEnD(x && x.n), 10), price = i2Int(x && x.price), row = 'ردیف ' + (k + 1) + ': ';
    if (!isFinite(n) || n <= 0 || n > 100000) return { ok: false, error: row + 'تعداد را درست وارد کنید.' };
    if (Number.isNaN(price)) return { ok: false, error: row + 'قیمت واحد را درست وارد کنید.' };
    if (x.item) { const it = await db.prepare('SELECT * FROM inv_items WHERE id=?').bind(tcut(x.item, 60)).first(); if (!it) return { ok: false, error: row + 'قلم پیدا نشد.' }; P.push({ it, n, price }); }
    else if (x.spec) { const o = invSpec(x.spec), e = invValid(o); if (e) return { ok: false, error: row + e }; P.push({ spec: x.spec, n, price }); }
    else return { ok: false, error: row + 'قلم را انتخاب کنید.' };
  }
  /* a receipt form opened before the item was merged into the surgery list (invCat map): the order waits for the listed item now */
  if (po && P.some(p => p.it && p.it.act === 0)) { const W = (await inv2PoLines(db, po.id)).filter(l => l.got < l.qty).map(l => l.item);
    const k = P.findIndex(p => p.it && p.it.act === 0 && !W.includes(p.it.id)); if (k >= 0) return { ok: false, error: 'ردیف ' + (k + 1) + ': این قلم با فهرست جراحی یکی شده است. «دریافت کالا» را از فهرست سفارش‌ها دوباره باز کنید.' }; }
  for (const p of P) if (!p.it) p.it = await invFind(db, p.spec);
  const FC = await inv2FcMap(db), S = {}, ops = [], meta = { by: req.by, note: r.note, sup: sup ? sup.id : null, inv: invNo || null, day, po: po ? po.id : null };
  for (const p of P) ops.push(...inv2InOps(db, S, p.it, p.n, p.price, FC, meta));
  await db.batch([...ops, invBump(db)]);
  if (po) await inv2PoSt(db, po.id);
  return { ok: true, n: P.length, total: P.reduce((a, p) => a + (p.price || 0) * p.n, 0), id: P[0].it.id };
}
// stock count session (انبارگردانی): counted qty for many items → adj moves with the count id; lines kept for the discrepancy report
async function invCount(db, req) {
  const c = req.c && typeof req.c === 'object' ? req.c : {}, L = (Array.isArray(c.lines) ? c.lines : []).slice(0, 3000);
  if (!L.length) return { ok: false, error: 'هیچ قلمی شمارش نشده است.' };
  const ids = [...new Set(L.map(x => tcut(x && x.item, 60)).filter(Boolean))], it = {};
  for (let i = 0; i < ids.length; i += 300) { const part = ids.slice(i, i + 300); (await db.prepare(`SELECT * FROM inv_items WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results.forEach(x => { it[x.id] = x; }); }
  const cid = uuid(), lines = [], ops = [], note = 'انبارگردانی' + (tcut(c.note, 200) ? ' — ' + tcut(c.note, 200) : ''), seen = new Set();
  for (const x of L) {
    const id = tcut(x && x.item, 60), n = parseInt(toEnD(x && x.n), 10); if (!it[id] || seen.has(id)) continue;
    if (!isFinite(n) || n < 0 || n > 100000) return { ok: false, error: 'تعداد شمارش‌شده‌ی «' + (it[id].name || it[id].b || '') + '» نامعتبر است.' };
    seen.add(id); const sys = Number(it[id].qty) || 0; lines.push({ item: id, sys, cnt: n });
    if (n !== sys) ops.push(...invMoveOps(db, id, n - sys, 'adj', req.by, note, '', '', { cid }));
  }
  if (!lines.length) return { ok: false, error: 'هیچ قلمی شمارش نشده است.' };
  ops.push(db.prepare('INSERT INTO inv_cnt (id,at,day,by,note,lines) VALUES (?,?,?,?,?,?)').bind(cid, nowIso(), tehranDay(), tcut(req.by, 60), tcut(c.note, 200), JSON.stringify(lines)), invBump(db));
  await db.batch(ops);
  return { ok: true, id: cid, n: lines.length, diff: lines.filter(l => l.cnt !== l.sys).length };
}
async function invSup(db, req) {
  const s = req.s && typeof req.s === 'object' ? req.s : {}, name = tcut(s.name, 80);
  if (!name) return { ok: false, error: 'نام تأمین‌کننده را بنویسید.' };
  const old = s.id ? await inv2Sup(db, s.id) : null; if (s.id && !old) return { ok: false, error: 'تأمین‌کننده پیدا نشد.' };
  if (!old) { const same = (await db.prepare('SELECT id, name FROM inv_sup').all()).results.find(x => nrm(x.name) === nrm(name)); if (same) return { ok: true, id: same.id, same: 1 }; }
  const id = old ? old.id : 's' + hex(6);
  await db.batch([db.prepare('INSERT OR REPLACE INTO inv_sup (id,name,phone,note,act,at) VALUES (?,?,?,?,?,?)').bind(id, name, tcut(toEnD(s.phone), 30), tcut(s.note, 200), s.act === false || s.act === 0 ? 0 : 1, old ? old.at : nowIso()), invBump(db)]);
  return { ok: true, id };
}
async function invBudget(db, req) {
  const R = (Array.isArray(req.rows) ? req.rows : []).slice(0, 600), ops = [];
  for (const r of R) { const m = String(r && r.month || ''), g = String(r && r.grp || ''); if (!/^\d{4}-\d{2}$/.test(m) || !INV2_GRP.includes(g)) return { ok: false, error: 'ماه یا گروه نامعتبر است.' };
    const a = i2Int(r.amount); if (Number.isNaN(a)) return { ok: false, error: 'مبلغ بودجه نامعتبر است.' };
    ops.push(a ? db.prepare('INSERT OR REPLACE INTO inv_budget (month,grp,amount) VALUES (?,?,?)').bind(m, g, a) : db.prepare('DELETE FROM inv_budget WHERE month=? AND grp=?').bind(m, g)); }
  if (!ops.length) return { ok: false, error: 'چیزی برای ذخیره نیست.' };
  await db.batch(ops); return { ok: true, n: ops.length };
}
/* purchase orders: open → partial → received (from the linked receipts) or cancel */
/* the received count of an item (got, the same on each of its lines in one order) is shared out over those lines in order; an excess stays on the last one */
function poLinesGot(L) {
  const left = {}, n = {}; L.forEach(l => { left[l.item] = Number(l.got) || 0; n[l.item] = (n[l.item] || 0) + 1; });
  L.forEach(l => { l.got = --n[l.item] ? Math.min(l.qty, left[l.item]) : left[l.item]; left[l.item] -= l.got; });
  return L;
}
async function inv2PoLines(db, id) {
  return poLinesGot((await db.prepare(`SELECT l.*, COALESCE((SELECT SUM(delta) FROM inv_moves m WHERE m.po=l.po AND m.item=l.item AND m.type='in'),0) AS got FROM inv_po_line l WHERE l.po=? ORDER BY rowid`).bind(id).all()).results);
}
/* an order stored as received whose lines still wait for goods (closed too early by an older version) is partly received; nobody closes an order by hand, only «لغو» */
const INV2_PO_SHORT = "st='received' AND EXISTS (SELECT 1 FROM inv_po_line l WHERE l.po=inv_po.id GROUP BY l.item HAVING SUM(l.qty)>COALESCE((SELECT SUM(m.delta) FROM inv_moves m WHERE m.po=inv_po.id AND m.item=l.item AND m.type='in'),0))";
async function inv2PoReal(db, P) {
  if (P.some(p => p.st === 'received')) { const S = new Set((await db.prepare('SELECT id FROM inv_po WHERE ' + INV2_PO_SHORT).all()).results.map(x => x.id)); P.forEach(p => { if (S.has(p.id)) p.st = 'partial'; }); }
  return P;
}
async function inv2PoSt(db, id) {
  const po = await db.prepare('SELECT * FROM inv_po WHERE id=?').bind(id).first(); if (!po || po.st === 'cancel') return;
  const L = await inv2PoLines(db, id);
  const any = await db.prepare(`SELECT COUNT(*) n FROM inv_moves WHERE po=? AND type='in'`).bind(id).first();
  const st = L.length && L.every(l => l.got >= l.qty) ? 'received' : (any && any.n ? 'partial' : 'open');
  if (st !== po.st) await db.prepare('UPDATE inv_po SET st=? WHERE id=?').bind(st, id).run();
}
async function invPo(db, req, role) {
  const op = String(req.op || 'list');
  if (op === 'list') { const L = (await db.prepare(`SELECT * FROM inv_po WHERE st IN ('open','partial') OR day>=? OR (${INV2_PO_SHORT}) ORDER BY no DESC LIMIT 300`).bind(addDays(-120)).all()).results; return { ok: true, items: await inv2PoReal(db, L) }; }
  if (op === 'get') { const po = await db.prepare('SELECT * FROM inv_po WHERE id=?').bind(tcut(req.id, 60)).first(); if (!po) return { ok: false, error: 'سفارش خرید پیدا نشد.' };
    const L = await inv2PoLines(db, po.id); await inv2PoReal(db, [po]);
    return { ok: true, po, lines: L }; }
  if (role !== 'inventory') return { ok: false, error: 'ثبت سفارش خرید فقط با ورود انباردار ممکن است.' };
  if (op === 'cancel') { const po = await db.prepare('SELECT * FROM inv_po WHERE id=?').bind(tcut(req.id, 60)).first(); if (!po) return { ok: false, error: 'سفارش خرید پیدا نشد.' };
    await inv2PoReal(db, [po]); if (po.st === 'received') return { ok: false, error: 'سفارش کامل دریافت شده و لغو نمی‌شود.' };
    await db.prepare(`UPDATE inv_po SET st='cancel', note=? WHERE id=?`).bind(tcut((po.note ? po.note + ' — ' : '') + 'لغو: ' + tcut(req.note, 120), 300), po.id).run(); return { ok: true, id: po.id }; }
  if (op !== 'new') return { ok: false, error: 'عملیات نامعتبر' };
  const x = req.po && typeof req.po === 'object' ? req.po : {}, L = Array.isArray(x.lines) ? x.lines : [];
  const sup = await inv2Sup(db, x.sup); if (!sup) return { ok: false, error: 'تأمین‌کننده را انتخاب کنید.' };
  if (!L.length || L.length > 60) return { ok: false, error: 'بین ۱ تا ۶۰ ردیف وارد کنید.' };
  const day = isDay(x.day) ? x.day : tehranDay(), due = isDay(x.due) ? x.due : ''; if (due && due < day) return { ok: false, error: 'تاریخ تحویل نباید قبل از تاریخ سفارش باشد.' };
  const P = [];
  for (const [k, l] of L.entries()) { const n = parseInt(toEnD(l && l.n), 10), price = i2Int(l && l.price), row = 'ردیف ' + (k + 1) + ': ';
    if (!isFinite(n) || n <= 0 || n > 100000) return { ok: false, error: row + 'تعداد را درست وارد کنید.' }; if (Number.isNaN(price)) return { ok: false, error: row + 'قیمت را درست وارد کنید.' };
    if (l.item) { const it = await db.prepare('SELECT id FROM inv_items WHERE id=?').bind(tcut(l.item, 60)).first(); if (!it) return { ok: false, error: row + 'قلم پیدا نشد.' }; P.push({ id: it.id, n, price }); }
    else if (l.spec) { const o = invSpec(l.spec), e = invValid(o); if (e) return { ok: false, error: row + e }; P.push({ spec: l.spec, n, price }); }
    else return { ok: false, error: row + 'قلم را انتخاب کنید.' }; }
  for (const p of P) if (!p.id) p.id = (await invFind(db, p.spec)).id;
  const id = uuid(), mx = await db.prepare('SELECT MAX(no) m FROM inv_po').first(), no = ((mx && mx.m) || 0) + 1;
  await db.batch([db.prepare('INSERT INTO inv_po (id,no,sup,day,due,st,note,by,at) VALUES (?,?,?,?,?,?,?,?,?)').bind(id, no, sup.id, day, due, 'open', tcut(x.note, 300), tcut(req.by, 60), nowIso()),
    ...P.map(p => db.prepare('INSERT INTO inv_po_line (id,po,item,qty,price) VALUES (?,?,?,?,?)').bind(uuid(), id, p.id, p.n, p.price)), invBump(db)]);
  return { ok: true, id, no };
}
async function invGet(db, ver, role) {
  const v = (await kvGet(db, 'iver')) || '0';
  if (ver && String(ver) === v) return { ok: true, same: true, ver: v };
  const since = new Date(Date.now() - 30 * 864e5).toISOString(), P = !!INV2_PRICE[role];
  const [it, mv, us, sp] = await db.batch([
    db.prepare('SELECT id,kind,b,sys,d,l,name,unit,min,qty,upd,avg,cq FROM inv_items WHERE act=1 OR qty<>0'),
    db.prepare('SELECT m.id,m.item,m.delta,m.qty,m.type,m.at,m.by,m.note,m.ref,m.refName,m.sup,m.inv,m.price,m.cost,m.val,m.day FROM inv_moves m ORDER BY m.at DESC LIMIT 300'),
    db.prepare(`SELECT item, -SUM(delta) AS n FROM inv_moves WHERE ${INV_USED} AND at>=? GROUP BY item`).bind(since),
    db.prepare('SELECT id,name,phone,note,act FROM inv_sup ORDER BY name')]);
  const items = it.results.map(x => { const o = Object.assign({}, x); if (P) o.avg = o.avg === null ? null : Math.round(o.avg); else delete o.avg; return o; });
  const moves = mv.results.map(m => { const o = Object.assign({}, m); if (!P) { delete o.sup; delete o.inv; delete o.price; delete o.cost; delete o.val; } else if (o.cost !== null) o.cost = Math.round(o.cost); return o; });
  return Object.assign({ ok: true, ver: v, items, moves, usage: us.results }, P ? { sups: sp.results, price: 1 } : {});
}
