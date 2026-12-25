/* ---------- consignment (امانی), loans out, fixed assets (اموال ثابت), kits, general consumables, brand×size chart ---------- */
let CONSIGNMENT_TABLES_READY = false;
async function initConsignmentTables(db) {
  if (CONSIGNMENT_TABLES_READY) return; CONSIGNMENT_TABLES_READY = true;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_asset (id TEXT PRIMARY KEY, no TEXT UNIQUE, cls TEXT, name TEXT, model TEXT, serial TEXT, loc TEXT, buyDay TEXT, price INTEGER, sup TEXT, st TEXT, note TEXT, at TEXT, by TEXT, upd TEXT, act INTEGER DEFAULT 1)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_asset_log (id TEXT PRIMARY KEY, asset TEXT, kind TEXT, day TEXT, note TEXT, cost INTEGER, who TEXT, by TEXT, at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_kit (id TEXT PRIMARY KEY, name TEXT, parts TEXT, note TEXT, act INTEGER DEFAULT 1, at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_kitlog (id TEXT PRIMARY KEY, kit TEXT, kind TEXT, plan TEXT, pname TEXT, asst TEXT, day TEXT, chk TEXT, missing TEXT, note TEXT, by TEXT, at TEXT, ref TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_loan (id TEXT PRIMARY KEY, item TEXT, n INTEGER, ret INTEGER DEFAULT 0, who TEXT, day TEXT, note TEXT, by TEXT, at TEXT, st TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS inv_cset (id TEXT PRIMARY KEY, item TEXT, sup TEXT, n INTEGER, price INTEGER, day TEXT, note TEXT, by TEXT, at TEXT)`)]);
  for (const c of ['cq INTEGER DEFAULT 0', 'csup TEXT']) { try { await db.prepare('ALTER TABLE inv_items ADD COLUMN ' + c).run(); } catch (e) { } }
  for (const c of ['cu INTEGER DEFAULT 0', 'consign INTEGER DEFAULT 0', 'who TEXT']) { try { await db.prepare('ALTER TABLE inv_moves ADD COLUMN ' + c).run(); } catch (e) { } }
}
const INVENTORY_READ_OPS = { list: 1, consign: 1, assets: 1, assetLog: 1, kits: 1, kitlog: 1, gen: 1, chart: 1, loans: 1 };
const ASSET_STATUS_LABELS = { ok: 'سالم / در حال استفاده', repair: 'در تعمیر', broken: 'خراب', retired: 'از رده خارج', sold: 'فروخته شده' };
const ASSET_CLASS_LABELS = { g: 'عمومی', s: 'تخصصی' };
const getDayOrToday = d => isDay(d) ? d : tehranDay();
const parseIntegerOrZero = v => { const n = parseInt(toEnglishDigits(v), 10); return Number.isFinite(n) ? n : 0; };
async function runConsignmentAndAssetOp(db, req, role) {
  await initInventoryTables(db); await initConsignmentTables(db);
  const op = String(req.op || 'list'), write = role === 'inventory';
  if (!INVENTORY_READ_OPS[op] && !write) return { ok: false, error: 'این کار فقط با ورود انباردار ممکن است.' };
  const by = trimToLength(req.by, 60), now = nowIso();
  const item = async id => db.prepare('SELECT * FROM inv_items WHERE id=?').bind(String(id || '')).first();
  switch (op) {
    /* ---- consignment (کالای امانی تأمین‌کننده) ---- */
    case 'cin': { // consignment receipt: stock in, owned by the supplier until used (no purchase value)
      const it = await item(req.item); if (!it) return { ok: false, error: 'قلم پیدا نشد.' };
      const n = parseIntegerOrZero(req.n); if (n <= 0 || n > 100000) return { ok: false, error: 'تعداد را درست وارد کنید.' };
      const sup = req.sup ? await getSupplier(db, req.sup) : null; if (!sup) return { ok: false, error: 'تأمین‌کننده‌ی امانی را انتخاب کنید.' };
      const price = parseIntegerOrZero(req.price), day = getDayOrToday(req.day), id = uuid(); if (price < 0) return { ok: false, error: 'قیمت را درست وارد کنید.' };
      /* an item has one consignment supplier and one consigned price: while it still holds consigned units or an unsettled debt, units of another supplier or at another price would
         re-price and re-assign what is already owed (the brand merge refuses the same) */
      const st = await getConsignmentState(db, it.id); if ((Number(it.cq) || 0) > 0 || st.owed > 0) { const old = it.csup ? await getSupplier(db, it.csup) : null;
        if (old && old.id !== sup.id) return { ok: false, error: 'این قلم هنوز کالای امانی یا بدهی تسویه‌نشده از «' + old.name + '» دارد. اول آن را تمام و تسویه کنید؛ امانی تأمین‌کننده‌ی دیگر بدهی قبلی را به نام او می‌برد.' };
        if (price && st.price && price !== st.price) return { ok: false, error: 'این قلم هنوز کالای امانی یا بدهی تسویه‌نشده با قیمت ' + formatToman(st.price) + ' دارد. اول آن را تمام و تسویه کنید؛ قیمت دیگر بدهی قبلی را عوض می‌کند.' }; }
      await db.batch([db.prepare(`INSERT INTO inv_moves (id,item,delta,qty,type,at,by,note,ref,refName,sup,inv,price,cost,val,day,consign) SELECT ?, id, ?, COALESCE(qty,0)+?, 'in', ?, ?, ?, '', '', ?, ?, ?, 0, 0, ?, 1 FROM inv_items WHERE id=?`).bind(id, n, n, now, by, 'امانی · ' + (trimToLength(req.note, 200) || ''), sup.id, trimToLength(req.inv, 40) || null, price || null, day, it.id),
        db.prepare('UPDATE inv_items SET qty=COALESCE(qty,0)+?, cq=COALESCE(cq,0)+?, csup=?, upd=?, act=1 WHERE id=?').bind(n, n, sup.id, now, it.id), bumpInventoryVersion(db)]);
      return { ok: true, id };
    }
    case 'cset': { // settle used consigned units with the supplier (the purchase invoice itself is recorded by accounting)
      const it = await item(req.item); if (!it) return { ok: false, error: 'قلم پیدا نشد.' };
      const n = parseIntegerOrZero(req.n); if (n <= 0) return { ok: false, error: 'تعداد را درست وارد کنید.' };
      /* only what is owed can be settled, and only with the supplier whose consigned units the item holds: more than that would show a negative debt and hide the debt of other items */
      if (!it.csup) return { ok: false, error: 'این قلم کالای امانی نداشته است.' };
      const sup = await getSupplier(db, it.csup); if (!sup) return { ok: false, error: 'تأمین‌کننده را انتخاب کنید.' };
      if (req.sup && String(req.sup) !== sup.id) return { ok: false, error: 'امانی این قلم از «' + sup.name + '» است؛ تسویه فقط با همان تأمین‌کننده ثبت می‌شود.' };
      const price = parseIntegerOrZero(req.price); if (price < 0) return { ok: false, error: 'قیمت را درست وارد کنید.' };
      const owed = Math.max(0, (await getConsignmentState(db, it.id)).owed); if (n > owed) return { ok: false, error: owed ? 'بیش از مانده‌ی تسویه‌نشده است (مانده: ' + owed + ').' : 'این قلم مانده‌ی تسویه‌نشده ندارد.' };
      await db.prepare('INSERT INTO inv_cset (id,item,sup,n,price,day,note,by,at) VALUES (?,?,?,?,?,?,?,?,?)').bind(uuid(), it.id, sup.id, n, price || null, getDayOrToday(req.day), trimToLength(req.note, 200), by, now).run();
      return { ok: true };
    }
    case 'consign': {
      const from = isDay(req.from) ? req.from : addDays(-365), to = isDay(req.to) ? req.to : tehranDay();
      const [it, used, setl, usedAll, setAll, sups] = await db.batch([db.prepare('SELECT * FROM inv_items WHERE COALESCE(cq,0)>0 OR csup IS NOT NULL'),
        db.prepare(`SELECT item, SUM(cu) n FROM inv_moves WHERE ${CONSIGN_TAKEN} AND day>=? AND day<=? GROUP BY item`).bind(from, to), db.prepare('SELECT item, SUM(n) n FROM inv_cset WHERE day>=? AND day<=? GROUP BY item').bind(from, to),
        db.prepare(`SELECT item, SUM(cu) n FROM inv_moves WHERE ${CONSIGN_TAKEN} GROUP BY item`), db.prepare('SELECT item, SUM(n) n, MAX(price) price FROM inv_cset GROUP BY item'), db.prepare('SELECT id, name FROM inv_sup')]);
      const M = o => { const r = {}; o.results.forEach(x => r[x.item] = x); return r; }; const U = M(used), S = M(setl), UA = M(usedAll), SA = M(setAll), SN = {}; sups.results.forEach(s => SN[s.id] = s.name);
      const lastP = {}; (await db.prepare(`SELECT item, price FROM inv_moves WHERE consign=1 AND price IS NOT NULL ORDER BY at`).all()).results.forEach(m => lastP[m.item] = m.price);
      const rows = it.results.map(x => { const owed = ((UA[x.id] || {}).n || 0) - ((SA[x.id] || {}).n || 0), price = lastP[x.id] || (SA[x.id] || {}).price || 0;
        return { item: x.id, label: getStockItemLabel(x), sup: SN[x.csup] || '', cq: Number(x.cq) || 0, used: (U[x.id] || {}).n || 0, settled: (S[x.id] || {}).n || 0, owed, price, val: owed * price }; }).filter(r => r.cq || r.used || r.owed);
      const loans = (await db.prepare(`SELECT l.*, i.kind, i.b, i.sys, i.d, i.l, i.name FROM inv_loan l JOIN inv_items i ON i.id=l.item WHERE l.day>=? AND l.day<=? OR l.st='open' ORDER BY l.at DESC`).bind(from, to).all()).results.map(l => Object.assign(l, { label: getStockItemLabel(l) }));
      const hist = (await db.prepare(`SELECT c.*, i.kind, i.b, i.sys, i.d, i.l, i.name FROM inv_cset c JOIN inv_items i ON i.id=c.item WHERE c.day>=? AND c.day<=? ORDER BY c.at DESC`).bind(from, to).all()).results.map(c => Object.assign(c, { label: getStockItemLabel(c), supName: SN[c.sup] || '' }));
      return { ok: true, from, to, rows, loans, hist, sups: sups.results };
    }
    /* ---- loans to others (امانت به پزشک / کلینیک دیگر) ---- */
    case 'loan': {
      const it = await item(req.item); if (!it) return { ok: false, error: 'قلم پیدا نشد.' };
      const n = parseIntegerOrZero(req.n); if (n <= 0) return { ok: false, error: 'تعداد را درست وارد کنید.' }; if (n > (Number(it.qty) || 0)) return { ok: false, error: 'بیش از موجودی است.' };
      const who = trimToLength(req.who, 120); if (!who) return { ok: false, error: 'گیرنده‌ی امانت را بنویسید.' };
      const id = uuid();
      await db.batch([...buildStockMoveOps(db, it.id, -n, 'out', by, 'امانت به ' + who + (req.note ? ' · ' + trimToLength(req.note, 200) : ''), 'loan:' + id, who, {}), db.prepare('INSERT INTO inv_loan (id,item,n,ret,who,day,note,by,at,st) VALUES (?,?,?,0,?,?,?,?,?,?)').bind(id, it.id, n, who, getDayOrToday(req.day), trimToLength(req.note, 200), by, now, 'open'), bumpInventoryVersion(db)]);
      return { ok: true, id };
    }
    case 'loanret': {
      const l = await db.prepare('SELECT * FROM inv_loan WHERE id=?').bind(String(req.id || '')).first(); if (!l) return { ok: false, error: 'امانت پیدا نشد.' };
      const n = parseIntegerOrZero(req.n) || (l.n - l.ret); if (n <= 0 || n > l.n - l.ret) return { ok: false, error: 'تعداد برگشتی درست نیست.' };
      const ret = l.ret + n, st = ret >= l.n ? 'closed' : 'open';
      await db.batch([...buildGiveBackOps(db, l.item, pickUnitsToReturn(await listHeldUnits(db, l.item, 'loan:' + l.id), n), 'in', by, 'برگشت امانت از ' + l.who, 'loan:' + l.id, l.who, { day: getDayOrToday(req.day) }),
        db.prepare('UPDATE inv_loan SET ret=?, st=? WHERE id=?').bind(ret, st, l.id), bumpInventoryVersion(db)]);
      return { ok: true, st };
    }
    /* ---- fixed assets ---- */
    case 'assets': {
      const { results } = await db.prepare('SELECT * FROM inv_asset WHERE act=1 ORDER BY cls, no').all();
      const logs = (await db.prepare('SELECT asset, COUNT(*) n, SUM(CASE WHEN kind=\'repair_out\' THEN 1 ELSE 0 END) rep, SUM(COALESCE(cost,0)) cost FROM inv_asset_log GROUP BY asset').all()).results; const L = {}; logs.forEach(l => L[l.asset] = l);
      return { ok: true, rows: results.map(a => Object.assign(a, { repairs: (L[a.id] || {}).rep || 0, repairCost: (L[a.id] || {}).cost || 0, stName: ASSET_STATUS_LABELS[a.st] || a.st, clsName: ASSET_CLASS_LABELS[a.cls] || '' })), st: ASSET_STATUS_LABELS, cls: ASSET_CLASS_LABELS };
    }
    case 'assetSave': {
      const x = req.a || {}, cls = x.cls === 'g' ? 'g' : 's', name = trimToLength(x.name, 120); if (!name) return { ok: false, error: 'نام دارایی را بنویسید.' };
      let a = x.id ? await db.prepare('SELECT * FROM inv_asset WHERE id=?').bind(String(x.id)).first() : null;
      let no = trimToLength(x.no, 30);
      if (!no) { const k = 'inv3:asset:' + cls; let c = parseIntegerOrZero(await kvGet(db, k)); if (!c) { const m = await db.prepare(`SELECT MAX(CAST(substr(no, 3) AS INTEGER)) m FROM inv_asset WHERE cls=? AND no LIKE ?`).bind(cls, (cls === 'g' ? 'ع-' : 'ت-') + '%').first(); c = (m && m.m) || 0; }
        do { c++; no = (cls === 'g' ? 'ع-' : 'ت-') + String(c).padStart(4, '0'); } while (await db.prepare('SELECT id FROM inv_asset WHERE no=?').bind(no).first()); /* a number typed by hand is skipped */ await kvSet(db, k, String(c)).run(); }
      const dup = await db.prepare('SELECT id FROM inv_asset WHERE no=? AND id<>?').bind(no, a ? a.id : '').first(); if (dup) return { ok: false, error: 'این شماره اموال قبلاً ثبت شده.' };
      const st = ASSET_STATUS_LABELS[x.st] ? x.st : (a ? a.st : 'ok'), vals = [no, cls, name, trimToLength(x.model, 120), trimToLength(x.serial, 80), trimToLength(x.loc, 120), isDay(x.buyDay) ? x.buyDay : (a ? a.buyDay : ''), parseIntegerOrZero(x.price), trimToLength(x.sup, 120), st, trimToLength(x.note, 1000), now];
      if (a) { await db.prepare('UPDATE inv_asset SET no=?, cls=?, name=?, model=?, serial=?, loc=?, buyDay=?, price=?, sup=?, st=?, note=?, upd=?, act=? WHERE id=?').bind(...vals, x.act === false ? 0 : 1, a.id).run();
        /* a changed purchase price stays in the asset's history (old and new figure, who and when) */
        if ((Number(a.price) || 0) !== vals[7]) await db.prepare('INSERT INTO inv_asset_log (id,asset,kind,day,note,cost,who,by,at) VALUES (?,?,?,?,?,?,?,?,?)').bind(uuid(), a.id, 'note', tehranDay(), 'قیمت خرید از ' + formatToman(Number(a.price) || 0) + ' به ' + formatToman(vals[7]) + ' تغییر کرد', 0, '', by, now).run();
        if (st !== a.st) await db.prepare('INSERT INTO inv_asset_log (id,asset,kind,day,note,cost,who,by,at) VALUES (?,?,?,?,?,?,?,?,?)').bind(uuid(), a.id, 'status', tehranDay(), 'وضعیت: ' + ASSET_STATUS_LABELS[st], 0, '', by, now).run(); return { ok: true, id: a.id, no }; }
      const id = uuid(); await db.prepare('INSERT INTO inv_asset (id,no,cls,name,model,serial,loc,buyDay,price,sup,st,note,upd,at,by,act) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)').bind(id, ...vals, now, by).run();
      return { ok: true, id, no };
    }
    case 'assetLog': { const { results } = await db.prepare('SELECT * FROM inv_asset_log WHERE asset=? ORDER BY at DESC').bind(String(req.id || '')).all(); return { ok: true, rows: results }; }
    case 'assetEvent': { // repair_out (to a repairer), repair_in (back, with cost), note, move (new location)
      const a = await db.prepare('SELECT * FROM inv_asset WHERE id=?').bind(String(req.id || '')).first(); if (!a) return { ok: false, error: 'دارایی پیدا نشد.' };
      const kind = ['repair_out', 'repair_in', 'note', 'move'].includes(req.kind) ? req.kind : 'note', note = trimToLength(req.note, 1000);
      if (kind === 'note' && !note) return { ok: false, error: 'یادداشت را بنویسید.' };
      const ops = [db.prepare('INSERT INTO inv_asset_log (id,asset,kind,day,note,cost,who,by,at) VALUES (?,?,?,?,?,?,?,?,?)').bind(uuid(), a.id, kind, getDayOrToday(req.day), note, parseIntegerOrZero(req.cost), trimToLength(req.who, 120), by, now)];
      if (kind === 'repair_out') ops.push(db.prepare(`UPDATE inv_asset SET st='repair', upd=? WHERE id=?`).bind(now, a.id));
      if (kind === 'repair_in') ops.push(db.prepare(`UPDATE inv_asset SET st='ok', upd=? WHERE id=?`).bind(now, a.id));
      if (kind === 'move' && trimToLength(req.who, 120)) ops.push(db.prepare('UPDATE inv_asset SET loc=?, upd=? WHERE id=?').bind(trimToLength(req.who, 120), now, a.id));
      await db.batch(ops); return { ok: true };
    }
    /* ---- kits ---- */
    case 'kits': {
      const kits = (await db.prepare('SELECT * FROM inv_kit WHERE act=1 ORDER BY name').all()).results.map(k => Object.assign(k, { parts: parseJsonOr(k.parts, []) }));
      const open = (await db.prepare(`SELECT * FROM inv_kitlog WHERE kind='out' AND ref='' ORDER BY at DESC`).all()).results.map(l => Object.assign(l, { chk: parseJsonOr(l.chk, {}) }));
      const miss = (await db.prepare(`SELECT * FROM inv_kitlog WHERE kind='in' AND missing<>'' AND missing<>'{}' ORDER BY at DESC LIMIT 200`).all()).results.map(l => Object.assign(l, { missing: parseJsonOr(l.missing, {}) }));
      return { ok: true, kits, open, miss };
    }
    case 'kitSave': {
      const x = req.k || {}, name = trimToLength(x.name, 120); if (!name) return { ok: false, error: 'نام کیت را بنویسید.' };
      const parts = (Array.isArray(x.parts) ? x.parts : []).map(p => ({ name: trimToLength(p.name, 120), n: Math.max(1, Math.min(999, parseIntegerOrZero(p.n) || 1)) })).filter(p => p.name).slice(0, 60);
      if (!parts.length) return { ok: false, error: 'اجزای کیت را بنویسید.' };
      if (x.id) { await db.prepare('UPDATE inv_kit SET name=?, parts=?, note=?, act=? WHERE id=?').bind(name, JSON.stringify(parts), trimToLength(x.note, 500), x.act === false ? 0 : 1, String(x.id)).run(); return { ok: true, id: x.id }; }
      const id = uuid(); await db.prepare('INSERT INTO inv_kit (id,name,parts,note,act,at) VALUES (?,?,?,?,1,?)').bind(id, name, JSON.stringify(parts), trimToLength(x.note, 500), now).run(); return { ok: true, id };
    }
    case 'kitOut': { // handed to an assistant for a surgery; the storekeeper names the assistant
      const k = await db.prepare('SELECT * FROM inv_kit WHERE id=? AND act=1').bind(String(req.kit || '')).first(); if (!k) return { ok: false, error: 'کیت پیدا نشد.' };
      const asst = trimToLength(req.asst, 120); if (!asst) return { ok: false, error: 'نام دستیار تحویل‌گیرنده را بنویسید.' };
      const open = await db.prepare(`SELECT id FROM inv_kitlog WHERE kit=? AND kind='out' AND ref=''`).bind(k.id).first(); if (open) return { ok: false, error: 'این کیت هنوز برنگشته؛ اول «برگشت کیت» را ثبت کنید.' };
      const parts = parseJsonOr(k.parts, []), chk = {}; parts.forEach(p => chk[p.name] = req.chk && req.chk[p.name] !== undefined ? Math.max(0, Math.min(p.n, parseIntegerOrZero(req.chk[p.name]))) : p.n);
      const missing = {}; parts.forEach(p => { if (chk[p.name] < p.n) missing[p.name] = p.n - chk[p.name]; });
      let pname = trimToLength(req.pname, 120); const plan = trimToLength(req.plan, 60); if (plan && !pname) { const o = await getRow(db, plan); if (o) pname = o.name || ''; }
      const id = uuid(); await db.prepare('INSERT INTO inv_kitlog (id,kit,kind,plan,pname,asst,day,chk,missing,note,by,at,ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, k.id, 'out', plan, pname, asst, getDayOrToday(req.day), JSON.stringify(chk), JSON.stringify(missing), trimToLength(req.note, 300), by, now, '').run();
      return { ok: true, id, missing };
    }
    case 'kitIn': { // back from the assistant: checklist of the parts handed out (the kit may have been edited since); short parts, or parts not on the checklist sent, are recorded as missing with the responsible assistant
      const o = await db.prepare(`SELECT * FROM inv_kitlog WHERE id=? AND kind='out' AND ref=''`).bind(String(req.id || '')).first(); if (!o) return { ok: false, error: 'تحویل باز پیدا نشد.' };
      const out = parseJsonOr(o.chk, {}), chk = {}, missing = {};
      Object.keys(out).forEach(p => { const had = out[p], got = req.chk ? Math.max(0, Math.min(999, parseIntegerOrZero(req.chk[p]))) : had; chk[p] = got; if (got < had) missing[p] = had - got; });
      const id = uuid();
      await db.batch([db.prepare('INSERT INTO inv_kitlog (id,kit,kind,plan,pname,asst,day,chk,missing,note,by,at,ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, o.kit, 'in', o.plan, o.pname, o.asst, getDayOrToday(req.day), JSON.stringify(chk), JSON.stringify(missing), trimToLength(req.note, 300), by, now, o.id),
        db.prepare('UPDATE inv_kitlog SET ref=? WHERE id=?').bind(id, o.id)]);
      return { ok: true, id, missing, lost: Object.keys(missing).length };
    }
    case 'kitlog': { const from = isDay(req.from) ? req.from : addDays(-90), to = isDay(req.to) ? req.to : tehranDay(); const { results } = await db.prepare('SELECT l.*, k.name kname FROM inv_kitlog l JOIN inv_kit k ON k.id=l.kit WHERE l.day>=? AND l.day<=? ORDER BY l.at DESC LIMIT 500').bind(from, to).all(); return { ok: true, from, to, rows: results.map(l => Object.assign(l, { chk: parseJsonOr(l.chk, {}), missing: parseJsonOr(l.missing, {}) })) }; }
    /* ---- general consumables (غیرتخصصی) ---- */
    case 'genNew': {
      const name = trimToLength(req.name, 120); if (!name) return { ok: false, error: 'نام قلم را بنویسید.' };
      const k = 'gen|' + normalizeName(name); const ex = await db.prepare('SELECT id FROM inv_items WHERE k=?').bind(k).first(); if (ex) return { ok: false, error: 'این قلم قبلاً ثبت شده.' };
      const id = uuid(); await db.batch([db.prepare('INSERT INTO inv_items (id,k,kind,b,sys,d,l,name,unit,min,qty,upd,act) VALUES (?,?,?,?,?,?,?,?,?,?,0,?,1)').bind(id, k, 'gen', '', '', '', '', name, trimToLength(req.unit, 20) || 'عدد', Math.max(0, Math.min(9999, parseIntegerOrZero(req.min))), now), bumpInventoryVersion(db)]);
      return { ok: true, id };
    }
    case 'gen': { const { results } = await db.prepare(`SELECT * FROM inv_items WHERE kind='gen' AND (act=1 OR qty<>0) ORDER BY name`).all(); return { ok: true, rows: results.map(x => Object.assign({ id: x.id, name: x.name, unit: x.unit, min: x.min, qty: x.qty, avg: x.avg, cq: x.cq }, ROLES_SEEING_STOCK_PRICES[role] ? { val: Number(x.val) || 0 } : {})) }; }
    /* ---- brand × size chart: stock, used in the period, need ---- */
    case 'chart': {
      const days = Math.max(7, Math.min(365, parseIntegerOrZero(req.days) || 90)), cover = Math.max(7, Math.min(365, parseIntegerOrZero(req.cover) || 60)), since = addDays(-days);
      const [it, us] = await db.batch([db.prepare(`SELECT id, kind, b, sys, d, l, name, qty, min, cq FROM inv_items WHERE kind='fix' AND (act=1 OR qty<>0)`), db.prepare(`SELECT item, -SUM(delta) n FROM inv_moves WHERE ${INV_USED} AND day>=? GROUP BY item`).bind(since)]);
      const U = {}; us.results.forEach(x => U[x.item] = x.n);
      const rows = it.results.map(x => { const used = Math.max(0, U[x.id] || 0), qty = Math.max(0, Number(x.qty) || 0), target = Math.max(Number(x.min) || 0, Math.ceil(used / days * cover)); return { item: x.id, b: [x.b, x.sys].filter(Boolean).join(' '), size: [x.d, x.l].filter(Boolean).join('×'), d: x.d, l: x.l, qty, cq: Number(x.cq) || 0, used, need: Math.max(0, target - qty), min: Number(x.min) || 0 }; });
      return { ok: true, days, cover, rows };
    }
    default: return { ok: false, error: 'عملیات ناشناخته' };
  }
}
/* the consigned units an item owes its supplier for: units given back to their own supplier are not owed */
const CONSIGN_TAKEN = `cu<>0 AND NOT (type='ret' AND COALESCE(ref,'')='' AND (COALESCE(sup,'')='' OR EXISTS (SELECT 1 FROM inv_moves c WHERE c.item=inv_moves.item AND c.consign=1 AND c.sup=inv_moves.sup)))`;
/* the consigned state of an item: price = the last consignment price, owed = used units not settled yet */
async function getConsignmentState(db, id) {
  const r = await db.prepare(`SELECT (SELECT price FROM inv_moves WHERE item=? AND consign=1 AND price IS NOT NULL ORDER BY at DESC, rowid DESC LIMIT 1) p, (SELECT MAX(price) FROM inv_cset WHERE item=?) sp, COALESCE((SELECT SUM(cu) FROM inv_moves WHERE item=? AND ${CONSIGN_TAKEN}),0)-COALESCE((SELECT SUM(n) FROM inv_cset WHERE item=?),0) owed`).bind(id, id, id, id).first();
  return { price: r.p || r.sp || 0, owed: r.owed };
}
function getStockItemLabel(i) { if (!i) return ''; if (i.kind === 'other' || i.kind === 'gen') return i.name || ''; const bs = [i.b, i.sys].filter(Boolean).join(' '); return bs + (i.kind === 'fix' ? ' ' + [i.d, i.l].filter(Boolean).join('×') : ' ' + (i.kind === 'heal' ? 'هیلینگ ' : i.kind === 'cover' ? 'کاور ' : i.kind === 'abut' ? 'اباتمنت ' : '') + (i.d || '')); }
