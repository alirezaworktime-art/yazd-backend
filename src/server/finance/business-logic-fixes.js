/* ---- fix6b: business-logic fixes (review-logic2 A1–A9, B1, B6) ---- */
const FX6_STALE = 'این پرونده در این فاصله تغییر کرده است؛ دوباره باز کنید.';
/* A1: the surgery login gets cs / cp = 100 when a cash-amount plan was paid in full (the discounted total), so its cost is on the same basis */
function fx6bSurgPay(d, p) {
  const c = String(d && d.pay && d.pay.cash != null ? d.pay.cash : '').trim(); if (!c) return;
  const C = Number(toEnD(c).replace(/[^\d]/g, '')) || 0, T = j1Ctot(d); /* fa1 J (plans/100): the accepted amount, read like fx4BalCalc */
  if (T > 0 && C >= T) { p.cs = '100'; p.cp = '100'; } else { p.cs = '0'; p.cp = '0'; }
}
/* A4: version the form was opened with (data.updatedAt) */
async function fx6bPre(db, rec) {
  if (!rec || !rec.data || typeof rec.data !== 'object') return {};
  const v = rec.data._v, sgd = rec.data.sgDiff; delete rec.data._v; delete rec.data.sgDiff;
  const row = rec.id ? await getRow(db, String(rec.id)) : null, od = row ? (parse(row.data, {}) || {}) : {};
  if (row && typeof v === 'string' && String(od.updatedAt || '') !== v) return { err: { ok: false, stale: 1, error: FX6_STALE } };
  if (od.fx6b && rec.data.fx6b === undefined) rec.data.fx6b = od.fx6b;
  return { row, sgd: sgd === 'zero' ? 'zero' : '', fresh: !!(row && typeof v === 'string') }; /* fresh: the form was opened on the version now stored (fa1 J: save) */
}
/* save: the fix6b A4 part (fx6bPre before, the version tag «ver» after) is inside the single definition (prosthesis/042) */
/* confirm: the fix6b parts (A4 version, A2 mark fx6b, A3 fx6bSgZero) are inside the single definition (prosthesis/042) */
/* A3: the consultant said the new plan already contains the earlier surgery difference */
async function fx6bSgZero(db, id, req) {
  const o = await getRow(db, String(id || '')); if (!o) return; const sg = parse(o.surg, null); if (!sg || !Number(sg.diff)) return;
  const now = nowIso(), from = Number(sg.diff) || 0;
  sg.fx6z = { at: now, from, settled: Number(sg.settledDiff) || 0, planned: Number(sg.planned) || 0, by: tcut((req._user && req._user.name) || req.by, 60) };
  sg.diff = 0; sg.settledDiff = 0; sg.planned = Number(o.total) || 0;
  await db.batch([db.prepare("UPDATE plans SET surg=?, settle=CASE WHEN settle='pending' THEN '' ELSE settle END WHERE id=?").bind(JSON.stringify(sg), o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, tcut((req._user && req._user.name) || req.by, 60), req._role || 'consultant', 'fx6z', 'fin', 'اختلاف هزینه‌ی جراحی قبلی صفر شد (در طرح تازه آمده)', 'اختلاف قبلی ' + from + ' تومان'), bump(db)]);
}
/* A4: every plan the client opens carries its version (queue also reaches the client through ping) */
/* queue: the fix6b A4 part (tag _v) is merged into the single definition (core/000) */
/* the version tag _v of fx4Post's answer is set at the end of fx4Post (finance/053) */
/* A2 (plans confirmed before fix6b — a rounding gap of up to 1,000,000 toman does not stop surgery / discharge) is inside the single fx4Short definition (finance/053) */
/* B6: discharge says why it is refused */
/* discharge: these reasons are the fix6b B6 part of the single definition (surgery/014) */
/* A7: stocked fixtures that the surgery catalog never reaches; map them (rename / merge) or mark them «خارج از فهرست» */
INV_ACTIONS.invCat = 1;
const FX6_INVX = 'fx6b:invx';
async function fx6bInvCat(db, req, role) {
  if (role !== 'inventory') return { ok: false, error: 'این بخش با ورود انباردار است.' };
  const op = ['list', 'map', 'out'].includes(req.op) ? req.op : 'list';
  const s = await settings(db), combos = new Map();
  for (const r of (Array.isArray(s.catalog) ? s.catalog : [])) for (const d of (r.d || [])) for (const l of (r.l || [])) { const sp = invSpec({ kind: 'fix', b: r.b, sys: r.sys, d, l }); if (sp.b && sp.d && sp.l && !combos.has(sp.k)) combos.set(sp.k, { b: sp.b, sys: sp.sys, d: sp.d, l: sp.l, k: sp.k }); }
  const outS = new Set((parse(await kvGet(db, FX6_INVX), []) || []).map(String));
  const saveOut = () => kvSet(db, FX6_INVX, JSON.stringify([...outS].slice(-2000)));
  if (op === 'out') {
    const it = await db.prepare("SELECT id FROM inv_items WHERE id=? AND kind='fix'").bind(tcut(req.item, 60)).first(); if (!it) return { ok: false, error: 'این قلم پیدا نشد.' };
    if (req.on) outS.add(it.id); else outS.delete(it.id); await db.batch([saveOut(), invBump(db)]); return { ok: true };
  }
  if (op === 'map') {
    const it = await db.prepare('SELECT * FROM inv_items WHERE id=?').bind(tcut(req.item, 60)).first(); if (!it || it.kind !== 'fix') return { ok: false, error: 'این قلم پیدا نشد.' };
    const c = combos.get(invSpec({ kind: 'fix', b: req.b, sys: req.sys, d: req.d, l: req.l }).k); if (!c) return { ok: false, error: 'این ترکیب در فهرست ایمپلنت‌های جراحی نیست.' };
    if (c.k === it.k) return { ok: true, same: 1 };
    const tg = await db.prepare('SELECT * FROM inv_items WHERE k=?').bind(c.k).first(), at = nowIso(), day = tehranDay(), by = tcut(req.by, 60);
    const note = 'تطبیق با فهرست جراحی: ' + [it.b, it.sys, (it.d || '') + '×' + (it.l || '')].filter(Boolean).join(' ') + ' ← ' + [c.b, c.sys, c.d + '×' + c.l].filter(Boolean).join(' ');
    const mv = (item, delta, qty, val, nt) => db.prepare('INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,val,day) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(uuid(), item, delta, qty, 'adj', at, by, tcut(nt, 300), '', '', val, day);
    outS.delete(it.id);
    if (!tg) { await db.batch([db.prepare('UPDATE inv_items SET k=?, b=?, sys=?, d=?, l=?, upd=?, act=1 WHERE id=?').bind(c.k, c.b, c.sys, c.d, c.l, at, it.id), mv(it.id, 0, Number(it.qty) || 0, 0, note), saveOut(), invBump(db)]); return { ok: true, id: it.id }; }
    const q = Number(it.qty) || 0, cq = Number(it.cq) || 0, v = Number(it.val) || 0, tq = (Number(tg.qty) || 0) + q, tcq = (Number(tg.cq) || 0) + cq, tv = (Number(tg.val) || 0) + v, own = tq - tcq;
    const avg = own > 0 ? tv / own : (tg.avg != null ? tg.avg : it.avg), more = [];
    /* consigned units keep their supplier and price; an item has one of each, so a merge that would change those of consigned units or of an open debt on the listed item (also one recorded without a price or supplier) is refused */
    if (cq > 0) { const a = await i3ConsignOf(db, it.id), b = await i3ConsignOf(db, tg.id);
      if ((Number(tg.cq) > 0 || b.owed > 0) && ((it.csup && it.csup !== tg.csup) || (a.price && a.price !== b.price))) return { ok: false, error: 'کالای امانی این دو قلم از دو تأمین‌کننده یا با دو قیمت است و یکی کردنشان بدهی امانی را عوض می‌کند. اول امانی قلم فهرست را تمام و تسویه کنید.' };
      if (it.csup) more.push(db.prepare('UPDATE inv_items SET csup=? WHERE id=?').bind(it.csup, tg.id));
      if (a.price) more.push(db.prepare("INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,sup,price,cost,val,day,consign) VALUES (?,?,0,?,'adj',?,?,?,'','',?,?,0,0,?,1)").bind(uuid(), tg.id, tq, at, by, tcut('امانی · ' + note, 300), it.csup || null, a.price, day)); }
    /* what is still to come lands on the listed item: open loans, and the part of open orders that has not arrived (what arrived stays on the old line, like its stock rows) */
    more.push(db.prepare("UPDATE inv_loan SET item=? WHERE item=? AND st='open'").bind(tg.id, it.id));
    const PL = {}; (await db.prepare("SELECT l.*, COALESCE((SELECT SUM(delta) FROM inv_moves m WHERE m.po=l.po AND m.item=l.item AND m.type='in'),0) AS got FROM inv_po_line l JOIN inv_po p ON p.id=l.po WHERE l.item=? AND p.st IN ('open','partial') ORDER BY l.rowid").bind(it.id).all()).results.forEach(l => { (PL[l.po] = PL[l.po] || []).push(l); });
    for (const l of Object.values(PL).flatMap(poLinesGot)) { if (l.got >= l.qty) continue;
      if (!l.got) more.push(db.prepare('UPDATE inv_po_line SET item=? WHERE id=?').bind(tg.id, l.id));
      else more.push(db.prepare('UPDATE inv_po_line SET qty=? WHERE id=?').bind(l.got, l.id), db.prepare('INSERT INTO inv_po_line (id,po,item,qty,price) VALUES (?,?,?,?,?)').bind(uuid(), l.po, tg.id, l.qty - l.got, l.price)); }
    await db.batch([db.prepare('UPDATE inv_items SET qty=0, cq=0, val=0, act=0, upd=? WHERE id=?').bind(at, it.id), mv(it.id, -q, 0, -v, note + ' (یکی شد)'),
      db.prepare('UPDATE inv_items SET qty=?, cq=?, val=?, avg=?, upd=?, act=1 WHERE id=?').bind(tq, tcq, tv, avg == null ? null : avg, at, tg.id), mv(tg.id, q, tq, v, note), ...more, saveOut(), invBump(db)]);
    for (const p in PL) await inv2PoSt(db, p); /* an excess of the listed item may cover the moved line */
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

