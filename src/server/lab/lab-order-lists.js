/* listLabOrders: the lab orders of the page (with the notes for the lab and the paused-prosthesis flag); the lab also gets the remembered work types, even
   when nothing changed since its version */
async function listLabOrders(db, ver, role) {
  if (role === 'lab') await removeObsoleteLabSteps(db); /* m36 */
  const v = (await kvGet(db, 'lver')) || '0';
  let r;
  if (ver && String(ver) === v) r = { ok: true, same: true, ver: v };
  else {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const { results } = await db.prepare(`SELECT l.*, p.data AS pdata, p.pros AS ppros, (SELECT COUNT(*) FROM lab_file f WHERE f.lab=l.id AND f.del=0 AND f.done=1) AS nf FROM labs l LEFT JOIN plans p ON p.id=l.plan WHERE l.st NOT IN ('done','cancel') OR l.upd>=? ORDER BY l.due`).bind(since).all();
    const items = results.map(r => { const h = parseJsonOr(r.pdata, {}).h || {}; return { id: r.id, plan: r.plan, name: r.name, st: r.st, due: r.due, created: r.created, upd: r.upd, data: parseJsonOr(r.data, {}), log: parseJsonOr(r.log, []),
      no: r.no || null, nf: r.nf || 0, ptype: r.ppros ? getProsthesisType(parseJsonOr(r.ppros, {})) : '', age: h.age || '', doc: h.doc || '', phone: (role === 'lab' || role === 'manager') ? '' : (h.phone || '') }; });
    if (role === 'lab') await attachOpenOrderSteps(db, items);
    r = { ok: true, ver: v, items };
  }
  try { if (role === 'lab' && r && r.ok && !r.same && Array.isArray(r.items) && r.items.length) await attachNotesForLab(db, r.items); } catch (e) { console.error('pk3 labList', e && e.message); } /* pk3 */
  try { if (r && r.ok && Array.isArray(r.items) && r.items.length) { const S = await getPausedProsthesisPlans(db); r.items.forEach(x => markPausedProsthesisOrder(S, x)); } } catch (e) { console.error('m23 labList', e && e.message); } /* m23 */
  if (r && r.ok && role === 'lab') { try { r.m36 = { stwt: parseJsonOr(await kvGet(db, 'm36:stwt'), {}) || {} }; } catch (e) { } } /* m36 */
  return r;
}

/* getLabOrder: one order with its steps, files and returns, and the paused-prosthesis flag; a plain lab employee reaches only the orders referred to him,
   without money */
async function getLabOrder(db, req, role) {
  const me40 = role === 'lab' ? await getPlainLabEmployee(db, req) : null;
  if (me40 && !(await canAccessLabOrder(db, me40, req.lid))) return LAB_ORDER_NOT_REFERRED;
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const p = await getRow(db, l.plan), h = p ? (parseJsonOr(p.data, {}) || {}).h || {} : {}, pr = p ? parseJsonOr(p.pros, {}) || {} : {};
  const [steps, files, rets] = await Promise.all([listLabSteps(db, l.id), db.prepare('SELECT id, kind, name, size, gz, n, done, by, uid, role, at FROM lab_file WHERE lab=? AND del=0 ORDER BY at').bind(l.id).all(), db.prepare('SELECT * FROM lab_ret WHERE lab=? ORDER BY at DESC').bind(l.id).all()]);
  const r = { ok: true, order: { id: l.id, no: l.no, plan: l.plan, name: l.name, st: l.st, due: l.due, created: l.created, upd: l.upd, data: parseJsonOr(l.data, {}) || {}, log: parseJsonOr(l.log, []) || [], age: h.age || '', doc: h.doc || '', ptype: pr.type ? getProsthesisType(pr) : '', arcMsg: p ? listPaperNotesForLab(p) : [] }, /* arc10 */
    steps, files: files.results, rets: rets.results, me: role === 'lab' ? await getLabActor(db, req) : null };
  try { if (r && r.ok && r.order) markPausedProsthesisOrder(await getPausedProsthesisPlans(db), r.order); } catch (e) { console.error('m23 labOrder', e && e.message); }
  if (me40 && r && r.ok && r.order) { r.order.data = hideLabMoneyFields(r.order.data); r.order.log = hideMoneyLogEntries(r.order.log); r.m40 = 1; }
  return r;
}

function toLabOrderRow(r, steps) {
  const h = (parseJsonOr(r.pdata, {}) || {}).h || {}, d = parseJsonOr(r.data, {}) || {}, S = steps || [];
  const cur = S.filter(s => s.st === 'pend' || s.st === 'acc').sort((a, b) => a.idx - b.idx)[0];
  return { id: r.id, plan: r.plan, name: r.name, st: r.st, due: r.due, created: r.created, upd: r.upd, data: d, no: r.no || null, age: h.age || '', doc: d.doc || h.doc || '', nf: r.nf || 0,
    cur: r.st === 'making' ? (cur ? cur.dname + (cur.st === 'acc' ? ' (پذیرفته‌شده' + (cur.acc_name ? ' · ' + cur.acc_name : '') + ')' : '') : 'همه‌ی مراحل انجام شد') : '', nsteps: S.length, ndone: S.filter(s => s.st === 'done' || s.st === 'skip').length,
    inv: r.inv_id ? { id: r.inv_id, no: r.inv_no, total: r.inv_total } : null, acct: r.acct_id || d.acct || '', acctName: r.acct_name || '' };
}
/* the orders of the lab cartable, with the notes for the lab */
async function listLabOfficeOrders(db, req) {
  await fillMissingLabOrderAccounts(db);
  const v = String(req.view || 'all'), W = ['1=1'], B = [];
  const V = { all: '', active: "l.st IN ('recv','making')", renewed: "(l.st='redo' OR COALESCE(json_extract(l.data,'$.redo'),0)>0 OR COALESCE(json_extract(l.data,'$.renew'),0)>0 OR EXISTS (SELECT 1 FROM lab_ret r WHERE r.lab=l.id))", done: "l.st IN ('ready','done')", edited: "COALESCE(json_extract(l.data,'$.edits'),0)>0", fresh: "l.st IN ('new','redo')", cancel: "l.st='cancel'" };
  if (V[v]) W.push(V[v]);
  const q = trimToLength(String(req.q || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/^#/, '').trim(), 60);
  if (q) { if (/^\d+$/.test(q)) { W.push('(l.no=? OR l.name LIKE ?)'); B.push(Number(q), '%' + q + '%'); } else { W.push("(l.name LIKE ? OR json_extract(l.data,'$.doc') LIKE ? OR json_extract(l.data,'$.clinic') LIKE ?)"); B.push('%' + q + '%', '%' + q + '%', '%' + q + '%'); } }
  if (isDay(req.from)) { W.push('l.created>=?'); B.push(getTehranDayStartIso(req.from)); }
  if (isDay(req.to)) { W.push('l.created<?'); B.push(getTehranDayStartIso(addDaysTo(req.to, 1))); }
  if (req.acct) { W.push("json_extract(l.data,'$.acct')=?"); B.push(String(req.acct)); }
  if (req.wt) { W.push("CAST(json_extract(l.data,'$.wtid') AS INTEGER)=?"); B.push(Number(req.wt)); }
  if (req.st && LAB_ORDER_STATUSES.includes(req.st)) { W.push('l.st=?'); B.push(req.st); }
  const lim = Math.min(200, Number(req.limit) || 100), off = Math.max(0, Number(req.page || 0)) * lim;
  const base = `FROM labs l LEFT JOIN plans p ON p.id=l.plan LEFT JOIN lab_inv i ON i.lab=l.id AND i.st<>'void' LEFT JOIN lab_acct a ON a.id=COALESCE(json_extract(l.data,'$.acct'),i.acct) WHERE ${W.join(' AND ')}`;
  let rows = (await db.prepare(`SELECT l.*, p.data AS pdata, i.id AS inv_id, i.no AS inv_no, i.total AS inv_total, a.id AS acct_id, a.name AS acct_name, (SELECT COUNT(*) FROM lab_file f WHERE f.lab=l.id AND f.del=0 AND f.done=1) AS nf ${base} ORDER BY l.created DESC LIMIT ? OFFSET ?`).bind(...B, lim, off).all()).results;
  const total = (await db.prepare(`SELECT COUNT(*) n ${base}`).bind(...B).first()).n;
  const ids = rows.map(r => r.id), st = {};
  if (ids.length) for (const s of (await db.prepare(`SELECT * FROM lab_step WHERE lab IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results) (st[s.lab] = st[s.lab] || []).push(s);
  let items = rows.map(r => toLabOrderRow(r, st[r.id]));
  const res = { ok: true, items, total, page: Number(req.page || 0), lim };
  /* pk3: the notes addressed to the lab ride on the cards */
  try { if (res && res.ok && Array.isArray(res.items) && res.items.length) await attachNotesForLab(db, res.items); } catch (e) { console.error('pk3 l5List', e && e.message); }
  return res;
}

/* ---------- lab6 (owner, 2026-11-03): Hani parity — orders list (filters, columns, row menu), workbench, دفتر معین with grouped invoices,
   delete / restore orders, multi-part orders (per jaw / tooth group) and changing a process midway ---------- */
const cleanLabSearchText = s => trimToLength(String(s || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/^#/, '').trim(), 60);
/* orders list with Hani filters */
const LAB_STATUS_FILTERS = { wait: "l.st IN ('new','recv')", doing: "l.st='making' AND COALESCE(json_extract(l.data,'$.cur.all'),0)=0", staffdone: "l.st='making' AND json_extract(l.data,'$.cur.all')=1", done: "l.st='ready'", deliv: "l.st='done'", redo: "l.st='redo'",
  cancelInv: "l.st='cancel' AND EXISTS (SELECT 1 FROM lab_inv i WHERE i.lab=l.id AND i.st<>'void')", cancelNo: "l.st='cancel' AND NOT EXISTS (SELECT 1 FROM lab_inv i WHERE i.lab=l.id AND i.st<>'void')", mrj: "json_extract(l.data,'$.mrj') IS NOT NULL" };
/* the filtered orders list, with the notes for the lab and the paused-prosthesis flag */
async function listFilteredLabOrders(db, req) {
  await fillMissingLabOrderAccounts(db);
  const v = String(req.view || 'all'), W = [], B = [];
  const V = { all: '', active: "l.st IN ('recv','making')", renewed: "(l.st='redo' OR COALESCE(json_extract(l.data,'$.redo'),0)>0 OR COALESCE(json_extract(l.data,'$.renew'),0)>0 OR EXISTS (SELECT 1 FROM lab_ret r WHERE r.lab=l.id))", done: "l.st IN ('ready','done')", edited: "COALESCE(json_extract(l.data,'$.edits'),0)>0", fresh: "l.st IN ('new','redo')", cancel: "l.st='cancel'" };
  if (v === 'del') W.push("json_extract(l.data,'$.del') IS NOT NULL"); else { W.push("json_extract(l.data,'$.del') IS NULL"); if (V[v]) W.push(V[v]); }
  const IN = (col, vals) => { W.push(`${col} IN (${vals.map(() => '?').join(',')})`); B.push(...vals); };
  const q = cleanLabSearchText(req.q); if (q) { if (/^\d+$/.test(q)) { W.push('(l.no=? OR l.name LIKE ?)'); B.push(Number(q), '%' + q + '%'); } else { W.push("(l.name LIKE ? OR json_extract(l.data,'$.doc') LIKE ? OR json_extract(l.data,'$.clinic') LIKE ?)"); B.push('%' + q + '%', '%' + q + '%', '%' + q + '%'); } }
  const ac = toTextList(req.accts).concat(toTextList(req.acct)); if (ac.length) IN("json_extract(l.data,'$.acct')", ac);
  const docs = toTextList(req.docs); if (docs.length) IN("json_extract(l.data,'$.doc')", docs);
  const wts = toTextList(req.wts).concat(toTextList(req.wt)).map(Number).filter(Boolean); if (wts.length) { const qm = wts.map(() => '?').join(','); W.push(`(CAST(json_extract(l.data,'$.wtid') AS INTEGER) IN (${qm}) OR EXISTS (SELECT 1 FROM json_each(l.data,'$.parts') pp WHERE CAST(json_extract(pp.value,'$.wtid') AS INTEGER) IN (${qm})))`); B.push(...wts, ...wts); }
  const cols = toTextList(req.colors); if (cols.length) IN("json_extract(l.data,'$.shade')", cols);
  if (Number(req.dept)) { const dp = (await getLabDefinitions(db)).depts.find(x => x.id === Number(req.dept)); W.push("l.st='making' AND (EXISTS (SELECT 1 FROM lab_step s WHERE s.lab=l.id AND s.dept=? AND s.st='acc') OR json_extract(l.data,'$.cur.d') LIKE ?)"); B.push(Number(req.dept), '%' + (dp ? dp.name : '#') + '%'); }
  const stf = toTextList(req.staff); if (stf.length) { const qm = stf.map(() => '?').join(','); W.push(`EXISTS (SELECT 1 FROM lab_step s WHERE s.lab=l.id AND (s.acc_by IN (${qm}) OR s.done_by IN (${qm})))`); B.push(...stf, ...stf); }
  if (req.name) { W.push('l.name LIKE ?'); B.push('%' + trimToLength(req.name, 60) + '%'); }
  if (cleanLabSearchText(req.no)) { W.push('l.no=?'); B.push(Number(cleanLabSearchText(req.no)) || -1); }
  if (cleanLabSearchText(req.box)) { W.push("CAST(json_extract(l.data,'$.box') AS TEXT)=?"); B.push(String(Number(cleanLabSearchText(req.box)) || cleanLabSearchText(req.box))); }
  if (cleanLabSearchText(req.file)) { W.push("json_extract(l.data,'$.file') LIKE ?"); B.push('%' + cleanLabSearchText(req.file) + '%'); }
  if (LAB_STATUS_FILTERS[req.stat]) W.push(LAB_STATUS_FILTERS[req.stat]); else if (req.st && LAB_ORDER_STATUSES.includes(req.st)) { W.push('l.st=?'); B.push(req.st); }
  const dcol = req.dm === 'end' ? "COALESCE(json_extract(l.data,'$.readyAt'), CASE WHEN l.st IN ('ready','done') THEN l.upd END)" : 'l.created';
  if (isDay(req.from)) { W.push(dcol + '>=?'); B.push(getTehranDayStartIso(req.from)); } if (isDay(req.to)) { W.push(dcol + '<?'); B.push(getTehranDayStartIso(addDaysTo(req.to, 1))); }
  const lcol = '(SELECT MAX(done_at) FROM lab_step s WHERE s.lab=l.id)';
  if (isDay(req.lfrom)) { W.push(lcol + '>=?'); B.push(getTehranDayStartIso(req.lfrom)); } if (isDay(req.lto)) { W.push(lcol + '<?'); B.push(getTehranDayStartIso(addDaysTo(req.lto, 1))); }
  const lim = Math.min(200, Number(req.limit) || 100), off = Math.max(0, Number(req.page || 0)) * lim;
  const base = `FROM labs l LEFT JOIN plans p ON p.id=l.plan LEFT JOIN lab_acct a ON a.id=json_extract(l.data,'$.acct') WHERE ${W.join(' AND ')}`;
  const rows = (await db.prepare(`SELECT l.*, p.data AS pdata, a.id AS acct_id, a.name AS acct_name, a.code AS acct_code, ${lcol} AS last_at,
    (SELECT id FROM lab_inv i WHERE i.lab=l.id AND i.st<>'void' ORDER BY no LIMIT 1) AS inv_id, (SELECT MIN(no) FROM lab_inv i WHERE i.lab=l.id AND i.st<>'void') AS inv_no, (SELECT SUM(total) FROM lab_inv i WHERE i.lab=l.id AND i.st<>'void') AS inv_total,
    (SELECT COUNT(*) FROM lab_inv i WHERE i.lab=l.id AND i.st<>'void' AND i.fac IS NOT NULL) AS inv_fac, (SELECT COUNT(*) FROM lab_file f WHERE f.lab=l.id AND f.del=0 AND f.done=1) AS nf ${base} ORDER BY l.created DESC LIMIT ? OFFSET ?`).bind(...B, lim, off).all()).results;
  const total = (await db.prepare(`SELECT COUNT(*) n ${base}`).bind(...B).first()).n;
  const ids = rows.map(r => r.id), st = {};
  if (ids.length) for (const s of (await db.prepare(`SELECT * FROM lab_step WHERE lab IN (${ids.map(() => '?').join(',')}) ORDER BY idx`).bind(...ids).all()).results) (st[s.lab] = st[s.lab] || []).push(s);
  const items = rows.map(r => { const x = toLabOrderRow(r, st[r.id]), S = st[r.id] || [], ld = S.filter(s => s.done_at).sort((a, b) => a.done_at < b.done_at ? 1 : -1)[0];
    x.acctCode = r.acct_code || ''; x.lastAt = r.last_at || ''; x.lastDept = ld ? ld.dname : ''; if (x.inv) { x.inv.fac = r.inv_fac || 0; }
    if (x.data.parts && r.st === 'making') x.cur = x.data.parts.map(p => { const ss = S.filter(s => s.part === p.p), c = ss.filter(s => s.st === 'acc')[0] || ss.filter(s => s.st === 'pend' && isLabStepAvailable(S, s, 'making'))[0]; return p.label + ': ' + (c ? c.dname : 'تمام'); }).join(' · ');
    return x; });
  const res = { ok: true, items, total, page: Number(req.page || 0), lim };
  /* pk3: the notes addressed to the lab ride on the cards */
  try { if (res && res.ok && Array.isArray(res.items) && res.items.length) await attachNotesForLab(db, res.items); } catch (e) { console.error('pk3 l6List', e && e.message); }
  /* m23: open orders of a patient whose prosthesis is paused carry data.pz (computed, never stored) */
  try { if (res && res.ok && Array.isArray(res.items) && res.items.length) { const S = await getPausedProsthesisPlans(db); res.items.forEach(x => markPausedProsthesisOrder(S, x)); } } catch (e) { console.error('m23 l6List', e && e.message); }
  return res;
}
