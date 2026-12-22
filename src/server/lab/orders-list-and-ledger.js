/* ---------- lab6 (owner, 2026-11-03): Hani parity — orders list (filters, columns, row menu), workbench, دفتر معین with grouped invoices,
   delete / restore orders, multi-part orders (per jaw / tooth group) and changing a process midway ---------- */
let L6_OK = false;
/* lab5 ops that add a record each time: a repeated send (same sendId) returns the first result */
const LAB5_ONCE = { pay: 1, pay6: 1, madd: 1, facMake: 1, ret: 1, renew: 1, perf: 1, onote: 1 };
async function l6Init(db) {
  if (L6_OK) return; await l2Init(db); await l5Init(db);
  for (const [t, c] of [['lab_step', 'part TEXT'], ['lab_step', 'dc INTEGER'], ['lab_inv', 'part TEXT'], ['lab_inv', 'fac TEXT'], ['lab_inv', 'mat INTEGER'], ['lab_inv', 'matinfo TEXT'], ['lab_inv', 'dpct REAL'], ['lab_inv', 'kind TEXT'], ['lab_pay', 'type TEXT'], ['lab_pay', 'chq TEXT'], ['lab_pay', 'chqday TEXT'], ['lab_pay', 'fac TEXT']]) { try { await db.prepare(`ALTER TABLE ${t} ADD COLUMN ${c}`).run(); } catch (e) { } }
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS lab_fac (id TEXT PRIMARY KEY, no INTEGER, acct TEXT, title TEXT, day TEXT, at TEXT, sum INTEGER, disc INTEGER, total INTEGER, st TEXT, note TEXT, by TEXT, del INTEGER DEFAULT 0)'),
    db.prepare('CREATE INDEX IF NOT EXISTS lab_inv_fac ON lab_inv (fac)'), db.prepare('CREATE INDEX IF NOT EXISTS lab_fac_acct ON lab_fac (acct)')]);
  L6_OK = true;
}
const l6Arr = (x, n) => (Array.isArray(x) ? x : (x === undefined || x === null || x === '' ? [] : [x])).map(v => tcut(String(v), 80)).filter(Boolean).slice(0, n || 60);
const l6Q = s => tcut(String(s || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/^#/, '').trim(), 60);
const l6TB = x => { const o = {}; if (x && typeof x === 'object') for (const k of Object.keys(x).slice(0, 32)) { if (/^([UL][RL][1-8])$/.test(k) && tcut(x[k], 60)) o[k] = tcut(x[k], 60); } return o; };
const l6TK = v => /^([UL][RL][1-8])$/.test(v);
const l6Log = (l, e) => { const g = parse(l.log, []) || []; g.push(Object.assign({ st: '', at: nowIso(), lab: 1 }, e)); return JSON.stringify(g.slice(-80)); };
/* moein rows (lab_inv): one per order, or one per part
   layers: lab7 M1 / O2 / A1 / M3 (the lab6 body was replaced at import, before any call): moein rows follow the order's shape; a shape change never
   bills the same teeth twice; 'keep' re-price keeps the agreed unit price.
   After an edit of the order ('keep', or 'list' = priced again from the price list; old = the order's data before the edit) only the order's own line
   (the first) is priced: the extra lines, the typed discount and, with 'keep', a total typed over the lines stay. The same number of units of the same
   work keeps the whole row. true = everything from the price list */
async function l6Make(db, l, d, by, force, old) {
  const S = await l5Set(db), A = await l5Accts(db), acct = await l5AcctOf(db, l, d, S, A);
  if (!acct) return { ok: false, error: 'اول «طرف حساب» این سفارش را در «ویرایش سفارش» تعیین کنید.' };
  const isP = Array.isArray(d.parts) && d.parts.length > 0, parts = isP ? d.parts : [{ p: '', teeth: d.teeth || [], wtid: d.wtid, label: '' }];
  const rows = (await db.prepare(`SELECT * FROM lab_inv WHERE lab=? AND st<>'void' AND COALESCE(kind,'')=''`).bind(l.id).all()).results, ops = [], now = nowIso(); let first = null; const warn = [];
  const other = rows.filter(r => isP ? !r.part : !!r.part), allP = (d.partsOld || []).concat(d.parts || []), billed = new Set();
  for (const r of other) { if (!r.fac) { const ln = parse(r.lines, []) || [], amts = ln.reduce((s, x) => s + (Number(x.amt) || 0), 0) + (Number(r.mat) || 0);
      if (ln.length > 1 || Number(r.disc) || Number(r.mat) || (Number(r.sum) || 0) !== amts) warn.push('ردیف قبلی این سفارش (' + ux2N(r.total) + ') باطل شد چون تقسیم بخش‌های آن عوض شده؛ ردیف اضافه، تخفیف یا مبلغ دستی آن را در ردیف تازه بنویسید.');
      ops.push(db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, r.id)); continue; }
    (r.part ? ((allP.filter(p => p.p === r.part).pop() || {}).teeth || []) : (d.teeth || [])).forEach(k => billed.add(k)); }
  for (const p of parts) {
    const ex = rows.find(r => !other.includes(r) && (r.part || '') === (p.p || '')); if (ex && (!force || ex.fac)) { first = first || ex.id; continue; }
    const tt = (p.teeth || []).filter(k => !billed.has(k)); if (!ex && billed.size && !tt.length) continue;
    const pr = await l5Price(db, l, Object.assign({}, d, { teeth: tt, wtid: p.wtid || d.wtid }), acct, A); if (p.label) pr.lines.forEach(x => { x.t += ' — ' + p.label; });
    const mat = ex ? Number(ex.mat) || 0 : 0, dpct = ex ? Number(ex.dpct) || 0 : 0, keep = force === 'keep'; let typed = null;
    if (ex && force !== true) {
      const ln = parse(ex.lines, []) || [], a = ln[0] || {}, rest = ln.slice(1), pq = (Number(a.p) || 0) * (Number(a.q) || 0), own = (Number(ex.sum) || 0) - mat - rest.reduce((s, x) => s + (Number(x.amt) || 0), 0);
      if (own !== (Number(a.amt) || 0) && own !== pq + (Number(a.b) || 0)) typed = Number(ex.sum) || 0; /* mset sum: not the total of the lines */
      const po = old ? (old.parts || []).find(x => x.p === p.p) || old : null, sameWt = !!po && Number(po.wtid || old.wtid || 0) === Number(p.wtid || d.wtid || 0), u = a.u || (pr.lines[0] || {}).u, n = t => l5Units({ teeth: (t || []).filter(k => !billed.has(k)) }, u);
      if (keep && sameWt && (ln.length || typed !== null) && n(po.teeth) === n(p.teeth)) { if (ex.acct !== acct) ops.push(db.prepare('UPDATE lab_inv SET acct=?, upd=? WHERE id=?').bind(acct, now, ex.id)); first = first || ex.id; continue; }
      const x = pr.lines[0];
      if (x && rest.length && po && x.u === u) { x.q = Math.max(0, (Number(a.q) || 0) + n(p.teeth) - n(po.teeth)); x.amt = Math.round(x.p * x.q + x.b); } /* the units may be split over several lines: the own line takes only the difference */
      if (keep && a.t !== undefined && x) { x.p = Number(a.p) || 0; if (sameWt) x.b = Math.round((Number(a.amt) || 0) - pq); x.amt = Math.round(x.p * x.q + Number(x.b || 0)); }
      else if (keep && !x) pr.lines = ln.slice(0, 1);
      else if (!x && rest.length) pr.lines = [{ t: tcut(p.wt || d.wt, 120) || 'ردیف', q: 1, u: 'item', p: 0, b: 0, amt: 0 }]; /* no price in the list: the first line stays the order's own */
      pr.lines = pr.lines.concat(rest);
      if (typed !== null) warn.push(keep ? 'مبلغ این کار دستی نوشته شده بود و عوض نشد؛ اگر باید عوض شود، از «دفتر معین فاکتورها» اصلاح کنید.' : 'مبلغ دستی قبلی این کار (' + ux2N(typed) + ') کنار رفت و از لیست قیمت حساب شد.');
    }
    const sum = keep && typed !== null ? typed : pr.lines.reduce((s, x) => s + x.amt, 0) + mat, disc = dpct ? Math.round(sum * dpct / 100) : ex && force !== true ? Math.min(sum, Number(ex.disc) || 0) : 0, vat = Math.round((sum - disc) * (Number(S.vat) || 0) / 100);
    if (ex) { ops.push(db.prepare('UPDATE lab_inv SET acct=?, lines=?, sum=?, disc=?, vat=?, total=?, note=?, upd=? WHERE id=?').bind(acct, JSON.stringify(pr.lines), sum, disc, vat, sum - disc + vat, pr.note || ex.note || '', now, ex.id)); first = first || ex.id; }
    else { const id = uuid(); first = first || id; ops.push(db.prepare(`INSERT INTO lab_inv (id,no,lab,acct,at,day,lines,sum,disc,vat,total,st,note,by,upd,part,mat,dpct) VALUES (?,${m33NoNext('lab_inv')},?,?,?,?,?,?,0,?,?,'open',?,?,?,?,0,0)`).bind(id, l.id, acct, now, tehranDay(), JSON.stringify(pr.lines), sum, vat, sum + vat, pr.note || '', tcut(by, 60) || 'لابراتوار', now, p.p || null)); }
  }
  if (ops.length) await db.batch(ops);
  return Object.assign({ ok: true, id: first }, warn.length ? { warn: [...new Set(warn)].join(' ') } : {});
}
/* start with parts */
async function l6StartParts(db, req) {
  const me = await l2Me(db, req); if (!me.recep && !me.sup && !me.nw) return { ok: false, error: 'شروع کار با حساب پذیرش یا سرپرست لابراتوار است.' };
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const steps0 = await l2Steps(db, l.id);
  if (!['new', 'recv', 'redo'].includes(l.st) && !(l.st === 'making' && !steps0.length)) return { ok: false, error: 'این سفارش در حال ساخت است یا بسته شده.' };
  const defs = await l2Defs(db), d = parse(l.data, {}) || {}, P = req.parts.slice(0, 8), parts = [], ops = [db.prepare('DELETE FROM lab_step WHERE lab=?').bind(l.id)];
  let idx = 0;
  for (let i = 0; i < P.length; i++) {
    const x = P[i] || {}, wt = defs.wts.find(w => w.id === Number(x.wt)); if (!wt) return { ok: false, error: `نوع کارِ بخش ${i + 1} را انتخاب کنید.` };
    const proc = defs.procs.find(p => p.id === Number(x.proc || wt.proc)); if (!proc || !proc.steps.length) return { ok: false, error: `برای بخش ${i + 1} پروسه تعریف نشده؛ پروسه را انتخاب کنید.` };
    const teeth = (Array.isArray(x.teeth) ? x.teeth : []).map(v => tcut(v, 4)).filter(l6TK).slice(0, 32);
    const label = tcut(x.label, 40) || (teeth.length ? teeth.join(' ') : 'بخش ' + (i + 1)), p = 'p' + (i + 1);
    parts.push({ p, label, teeth, wtid: wt.id, wt: wt.name, proc: proc.id, procName: proc.name });
    proc.steps.forEach(s => { const dp = defs.depts.find(z => z.id === Number(s.d));
      ops.push(db.prepare('INSERT INTO lab_step (id,lab,idx,dept,dname,grp,st,part) VALUES (?,?,?,?,?,?,?,?)').bind(uuid(), l.id, idx++, Number(s.d), dp ? dp.name : '؟', Number(s.g) ? (i + 1) * 100 + Number(s.g) : 0, 'pend', p)); });
  }
  if (parts.length < 2) return { ok: false, error: 'برای سفارش چندبخشی دست‌کم دو بخش لازم است.' };
  if (Array.isArray(d.parts)) d.partsOld = (d.partsOld || []).concat(d.parts).slice(-16); d.parts = parts; d.wt = parts.map(p => p.wt).join(' + '); d.wtid = parts[0].wtid; d.proc = parts[0].proc; d.procName = parts.map(p => p.procName).join(' + ');
  d.renew = (Number(d.renew) || 0) + (steps0.length ? 1 : 0);
  if (req.box !== undefined) d.box = tcut(req.box, 20); if (req.prio !== undefined) d.prio = req.prio === 'urgent' ? 'urgent' : '';
  const note = tcut(req.note, 500), msg = 'دریافت و شروع کار چندبخشی: ' + parts.map(p => p.label + ' ← ' + p.wt).join(' · ') + m27Drop(d, steps0.map(s => s.id), me.name);
  ops.push(db.prepare(`UPDATE labs SET st='making' WHERE id=?`).bind(l.id), bump(db)); await db.batch(ops);
  const o2 = []; await l2SaveCur(db, Object.assign({}, l, { st: 'making' }), d, o2, { st: 'making', at: nowIso(), by: me.name, note: msg + (note ? ' — ' + note : ''), lab: 1 }); await db.batch(o2);
  try { await l2AutoScan(db, l.id); } catch (e) { }
  return { ok: true };
}
/* labStart (parts start, data.partsOld): merged into its definition (lab/027) */
/* orders list with Hani filters */
const L6_STAT = { wait: "l.st IN ('new','recv')", doing: "l.st='making' AND COALESCE(json_extract(l.data,'$.cur.all'),0)=0", staffdone: "l.st='making' AND json_extract(l.data,'$.cur.all')=1", done: "l.st='ready'", deliv: "l.st='done'", redo: "l.st='redo'",
  cancelInv: "l.st='cancel' AND EXISTS (SELECT 1 FROM lab_inv i WHERE i.lab=l.id AND i.st<>'void')", cancelNo: "l.st='cancel' AND NOT EXISTS (SELECT 1 FROM lab_inv i WHERE i.lab=l.id AND i.st<>'void')" };
/* layers: lab6 + pk3 + m23 */
async function l6List(db, req) {
  await l5Backfill(db);
  const v = String(req.view || 'all'), W = [], B = [];
  const V = { all: '', active: "l.st IN ('recv','making')", renewed: "(l.st='redo' OR COALESCE(json_extract(l.data,'$.redo'),0)>0 OR COALESCE(json_extract(l.data,'$.renew'),0)>0 OR EXISTS (SELECT 1 FROM lab_ret r WHERE r.lab=l.id))", done: "l.st IN ('ready','done')", edited: "COALESCE(json_extract(l.data,'$.edits'),0)>0", fresh: "l.st IN ('new','redo')", cancel: "l.st='cancel'" };
  if (v === 'del') W.push("json_extract(l.data,'$.del') IS NOT NULL"); else { W.push("json_extract(l.data,'$.del') IS NULL"); if (V[v]) W.push(V[v]); }
  const IN = (col, vals) => { W.push(`${col} IN (${vals.map(() => '?').join(',')})`); B.push(...vals); };
  const q = l6Q(req.q); if (q) { if (/^\d+$/.test(q)) { W.push('(l.no=? OR l.name LIKE ?)'); B.push(Number(q), '%' + q + '%'); } else { W.push("(l.name LIKE ? OR json_extract(l.data,'$.doc') LIKE ? OR json_extract(l.data,'$.clinic') LIKE ?)"); B.push('%' + q + '%', '%' + q + '%', '%' + q + '%'); } }
  const ac = l6Arr(req.accts).concat(l6Arr(req.acct)); if (ac.length) IN("json_extract(l.data,'$.acct')", ac);
  const docs = l6Arr(req.docs); if (docs.length) IN("json_extract(l.data,'$.doc')", docs);
  const wts = l6Arr(req.wts).concat(l6Arr(req.wt)).map(Number).filter(Boolean); if (wts.length) { const qm = wts.map(() => '?').join(','); W.push(`(CAST(json_extract(l.data,'$.wtid') AS INTEGER) IN (${qm}) OR EXISTS (SELECT 1 FROM json_each(l.data,'$.parts') pp WHERE CAST(json_extract(pp.value,'$.wtid') AS INTEGER) IN (${qm})))`); B.push(...wts, ...wts); }
  const cols = l6Arr(req.colors); if (cols.length) IN("json_extract(l.data,'$.shade')", cols);
  if (Number(req.dept)) { const dp = (await l2Defs(db)).depts.find(x => x.id === Number(req.dept)); W.push("l.st='making' AND (EXISTS (SELECT 1 FROM lab_step s WHERE s.lab=l.id AND s.dept=? AND s.st='acc') OR json_extract(l.data,'$.cur.d') LIKE ?)"); B.push(Number(req.dept), '%' + (dp ? dp.name : '#') + '%'); }
  const stf = l6Arr(req.staff); if (stf.length) { const qm = stf.map(() => '?').join(','); W.push(`EXISTS (SELECT 1 FROM lab_step s WHERE s.lab=l.id AND (s.acc_by IN (${qm}) OR s.done_by IN (${qm})))`); B.push(...stf, ...stf); }
  if (req.name) { W.push('l.name LIKE ?'); B.push('%' + tcut(req.name, 60) + '%'); }
  if (l6Q(req.no)) { W.push('l.no=?'); B.push(Number(l6Q(req.no)) || -1); }
  if (l6Q(req.box)) { W.push("CAST(json_extract(l.data,'$.box') AS TEXT)=?"); B.push(String(Number(l6Q(req.box)) || l6Q(req.box))); }
  if (l6Q(req.file)) { W.push("json_extract(l.data,'$.file') LIKE ?"); B.push('%' + l6Q(req.file) + '%'); }
  if (L6_STAT[req.stat]) W.push(L6_STAT[req.stat]); else if (req.st && LAB_ST.includes(req.st)) { W.push('l.st=?'); B.push(req.st); }
  const dcol = req.dm === 'end' ? "COALESCE(json_extract(l.data,'$.readyAt'), CASE WHEN l.st IN ('ready','done') THEN l.upd END)" : 'l.created';
  if (isDay(req.from)) { W.push(dcol + '>=?'); B.push(tehStart(req.from)); } if (isDay(req.to)) { W.push(dcol + '<?'); B.push(tehStart(addDaysTo(req.to, 1))); }
  const lcol = '(SELECT MAX(done_at) FROM lab_step s WHERE s.lab=l.id)';
  if (isDay(req.lfrom)) { W.push(lcol + '>=?'); B.push(tehStart(req.lfrom)); } if (isDay(req.lto)) { W.push(lcol + '<?'); B.push(tehStart(addDaysTo(req.lto, 1))); }
  const lim = Math.min(200, Number(req.limit) || 100), off = Math.max(0, Number(req.page || 0)) * lim;
  const base = `FROM labs l LEFT JOIN plans p ON p.id=l.plan LEFT JOIN lab_acct a ON a.id=json_extract(l.data,'$.acct') WHERE ${W.join(' AND ')}`;
  const rows = (await db.prepare(`SELECT l.*, p.data AS pdata, a.id AS acct_id, a.name AS acct_name, a.code AS acct_code, ${lcol} AS last_at,
    (SELECT id FROM lab_inv i WHERE i.lab=l.id AND i.st<>'void' ORDER BY no LIMIT 1) AS inv_id, (SELECT MIN(no) FROM lab_inv i WHERE i.lab=l.id AND i.st<>'void') AS inv_no, (SELECT SUM(total) FROM lab_inv i WHERE i.lab=l.id AND i.st<>'void') AS inv_total,
    (SELECT COUNT(*) FROM lab_inv i WHERE i.lab=l.id AND i.st<>'void' AND i.fac IS NOT NULL) AS inv_fac, (SELECT COUNT(*) FROM lab_file f WHERE f.lab=l.id AND f.del=0 AND f.done=1) AS nf ${base} ORDER BY l.created DESC LIMIT ? OFFSET ?`).bind(...B, lim, off).all()).results;
  const total = (await db.prepare(`SELECT COUNT(*) n ${base}`).bind(...B).first()).n;
  const ids = rows.map(r => r.id), st = {};
  if (ids.length) for (const s of (await db.prepare(`SELECT * FROM lab_step WHERE lab IN (${ids.map(() => '?').join(',')}) ORDER BY idx`).bind(...ids).all()).results) (st[s.lab] = st[s.lab] || []).push(s);
  const items = rows.map(r => { const x = l5Row(r, st[r.id]), S = st[r.id] || [], ld = S.filter(s => s.done_at).sort((a, b) => a.done_at < b.done_at ? 1 : -1)[0];
    x.acctCode = r.acct_code || ''; x.lastAt = r.last_at || ''; x.lastDept = ld ? ld.dname : ''; if (x.inv) { x.inv.fac = r.inv_fac || 0; }
    if (x.data.parts && r.st === 'making') x.cur = x.data.parts.map(p => { const ss = S.filter(s => s.part === p.p), c = ss.filter(s => s.st === 'acc')[0] || ss.filter(s => s.st === 'pend' && l2Avail(S, s, 'making'))[0]; return p.label + ': ' + (c ? c.dname : 'تمام'); }).join(' · ');
    return x; });
  const res = { ok: true, items, total, page: Number(req.page || 0), lim };
  /* pk3 (lab/117): the notes addressed to the lab ride on the cards */
  try { if (res && res.ok && Array.isArray(res.items) && res.items.length) await pk3Attach(db, res.items); } catch (e) { console.error('pk3 l6List', e && e.message); }
  /* m23 (lab/134): open orders of a patient whose prosthesis is paused carry data.pz (computed, never stored) */
  try { if (res && res.ok && Array.isArray(res.items) && res.items.length) { const S = await m23Paused(db); res.items.forEach(x => m23Mark(S, x)); } } catch (e) { console.error('m23 l6List', e && e.message); }
  return res;
}
/* moein / invoices */
const l6Bal = async (db, acct) => { const a = await db.prepare(`SELECT COALESCE(SUM(total),0) s FROM lab_inv WHERE acct=? AND st<>'void'`).bind(acct).first(), p = await db.prepare('SELECT COALESCE(SUM(amount),0) s FROM lab_pay WHERE acct=? AND del=0').bind(acct).first(); return { deb: a.s, cred: p.s, bal: a.s - p.s }; };
/* layers: lab7 M6 (the lab6 body was replaced at import, before any call): the invoice discount is taken before VAT */
async function l6FacSum(db, fid) {
  const f = await db.prepare('SELECT * FROM lab_fac WHERE id=?').bind(fid).first(); if (!f) return;
  const r = await db.prepare(`SELECT COALESCE(SUM(total),0) s FROM lab_inv WHERE fac=? AND st<>'void' AND COALESCE(kind,'')<>'fdisc'`).bind(fid).first(), S = await l5Set(db);
  const disc = Math.min(Number(f.disc) || 0, r.s), dv = Math.round(disc * (Number(S.vat) || 0) / 100), cut = Math.min(r.s, disc + dv);
  await db.batch([db.prepare('UPDATE lab_fac SET sum=?, disc=?, total=? WHERE id=?').bind(r.s, disc, r.s - cut, fid), db.prepare(`UPDATE lab_inv SET sum=?, vat=?, total=?, upd=? WHERE fac=? AND kind='fdisc'`).bind(-disc, -(cut - disc), -cut, nowIso(), fid)]);
}
const L6_MROW = `SELECT i.*, l.no AS lno, l.name AS lname, l.data AS ldata, l.created AS lcreated, l.due AS ldue, l.st AS lst, (SELECT MAX(done_at) FROM lab_step s WHERE s.lab=i.lab) AS last_at FROM lab_inv i LEFT JOIN labs l ON l.id=i.lab`;
const l6MRow = r => { const d = parse(r.ldata, {}) || {}, ln = parse(r.lines, []) || [], pt = (d.parts || []).find(p => p.p === r.part);
  return { id: r.id, no: r.no, day: r.day, lab: r.lab, lno: r.lno, lname: r.lname || '', doc: d.doc || '', file: d.file || '', box: d.box || '', shade: d.shade || '', wt: pt ? pt.wt + ' — ' + pt.label : (d.wt || ''), teeth: pt ? pt.teeth : (d.teeth || []), pon: d.pon || [], part: r.part || '', kind: r.kind || '',
    q: ln[0] ? ln[0].q : 0, p: ln[0] ? ln[0].p : 0, t: ln[0] ? ln[0].t : '', lines: ln, mat: r.mat || 0, matinfo: r.matinfo || '', sum: r.sum || 0, dpct: r.dpct || 0, disc: r.disc || 0, vat: r.vat || 0, total: r.total || 0, note: r.note || '', fac: r.fac || null, st: r.st,
    done: d.readyAt || r.last_at || '', created: r.lcreated || '', due: r.ldue || '' }; };
async function l6Moein(db, req) {
  const acct = String(req.acct || ''), a = await db.prepare('SELECT * FROM lab_acct WHERE id=?').bind(acct).first(); if (!a) return { ok: false, error: 'طرف حساب را انتخاب کنید.' };
  const W = ["i.acct=?", "i.st<>'void'", "i.fac IS NULL", "COALESCE(i.kind,'')<>'fdisc'"], B = [acct];
  if (isDay(req.from)) { W.push('i.day>=?'); B.push(req.from); } if (isDay(req.to)) { W.push('i.day<=?'); B.push(req.to); }
  const rows = (await db.prepare(`${L6_MROW} WHERE ${W.join(' AND ')} ORDER BY i.day, i.no`).bind(...B).all()).results.map(l6MRow);
  return { ok: true, acct: a, rows, b: await l6Bal(db, acct) };
}
async function l6Facs(db, acct) {
  const a = await db.prepare('SELECT * FROM lab_acct WHERE id=?').bind(acct).first(); if (!a) return { ok: false, error: 'طرف حساب پیدا نشد.' };
  const facs = (await db.prepare(`SELECT f.*, (SELECT COUNT(*) FROM lab_inv i WHERE i.fac=f.id AND COALESCE(i.kind,'')<>'fdisc') AS n FROM lab_fac f WHERE f.acct=? AND f.del=0 ORDER BY f.no DESC`).bind(acct).all()).results;
  const pays = (await db.prepare('SELECT * FROM lab_pay WHERE acct=? AND del=0 ORDER BY day DESC, created DESC').bind(acct).all()).results;
  const chq = pays.filter(p => p.type === 'cheque' || p.method === 'چک').reduce((s, p) => s + p.amount, 0), cash = pays.reduce((s, p) => s + p.amount, 0) - chq;
  const un = await db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(total),0) s FROM lab_inv WHERE acct=? AND st<>'void' AND fac IS NULL AND COALESCE(kind,'')<>'fdisc'`).bind(acct).first();
  const issued = facs.reduce((s, f) => s + (f.total || 0), 0);
  return { ok: true, acct: a, facs, pays, chq, cash, issued, rem: issued - chq - cash, un: un.n, unSum: un.s, b: await l6Bal(db, acct) };
}
async function l6FacGet(db, id) {
  const f = await db.prepare('SELECT * FROM lab_fac WHERE id=?').bind(String(id || '')).first(); if (!f) return { ok: false, error: 'فاکتور پیدا نشد.' };
  const a = await db.prepare('SELECT * FROM lab_acct WHERE id=?').bind(f.acct).first();
  const rows = (await db.prepare(`${L6_MROW} WHERE i.fac=? AND i.st<>'void' AND COALESCE(i.kind,'')<>'fdisc' ORDER BY i.day, i.no`).bind(f.id).all()).results.map(l6MRow);
  const upto = await db.prepare('SELECT COALESCE(SUM(total),0) s FROM lab_fac WHERE acct=? AND del=0 AND no<=?').bind(f.acct, f.no).first(), pay = await db.prepare('SELECT COALESCE(SUM(amount),0) s FROM lab_pay WHERE acct=? AND del=0').bind(f.acct).first();
  return { ok: true, fac: f, acct: a, rows, set: await l5Set(db), rem: upto.s - pay.s };
}
async function l6Accts(db, req) {
  const q = tcut(req.q, 60), W = ['1=1'], B = [];
  if (q) { W.push('(a.name LIKE ? OR a.clinic LIKE ? OR a.phone LIKE ?)'); B.push('%' + q + '%', '%' + q + '%', '%' + l6Q(q) + '%'); }
  if (l6Q(req.facNo)) { W.push('EXISTS (SELECT 1 FROM lab_fac f WHERE f.acct=a.id AND f.del=0 AND f.no=?)'); B.push(Number(l6Q(req.facNo)) || -1); }
  const r = (await db.prepare(`SELECT a.id, a.name, a.clinic, a.phone, a.kind, a.code, a.active,
    (SELECT COUNT(*) FROM lab_fac f WHERE f.acct=a.id AND f.del=0) AS nf, (SELECT COUNT(*) FROM lab_inv i WHERE i.acct=a.id AND i.st<>'void' AND i.fac IS NULL AND COALESCE(i.kind,'')<>'fdisc') AS un,
    (SELECT COUNT(*) FROM lab_inv i WHERE i.acct=a.id AND i.st<>'void' AND COALESCE(i.kind,'')<>'fdisc') AS n, (SELECT COALESCE(SUM(total),0) FROM lab_inv i WHERE i.acct=a.id AND i.st<>'void') AS deb,
    (SELECT COALESCE(SUM(amount),0) FROM lab_pay p WHERE p.acct=a.id AND p.del=0) AS cred FROM lab_acct a WHERE ${W.join(' AND ')} ORDER BY (n>0) DESC, a.name`).bind(...B).all()).results;
  return { ok: true, items: (req.has ? r.filter(x => x.n || x.nf) : r).map(x => Object.assign(x, { bal: x.deb - x.cred })) };
}
async function l6Agg(db, req) {
  const acct = String(req.acct || ''), rows = (await db.prepare(`${L6_MROW} WHERE i.acct=? AND i.st<>'void' AND COALESCE(i.kind,'')<>'fdisc' ORDER BY i.day`).bind(acct).all()).results.map(l6MRow), M = {};
  for (const r of rows) { const k = req.by === 'month' ? toEnD(pr2J(r.day || '')).slice(0, 7) /* the Jalali month, 1405/08 */ : (r.doc || '—'); M[k] = M[k] || { k, n: 0, teeth: 0, sum: 0 }; M[k].n++; M[k].teeth += (r.teeth || []).length; M[k].sum += r.total; }
  return { ok: true, items: Object.values(M).sort((a, b) => req.by === 'month' ? (a.k < b.k ? 1 : -1) : b.n - a.n) };
}
/* lab6 ops (inside lab5)
   layers: lab6 + lab7 (checks before anything else: test needs reception / supervisor; a moein row with material or discount is not edited from the
   invoice; a manual row needs a live order and a known account; after: VAT on a manual row and the new invoice re-summed, errors there swallowed).
   prosthesis/066 still wraps it. */
async function lab6__0(db, req, role, me, sup) {
  const op = String(req.op || '');
  /* lab7 */
  if (op === 'test' || op === 'testClear') { if (!sup && !me.recep) return { ok: false, error: 'ارسال جهت تست با حساب سرپرست یا پذیرش لابراتوار است.' }; }
  if (op === 'invSet') { const i = await db.prepare('SELECT fac, mat, dpct FROM lab_inv WHERE id=?').bind(String(req.id || '')).first(); if (i && !i.fac && ((Number(i.mat) || 0) || (Number(i.dpct) || 0))) return { ok: false, error: 'این ردیف هزینه‌ی متریال یا درصد تخفیف دارد؛ از «دفتر معین فاکتورها» ویرایش کنید.' }; }
  if (op === 'madd' && sup) { await l6Init(db); const l = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(req.lid || '')).first(); const d = l ? parse(l.data, {}) || {} : {};
    if (l && d.del) return { ok: false, error: 'این سفارش حذف شده است.' };
    const acct = String(req.acct || d.acct || ''); if (l && acct && !(await db.prepare('SELECT 1 x FROM lab_acct WHERE id=?').bind(acct).first())) return { ok: false, error: 'طرف حساب پیدا نشد.' }; }
  const L6 = { list: 1, opts: 1, del: 1, undel: 1, onote: 1, renew: 1, reproc: 1, acceptFor: 1, perf: 1, test: 1, testClear: 1, finishAll: 1, bstats: 1, macs: 1, moein: 1, mset: 1, madd: 1, mdel: 1, facMake: 1, facs: 1, facGet: 1, facDel: 1, facUnrow: 1, facSt: 1, pay6: 1, agg: 1, invSet: 1 };
  if (!L6[op]) return null;
  await l6Init(db);
  const need = () => sup ? null : { ok: false, error: 'این کار با حساب سرپرست لابراتوار است.' }, now = nowIso();
  const getL = async () => { const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); return l ? Object.assign(l, { d: parse(l.data, {}) || {} }) : null; };
  if (op === 'list') return l6List(db, req);
  if (op === 'opts') { const docs = (await db.prepare(`SELECT DISTINCT json_extract(data,'$.doc') v FROM labs WHERE COALESCE(json_extract(data,'$.doc'),'')<>'' ORDER BY v LIMIT 400`).all()).results.map(r => r.v);
    const shades = (await db.prepare(`SELECT DISTINCT json_extract(data,'$.shade') v FROM labs WHERE COALESCE(json_extract(data,'$.shade'),'')<>'' ORDER BY v LIMIT 200`).all()).results.map(r => r.v); return { ok: true, docs, shades }; }
  if (op === 'invSet') { const i = await db.prepare('SELECT fac FROM lab_inv WHERE id=?').bind(String(req.id || '')).first(); if (i && i.fac) return { ok: false, error: 'این ردیف در فاکتور صادرشده است؛ اول آن را از فاکتور برگردانید.' }; return null; }
  if (op === 'del') { const e = need(); if (e) return e; const l = await getL(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' }; if (l.d.del) return { ok: true, same: 1 };
    const reason = tcut(req.reason, 300); if (reason.length < 2) return { ok: false, error: 'دلیل حذف را بنویسید.' };
    if (await db.prepare(`SELECT 1 x FROM lab_inv WHERE lab=? AND st<>'void' AND fac IS NOT NULL LIMIT 1`).bind(l.id).first()) return { ok: false, error: 'این سفارش در فاکتور صادرشده است؛ اول ردیف آن را از فاکتور برگردانید.' };
    const inv = (await db.prepare(`SELECT id FROM lab_inv WHERE lab=? AND st<>'void'`).bind(l.id).all()).results.map(r => r.id);
    l.d.del = { at: now, by: tcut(me.name, 60), reason, prev: l.st, inv };
    await db.batch(inv.map(id => db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, id)).concat([db.prepare(`UPDATE labs SET st='cancel', data=?, log=?, upd=? WHERE id=?`).bind(JSON.stringify(l.d), l6Log(l, { by: me.name, note: 'حذف سفارش: ' + reason }), now, l.id), lbump(db), bump(db)]));
    return { ok: true }; }
  if (op === 'undel') { const e = need(); if (e) return e; const l = await getL(); if (!l || !l.d.del) return { ok: false, error: 'این سفارش در حذف‌شده‌ها نیست.' }; const x = l.d.del; delete l.d.del;
    await db.batch((x.inv || []).map(id => db.prepare(`UPDATE lab_inv SET st='open', upd=? WHERE id=? AND st='void'`).bind(now, id)).concat([db.prepare('UPDATE labs SET st=?, data=?, log=?, upd=? WHERE id=?').bind(LAB_ST.includes(x.prev) ? x.prev : 'new', JSON.stringify(l.d), l6Log(l, { by: me.name, note: 'برگرداندن سفارش حذف‌شده' }), now, l.id), lbump(db), bump(db)]));
    return { ok: true }; }
  if (op === 'onote') { const l = await getL(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' }; const t = tcut(req.text, 600); if (!t) return { ok: false, error: 'متن یادداشت را بنویسید.' };
    l.d.notes = (l.d.notes || []).concat([{ at: now, by: tcut(me.name, 60), t }]).slice(-40);
    await db.batch([db.prepare('UPDATE labs SET data=?, log=?, upd=? WHERE id=?').bind(JSON.stringify(l.d), l6Log(l, { by: me.name, note: 'یادداشت: ' + t }), now, l.id), lbump(db)]); return { ok: true }; }
  if (op === 'test' || op === 'testClear') { const l = await getL(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
    if (op === 'test') { const items = l6Arr(req.items, 12); if (!items.length) return { ok: false, error: 'دست‌کم یک مورد تست را انتخاب کنید.' }; l.d.test = { items, note: tcut(req.note, 500), at: now, by: tcut(me.name, 60) }; }
    else { if (!l.d.test) return { ok: true }; l.d.testLog = (l.d.testLog || []).concat([Object.assign({}, l.d.test, { end: now })]).slice(-20); delete l.d.test; }
    await db.batch([db.prepare('UPDATE labs SET data=?, log=?, upd=? WHERE id=?').bind(JSON.stringify(l.d), l6Log(l, { by: me.name, note: op === 'test' ? 'ارسال جهت تست: ' + l.d.test.items.join('، ') + (l.d.test.note ? ' — ' + l.d.test.note : '') : 'پایان تست' }), now, l.id), lbump(db), bump(db)]); return { ok: true }; }
  if (op === 'bstats') { const day = tehranDay(), mf = isDay(req.mfrom) ? req.mfrom : day.slice(0, 8) + '01';
    const c = async (w, b) => (await db.prepare(`SELECT COUNT(*) n FROM labs WHERE json_extract(data,'$.del') IS NULL AND ${w}`).bind(...b).first()).n;
    return { ok: true, today: await c('created>=?', [tehStart(day)]), month: await c('created>=?', [tehStart(mf)]), all: await c('1=1', []), docs: await c("COALESCE(plan,'')<>''", []), accts: (await db.prepare(`SELECT COUNT(DISTINCT json_extract(data,'$.acct')) n FROM labs WHERE COALESCE(json_extract(data,'$.acct'),'')<>''`).first()).n }; }
  if (['acceptFor', 'perf', 'finishAll', 'renew', 'reproc'].includes(op)) {
    const l = await getL(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' }; const steps = await l2Steps(db, l.id), defs = await l2Defs(db);
    if (op === 'acceptFor') { const e = need(); if (e) return e; const s = steps.find(x => x.id === String(req.sid || '')); if (!s) return { ok: false, error: 'این مرحله پیدا نشد.' };
      if (!l2Avail(steps, s, l.st)) return { ok: false, error: 'نوبت این مرحله نرسیده یا قبلاً پذیرش شده است.' };
      const u = req.uid ? defs.staff.find(x => x.id === String(req.uid)) : null; if (req.uid && !u) return { ok: false, error: 'کارمند پیدا نشد.' }; const id = u ? u.id : (me.id || 'shared'), name = u ? u.name : me.name;
      const ra = await db.prepare(`UPDATE lab_step SET st='acc', acc_by=?, acc_name=?, acc_at=?, asg=?, asg_name=? WHERE id=? AND st='pend'`).bind(id, name, now, u ? u.id : null, u ? u.name : null, s.id).run(); if (!ra.meta || !ra.meta.changes) return { ok: false, error: 'این مرحله را همین الان شخص دیگری پذیرش کرد.' };
      const o2 = []; await l2SaveCur(db, l, l.d, o2, { st: '', at: now, by: me.name, note: `پذیرش مرحله‌ی «${s.dname}» برای ${name}`, lab: 1 }); o2.push(bump(db)); await db.batch(o2); return { ok: true }; }
    if (op === 'perf') { const s = steps.find(x => x.id === String(req.sid || '')); if (!s) return { ok: false, error: 'این مرحله پیدا نشد.' };
      if (!l2CanWork(me, s)) return { ok: false, error: 'این مرحله در دپارتمان‌های شما نیست.' }; if (s.st !== 'acc') return { ok: false, error: 'اول مرحله را پذیرش کنید.' }; if (s.acc_by !== me.id && !me.sup) return { ok: false, error: 'این مرحله را شخص دیگری پذیرش کرده است.' };
      const pt = (l.d.parts || []).find(p => p.p === s.part), tot = Math.max(1, ((pt ? pt.teeth : l.d.teeth) || []).length), n = Math.max(0, Math.round(Number(l5Num(req.n)) || 0)), dc = Math.min(tot, (Number(s.dc) || 0) + n);
      if (!n) return { ok: false, error: 'تعداد کارشده را بنویسید.' };
      if (dc < tot) { await db.prepare('UPDATE lab_step SET dc=?, note=COALESCE(NULLIF(?,\'\'),note) WHERE id=?').bind(dc, tcut(req.note, 500), s.id).run(); const o2 = []; await l2SaveCur(db, l, l.d, o2, { st: '', at: now, by: me.name, note: `ثبت عملکرد «${s.dname}»: ${dc} از ${tot}`, lab: 1 }); await db.batch(o2); return { ok: true, dc, tot }; }
      await db.prepare('UPDATE lab_step SET dc=? WHERE id=?').bind(dc, s.id).run();
      const r = await labStep(db, Object.assign({}, req, { op: 'done', text: req.note || '' })); if (!r.ok) return r;
      if (isDay(req.day) && req.day < tehranDay() && req.day >= l5Day(s.acc_at || now)) await db.prepare('UPDATE lab_step SET done_at=? WHERE id=?').bind(new Date(Date.parse(tehStart(req.day)) + Date.parse(now) - Date.parse(tehStart(tehranDay()))).toISOString() /* the same Tehran hour on that day */, s.id).run();
      return Object.assign(r, { dc, tot }); }
    if (op === 'finishAll') { const e = need(); if (e) return e; if (l.st !== 'making') return { ok: false, error: 'فقط سفارش در حال ساخت.' };
      const open = steps.filter(s => !l2Done(s)); if (!open.length) return { ok: true, all: 1 };
      await db.batch(open.map(s => db.prepare(`UPDATE lab_step SET st='done', acc_by=COALESCE(acc_by,?), acc_name=COALESCE(acc_name,?), acc_at=COALESCE(acc_at,?), done_by=?, done_name=?, done_at=? WHERE id=?`).bind(me.id || 'shared', me.name, now, me.id || 'shared', me.name, now, s.id)));
      const o2 = []; await l2SaveCur(db, l, l.d, o2, { st: '', at: now, by: me.name, note: 'تکمیل همه‌ی مراحل (' + open.length + ' مرحله)؛ آماده‌ی ارسال' + m27Drop(l.d, open.map(s => s.id), me.name), lab: 1 }); o2.push(bump(db)); await db.batch(o2); return { ok: true, all: 1 }; }
    if (op === 'renew') { if (!sup && !me.recep) return { ok: false, error: 'تجدید کار با حساب سرپرست یا پذیرش لابراتوار است.' };
      if (!['making', 'ready', 'done'].includes(l.st) || !steps.length) return { ok: false, error: 'این سفارش هنوز شروع نشده؛ از «دریافت و شروع» استفاده کنید.' };
      const reason = tcut(req.reason, 500); if (reason.length < 2) return { ok: false, error: 'دلیل تجدید را بنویسید.' };
      const all = !(Number(req.from) >= 0 && req.from !== '' && req.from !== null && req.from !== undefined), s0 = all ? steps[0] : steps.find(s => s.idx === Number(req.from)); if (!s0) return { ok: false, error: 'مرحله پیدا نشد.' };
      const ops = [await l2Ret(db, l, 'refresh', steps, s0, reason, me.name)];
      steps.filter(s => all || (s.idx >= s0.idx && (s.part || '') === (s0.part || ''))).forEach(s => ops.push(db.prepare(`UPDATE lab_step SET st='pend', acc_by=NULL, acc_name=NULL, acc_at=NULL, done_by=NULL, done_name=NULL, done_at=NULL, dc=NULL WHERE id=?`).bind(s.id)));
      l.d.renew = (Number(l.d.renew) || 0) + 1; l.d.rets = (Number(l.d.rets) || 0) + 1;
      ops.push(db.prepare(`UPDATE labs SET st='making' WHERE id=?`).bind(l.id)); await db.batch(ops);
      const o2 = []; await l2SaveCur(db, Object.assign({}, l, { st: 'making' }), l.d, o2, { st: 'making', at: now, by: me.name, note: (all ? 'تجدید کار کلی' : `تجدید کار از مرحله‌ی «${s0.dname}»`) + ': ' + reason, lab: 1 }); o2.push(bump(db)); await db.batch(o2); return { ok: true }; }
    if (op === 'reproc') { if (!sup && !me.recep) return { ok: false, error: 'تغییر پروسه با حساب سرپرست یا پذیرش لابراتوار است.' }; if (l.st !== 'making' || !steps.length) return { ok: false, error: 'فقط برای سفارش در حال ساخت.' };
      const part = tcut(req.part, 8), proc = defs.procs.find(p => p.id === Number(req.proc)); if (!proc || !proc.steps.length) return { ok: false, error: 'پروسه‌ی تازه را انتخاب کنید.' };
      const mine = steps.filter(s => (s.part || '') === part); if (!mine.length) return { ok: false, error: 'این بخش پیدا نشد.' };
      const start = Math.max(0, Math.min(proc.steps.length - 1, Number(req.start) || 0)), drop = mine.filter(s => !l2Done(s));
      let idx = Math.max(...steps.map(s => s.idx)) + 1; const gb = (Math.max(0, ...steps.map(s => Number(s.grp) || 0)) + 100);
      const ops = drop.map(s => db.prepare('DELETE FROM lab_step WHERE id=?').bind(s.id));
      proc.steps.slice(start).forEach(s => { const dp = defs.depts.find(z => z.id === Number(s.d)); ops.push(db.prepare('INSERT INTO lab_step (id,lab,idx,dept,dname,grp,st,part) VALUES (?,?,?,?,?,?,?,?)').bind(uuid(), l.id, idx++, Number(s.d), dp ? dp.name : '؟', Number(s.g) ? gb + Number(s.g) : 0, 'pend', part || null)); });
      const pt = (l.d.parts || []).find(p => p.p === part); if (pt) { pt.proc = proc.id; pt.procName = proc.name; l.d.procName = l.d.parts.map(p => p.procName).join(' + '); } else { l.d.proc = proc.id; l.d.procName = proc.name; }
      await db.batch(ops); const o2 = []; await l2SaveCur(db, l, l.d, o2, { st: '', at: now, by: me.name, note: `تغییر پروسه${pt ? ' («' + pt.label + '»)' : ''} به «${proc.name}» از مرحله‌ی «${(defs.depts.find(z => z.id === Number(proc.steps[start].d)) || {}).name || ''}»؛ ${drop.length} مرحله‌ی انجام‌نشده برداشته شد` + m27Drop(l.d, drop.map(s => s.id), me.name) + (req.note ? ' — ' + tcut(req.note, 300) : ''), lab: 1 });
      o2.push(bump(db)); await db.batch(o2); return { ok: true }; }
  }
  /* دفتر معین */
  { const e = need(); if (e) return e; }
  if (op === 'macs') return l6Accts(db, req);
  if (op === 'moein') return l6Moein(db, req);
  if (op === 'agg') return l6Agg(db, req);
  if (op === 'facs') return l6Facs(db, String(req.acct || ''));
  if (op === 'facGet') return l6FacGet(db, req.id);
  if (op === 'mset') { const i = await db.prepare('SELECT * FROM lab_inv WHERE id=?').bind(String(req.id || '')).first(); if (!i || i.st === 'void') return { ok: false, error: 'ردیف پیدا نشد.' }; if (i.fac) return { ok: false, error: 'این ردیف در فاکتور صادرشده است.' };
    const ln = parse(i.lines, []) || [], l0 = Object.assign({ t: 'ردیف', u: 'item', b: 0 }, ln[0] || {}), p1 = req.p !== undefined ? l5Num(req.p) : Number(l0.p) || 0, q1 = req.q !== undefined ? l5Num(req.q) : Number(l0.q) || 0;
    if (p1 !== (Number(l0.p) || 0) || q1 !== (Number(l0.q) || 0)) { l0.p = p1; l0.q = q1; l0.amt = Math.round(p1 * q1); ln[0] = l0; }
    /* a save with no amount in it (note, material info) changes no money */
    const calc = ['p', 'q', 'mat'].some(k => req[k] !== undefined), typed = req.sum !== undefined && req.sum !== '' && req.sum !== null, money = calc || typed || req.dpct !== undefined;
    const mat = req.mat !== undefined ? l5Num(req.mat) : (Number(i.mat) || 0), sum = typed ? l5Num(req.sum) : calc ? ln.reduce((s, x) => s + (Number(x.amt) || 0), 0) + mat : Number(i.sum) || 0;
    const dpct = req.dpct !== undefined ? Math.min(100, Math.max(0, Number(String(req.dpct).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))) || 0)) : (Number(i.dpct) || 0), disc = !money ? Number(i.disc) || 0 : dpct ? Math.round(sum * dpct / 100) : Number(i.dpct) ? 0 : Math.min(sum, Number(i.disc) || 0) /* the discount typed in the invoice */, S = await l5Set(db), vat = money ? Math.round((sum - disc) * (Number(S.vat) || 0) / 100) : Number(i.vat) || 0;
    await db.prepare('UPDATE lab_inv SET lines=?, mat=?, matinfo=?, sum=?, dpct=?, disc=?, vat=?, total=?, note=?, upd=? WHERE id=?').bind(JSON.stringify(ln), mat, req.matinfo !== undefined ? tcut(req.matinfo, 200) : (i.matinfo || ''), sum, dpct, disc, vat, sum - disc + vat, req.note !== undefined ? tcut(req.note, 300) : (i.note || ''), now, i.id).run();
    return { ok: true, total: sum - disc + vat }; }
  if (op === 'madd') { const l = await getL(); if (!l) return { ok: false, error: 'سفارش را انتخاب کنید.' }; const acct = String(req.acct || l.d.acct || ''); if (!acct) return { ok: false, error: 'طرف حساب سفارش مشخص نیست.' };
    const p = l5Num(req.p), q = Math.max(1, Number(l5Num(req.q)) || 1), t = tcut(req.note, 120) || 'ردیف دستی'; if (!p) return { ok: false, error: 'قیمت را بنویسید.' };
    await db.prepare(`INSERT INTO lab_inv (id,no,lab,acct,at,day,lines,sum,disc,vat,total,st,note,by,upd,kind,mat,dpct) VALUES (?,${m33NoNext('lab_inv')},?,?,?,?,?,?,0,0,?,'open',?,?,?,'manual',0,0)`).bind(uuid(), l.id, acct, now, tehranDay(), JSON.stringify([{ t, q, u: 'item', p, b: 0, amt: p * q }]), p * q, p * q, t, tcut(me.name, 60), now).run();
    try { const S = await l5Set(db), v = Number(S.vat) || 0; if (v) await db.prepare(`UPDATE lab_inv SET vat=ROUND(sum*?/100.0), total=sum+ROUND(sum*?/100.0) WHERE id=(SELECT id FROM lab_inv WHERE lab=? AND kind='manual' ORDER BY no DESC LIMIT 1)`).bind(v, v, String(req.lid || '')).run(); } catch (e) { } /* lab7 */
    return { ok: true }; }
  if (op === 'mdel') { const i = await db.prepare('SELECT * FROM lab_inv WHERE id=?').bind(String(req.id || '')).first(); if (!i || i.kind !== 'manual' || i.fac) return { ok: false, error: 'فقط ردیف دستیِ صادرنشده حذف می‌شود.' }; await db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE id=?`).bind(now, i.id).run(); return { ok: true }; }
  if (op === 'facMake') { const acct = String(req.acct || ''), ids = l6Arr(req.ids, 300); if (!ids.length) return { ok: false, error: 'دست‌کم یک ردیف را تیک بزنید.' };
    const R = (await db.prepare(`SELECT id, total FROM lab_inv WHERE acct=? AND st<>'void' AND fac IS NULL AND COALESCE(kind,'')<>'fdisc' AND id IN (${ids.map(() => '?').join(',')})`).bind(acct, ...ids).all()).results; if (R.length !== ids.length) return { ok: false, error: 'برخی ردیف‌ها دیگر صادرنشده نیستند؛ صفحه را تازه کنید.' };
    const sum = R.reduce((s, r) => s + (r.total || 0), 0), disc = Math.min(sum, l5Num(req.disc)), id = uuid(), title = tcut(req.title, 120);
    const ops = [db.prepare(`INSERT INTO lab_fac (id,no,acct,title,day,at,sum,disc,total,st,note,by,del) VALUES (?,(SELECT COALESCE(MAX(no),0)+1 FROM lab_fac),?,?,?,?,?,?,?,'open',?,?,0)`).bind(id, acct, title, tehranDay(), now, sum, disc, sum - disc, tcut(req.note, 300), tcut(me.name, 60))].concat(R.map(r => db.prepare('UPDATE lab_inv SET fac=?, upd=? WHERE id=?').bind(id, now, r.id)));
    ops.push(db.prepare(`INSERT INTO lab_inv (id,no,lab,acct,at,day,lines,sum,disc,vat,total,st,note,by,upd,kind,fac) VALUES (?,${m33NoNext('lab_inv')},NULL,?,?,?,'[]',?,0,0,?,'open','تخفیف کلی فاکتور',?,?,'fdisc',?)`).bind(uuid(), acct, now, tehranDay(), -disc, -disc, tcut(me.name, 60), now, id));
    await db.batch(ops);
    try { await l6FacSum(db, id); } catch (e) { } /* lab7 */
    return { ok: true, id }; }
  if (op === 'facDel') { const f = await db.prepare('SELECT * FROM lab_fac WHERE id=? AND del=0').bind(String(req.id || '')).first(); if (!f) return { ok: false, error: 'فاکتور پیدا نشد.' };
    await db.batch([db.prepare(`UPDATE lab_inv SET fac=NULL, upd=? WHERE fac=? AND COALESCE(kind,'')<>'fdisc'`).bind(now, f.id), db.prepare(`UPDATE lab_inv SET st='void', upd=? WHERE fac=? AND kind='fdisc'`).bind(now, f.id), db.prepare('UPDATE lab_fac SET del=1 WHERE id=?').bind(f.id)]); return { ok: true }; }
  if (op === 'facUnrow') { const f = await db.prepare('SELECT * FROM lab_fac WHERE id=? AND del=0').bind(String(req.id || '')).first(); if (!f) return { ok: false, error: 'فاکتور پیدا نشد.' };
    await db.prepare(`UPDATE lab_inv SET fac=NULL, upd=? WHERE id=? AND fac=? AND COALESCE(kind,'')<>'fdisc'`).bind(now, String(req.row || ''), f.id).run(); await l6FacSum(db, f.id); return { ok: true }; }
  if (op === 'facSt') { await db.prepare('UPDATE lab_fac SET st=?, title=COALESCE(NULLIF(?,\'\'),title), disc=COALESCE(?,disc) WHERE id=?').bind(req.st === 'paid' ? 'paid' : 'open', tcut(req.title, 120), req.disc !== undefined ? l5Num(req.disc) : null, String(req.id || '')).run(); if (req.disc !== undefined) await l6FacSum(db, String(req.id || '')); return { ok: true }; }
  if (op === 'pay6') { const a = await db.prepare('SELECT id FROM lab_acct WHERE id=?').bind(String(req.acct || '')).first(); if (!a) return { ok: false, error: 'طرف حساب را انتخاب کنید.' };
    const amt = l5Num(req.amount); if (!amt) return { ok: false, error: 'مبلغ را بنویسید.' }; const T = { cash: 'نقد', card: 'کارت به کارت', pos: 'پوز', cheque: 'چک', other: 'سایر' }, type = T[req.type] ? req.type : 'cash';
    if (type === 'cheque' && !l6Q(req.chq)) return { ok: false, error: 'شماره‌ی چک را بنویسید.' };
    await db.prepare('INSERT INTO lab_pay (id,acct,day,amount,method,note,by,created,del,type,chq,chqday,fac) VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?)').bind(uuid(), a.id, isDay(req.day) ? req.day : tehranDay(), amt, T[type], tcut(req.note, 200), tcut(me.name, 60), now, type, l6Q(req.chq) || null, isDay(req.chqday) ? req.chqday : null, req.fac ? String(req.fac) : null).run(); return { ok: true }; }
  return { ok: false, error: 'درخواست نامعتبر' };
}
/* lab6 layer 1 (was prosthesis/prosthesis-lab-flow.js) */
/* A9: a deleted order is not restored over a newer order or a finished case */
async function lab6(db, req, role, me, sup) {
  if (String(req.op || '') === 'undel' && sup) {
    const l = await db.prepare('SELECT id, plan, created FROM labs WHERE id=?').bind(String(req.lid || '')).first();
    if (l && l.plan) {
      const nw = await db.prepare(`SELECT no FROM labs WHERE plan=? AND id<>? AND created>? AND ${F7C_OPEN} LIMIT 1`).bind(l.plan, l.id, l.created || '').first();
      if (nw) return { ok: false, error: 'برای این بیمار سفارش تازه‌تری' + (nw.no ? ' (#' + nw.no + ')' : '') + ' باز است؛ سفارش حذف‌شده برگردانده نمی‌شود.' };
      const o = await getRow(db, l.plan), pr = o ? parse(o.pros, null) : null;
      if (pr && ['done', 'fail'].includes(pr.stage)) return { ok: false, error: pr.stage === 'done' ? 'پروتز این بیمار تحویل شده است؛ سفارش حذف‌شده برگردانده نمی‌شود.' : 'برای این بیمار شکست ایمپلنت ثبت شده است؛ سفارش حذف‌شده برگردانده نمی‌شود.' };
    }
  }
  return lab6__0.apply(this, arguments);
}

