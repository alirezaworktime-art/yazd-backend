const l5Units = (d, u) => { const t = Array.isArray(d.teeth) ? d.teeth : []; if (u === 'item') return 1; if (u === 'jaw') return Math.max(1, new Set(t.map(k => /^[UL]/.test(k) ? k[0] : (Number(String(k)[0]) <= 2 ? 'U' : 'L'))).size); return Math.max(1, t.length); };
/* billing goes to the center (a found account that is a doctor under a center bills the center; an order's own acct stays) */
async function l5AcctOf(db, l, d, S, A) {
  if (d.acct && A.some(a => a.id === d.acct)) return d.acct;
  const center = id => { const a = (A || []).find(x => x.id === id); if (a && a.parent) { const p = A.find(x => x.id === a.parent && x.active); if (p) return p.id; } return id; };
  const doc = String(d.doc || '').replace(/^(دکتر|د\.)\s*/, '').trim();
  if (doc) { const m = A.find(a => a.active && a.name.replace(/^(دکتر|د\.)\s*/, '').trim() === doc); if (m) return center(m.id); }
  if (d.clinic) { const m = A.find(a => a.active && (a.name === d.clinic || a.name === 'کلینیک ' + d.clinic)); if (m) return center(m.id); }
  return center(l.plan ? (S.def_acct || '') : '');
}
async function l5Accts(db) { return (await db.prepare('SELECT * FROM lab_acct ORDER BY active DESC, name').all()).results; }
async function l5Price(db, l, d, acct, A) {
  const a = A.find(x => x.id === acct); if (!a || !a.plist) return { lines: [], note: a ? 'لیست قیمت ندارد' : 'طرف حساب ندارد' };
  const pl = await db.prepare('SELECT * FROM lab_plist WHERE id=?').bind(a.plist).first(); if (!pl) return { lines: [], note: 'لیست قیمت پیدا نشد' };
  const items = parse(pl.items, []) || [], wt = Number(d.wtid) || 0;
  const it = items.find(i => wt && (i.w || []).includes(wt));
  if (!it) return { lines: [], note: 'در لیست «' + pl.name + '» قیمتی برای این نوع کار نیست', plist: pl.name };
  const q = l5Units(d, it.u), amt = Math.round(Number(it.p) * q + Number(it.b || 0));
  return { lines: [{ t: it.n + (it.v ? ' (' + it.v + ')' : ''), q, u: it.u, p: Number(it.p), b: Number(it.b || 0), amt }], plist: pl.name };
}
/* acctSave with the extra contact fields of the account (e_*) */
async function saveLabAccount(db, req, role) {
  const x = (req && req.x) || {}, has = M26_EXT.some(([k]) => x['e_' + k] !== undefined); let ext = null;
  if (has) { ext = {}; for (const [k, n, num] of M26_EXT) { let v = tcut(String(x['e_' + k] ?? '').trim(), n); if (num) { v = m26En(v).replace(/[^\d+\-\s]/g, '').trim(); } if (v) ext[k] = v; }
    if (ext.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ext.email)) return { ok: false, error: 'نشانی ایمیل درست نیست.' }; }
  const r = await runLabOpWithEvents(db, req, role);
  if (r && r.ok && r.id && ext) { try { await db.prepare('ALTER TABLE lab_acct ADD COLUMN ext TEXT').run(); } catch (e) { } await db.prepare('UPDATE lab_acct SET ext=? WHERE id=?').bind(Object.keys(ext).length ? JSON.stringify(ext) : null, String(r.id)).run(); }
  return r;
}

/* moein / invoices */
const l6Bal = async (db, acct) => { const a = await db.prepare(`SELECT COALESCE(SUM(total),0) s FROM lab_inv WHERE acct=? AND st<>'void'`).bind(acct).first(), p = await db.prepare('SELECT COALESCE(SUM(amount),0) s FROM lab_pay WHERE acct=? AND del=0').bind(acct).first(); return { deb: a.s, cred: p.s, bal: a.s - p.s }; };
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
