/* ---- invoices (visit bills) ---- */
async function finSuggest0(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const day = isDay(req.day) ? req.day : tehranDay(), s = await settings(db), d = parse(o.data, {}), h = d.h || {}, sg = parse(o.surg, {}) || {}, pr = parse(o.pros, null);
  const [sv, pe] = await db.batch([db.prepare('SELECT * FROM fin_svc WHERE active=1'), db.prepare('SELECT * FROM fin_payee WHERE active=1')]);
  const byName = n => sv.results.find(x => normN(x.name) === normN(n)), payee = n => { const k = normN(n); return k ? pe.results.find(p => normN(p.name) === k || (k.length > 3 && (normN(p.name).includes(k) || k.includes(normN(p.name))))) : null; };
  const out = [], add = (svc, qty, who, why) => { const x = byName(svc); if (!x || !qty) return; const e = out.find(l => l.svc === x.id && l.payee === (who ? who.id : '')); if (e) e.qty += qty; else out.push({ svc: x.id, name: x.name, qty, payee: who ? who.id : '', why }); };
  const surgeon0 = payee(s.surgeon) || payee(h.doc), doc = payee(h.doc) || surgeon0; let surgeon = surgeon0;
  for (const ses of (sg.sessions || [])) {
    if (tehranDay(ses.at) !== day) continue;
    surgeon = payee(ses.by) || surgeon0;
    const BR = { it: 'هزینه جراحی ایتالیایی', ko: 'هزینه جراحی کره ای', sw: 'هزینه جراحی سویسی', rt: 'هزینه جراحی رووت', ir: 'هزینه جراحی ایرانی' }; /* m43c: every brand group on its own row */
    Object.entries(ses.imp || {}).forEach(([k, m]) => { const x = byName(BR[(m && (m.g || m.br)) || ''] || BR[sg.brand || ''] || 'هزینه جراحی کره ای') || byName('هزینه جراحی کره ای'); if (!x) return; const rs = m && XL_RS[m.rs] ? m.rs : 'new';
      out.push({ svc: x.id, name: x.name, qty: 1, payee: surgeon ? surgeon.id : '', fee0: rs === 'new' ? 0 : 1, why: XL_RS[rs] + ' | ' + [m && m.b, m && m.sys].filter(Boolean).join(' ') + ' | ' + xlSize(m) + ' | دندان ' + k }); });
    const S = ses.s || {}, cnt = k => { /* ord1 */ const x = S[k]; if (!x) return 0; const n = Array.isArray(x.sel) ? x.sel.length : Object.values(x.sel || {}).filter(Boolean).length, jc = x.jc || {}; return n + (parseInt(toEnD(jc.U), 10) || 0) + (parseInt(toEnD(jc.L), 10) || 0) + (parseInt(toEnD(x.cnt), 10) || 0); };
    if (cnt('gbr')) add('GBR 1', cnt('gbr'), surgeon, 'GBR');
    const sin = S.sin && Array.isArray(S.sin.isel) ? S.sin.isel : []; if (sin.some(k => /^o/.test(k))) add('سینوس باز 1', 1, surgeon, 'سینوس'); if (sin.some(k => /^c/.test(k))) add('سینوس بسته', 1, surgeon, 'سینوس');
    if (cnt('alv')) add('آلوئولوپلاستی', 1, surgeon, 'آلوئولوپلاستی'); if (cnt('fgg')) add('FGG', 1, surgeon, 'FGG'); if (cnt('surg') || (S.surg && (S.surg.isel || []).length)) add('دندان نهفته', 1, surgeon, 'جراحی نهفته');
    if (ses.unc) add('آنکاوری', 1, surgeon, 'آنکاوری'); if (ses.sa) add('سدیشن 1', 1, payee(ses.sa), 'سدیشن'); if (ses.sa2) add('سدیشن 2', 1, payee(ses.sa2), 'سدیشن');
  }
  if (pr && Array.isArray(pr.log)) { const map = pr.map || {}, na = Object.values(map).filter(v => v === 'a').length || 1, np = Object.values(map).filter(v => v === 'p').length;
    pr.log.filter(l => tehranDay(l.at) === day).forEach(l => { const who = payee(l.by) || doc, re = l.rep ? 'مجدد ' : '';
      if (l.k === 'impr') { add('قالبگیری ' + re + 'پایه', na, who, 'قالب‌گیری'); if (np) add('قالبگیری ' + re + 'پوینتیک', np, who, 'قالب‌گیری'); }
      if (l.k === 'deliv') { add('تحویل ' + re + 'پایه', na, who, 'تحویل پروتز'); if (np) add('تحویل ' + re + 'پوینتیک', np, who, 'تحویل پروتز'); }
      if (l.k === 'tryin') add('امتحان رزین', 1, who, 'امتحان پروتز'); if (l.k === 'rabt') add('امتحان رزین اباتمنت', 1, who, 'امتحان پروتز'); });
    out.forEach(l => { if (!/مجدد/.test(l.name) || l.init) return; const f0 = pr.log.find(z => z.k === (/قالبگیری/.test(l.name) ? 'impr' : 'deliv') && !z.rep), w = (f0 && payee(f0.by)) || doc; if (w) l.init = w.id; }); }
  const bal = await db.prepare('SELECT COALESCE(SUM(dr-cr),0) b FROM fin_line WHERE live=1 AND acc=? AND party=?').bind('1106', partyOfPlan(o.id)).first();
  return { ok: true, lines: out, patient: { plan: o.id, name: o.name || '', nid: o.nid || h.nid || '', phone: h.phone || '', doc: h.doc || '' }, balance: bal.b };
}
async function finInvCalc(db, x) {
  const [sv, pe, fe] = await db.batch([db.prepare('SELECT * FROM fin_svc'), db.prepare('SELECT * FROM fin_payee'), db.prepare('SELECT * FROM fin_fee')]);
  const S = {}, P = {}, F = {}; sv.results.forEach(s => S[s.id] = s); pe.results.forEach(p => P[p.id] = p); fe.results.forEach(f => F[f.svc + '|' + f.payee] = f.amount);
  const lines = []; let err = '';
  for (const l of (Array.isArray(x.lines) ? x.lines : []).slice(0, 80)) {
    const s = S[l.svc], q = Math.max(0, Math.min(999, Number(String(l.qty).replace(/[^\d.]/g, '')) || 0)); if (!s || !q) continue;
    const p = P[l.payee] || null; if (s.rule !== 'clinic' && !p) { err = 'برای «' + s.name + '» پزشک یا همکار را انتخاب کنید.'; break; }
    if (s.rule === 'clinic' && !l.init) { err = 'برای «' + s.name + '» پزشک اولیه را انتخاب کنید.'; break; }
    const price = l.price !== undefined && l.price !== '' ? pAmt(l.price) : s.price, amt = l.amtFix !== undefined && l.amtFix !== '' && l.amtFix !== null ? pAmt(l.amtFix) : Math.round(price * q);
    const fee0 = l.fee0 ? 1 : 0, fx = l.feeFix !== undefined && l.feeFix !== '' && l.feeFix !== null ? pAmt(l.feeFix) : null, clin = !p || p.kind === 'clinic';
    const fee = fee0 || clin ? 0 : fx !== null ? fx : Math.round((F[s.id + '|' + p.id] || 0) * q);
    const ln = { svc: s.id, name: s.name, cat: s.cat, qty: q, price, amt, payee: p ? p.id : '', pname: p ? p.name : 'کلینیک', fee, fee0, why: tcut(l.why, 160), init: tcut(l.init, 40), initName: P[l.init] ? P[l.init].name : '' };
    if (fx !== null && clin) ln.xfee = fx; /* the Excel's «مبلغ کل» of a clinic row: report only, no journal */
    lines.push(ln);
  }
  if (err) return { err };
  const total = lines.reduce((a, l) => a + l.amt, 0), discC = pAmt(x.discC), parts = pAmt(x.parts), feeSum = lines.reduce((a, l) => a + l.fee, 0);
  let discD = pAmt(x.discD); if (discD > feeSum) return { err: 'تخفیف سهم پزشک بیشتر از جمع سهم پزشکان در این صورتحساب است.' };
  if (discC + discD > total) return { err: 'جمع تخفیف‌ها بیشتر از هزینه‌ی خدمات است.' };
  let left = discD; lines.forEach((l, i) => { const share = feeSum ? (i === lines.length - 1 ? left : Math.round(discD * l.fee / feeSum)) : 0; l.feeNet = l.fee - Math.min(share, l.fee); left -= Math.min(share, l.fee); });
  return { lines, total, discC, discD, parts, net: total - discC - discD + parts, fees: lines.reduce((a, l) => a + l.feeNet, 0) };
}
async function finInvSave(db, req, role) {
  const x = req.inv || {}, set = await finSet(db), day = isDay(x.day) ? x.day : '';
  if (!day) return { ok: false, error: 'تاریخ صورتحساب را درست بنویسید.' };
  let plan = tcut(x.plan, 60), pname = tcut(x.pname, 120);
  if (plan) { const o = await getRow(db, plan); if (!o) return { ok: false, error: 'بیمار پیدا نشد.' }; pname = o.name || pname; }
  else { if (!pname) return { ok: false, error: 'نام بیمار را بنویسید.' }; plan = 'x:' + normN(pname).slice(0, 40) + ':' + String(x.phone || x.nid || '').replace(/[^\d]/g, '').slice(-10); }
  if (role === 'staff' || role === 'consultant') { /* sec8 X1 */ let z = new Set(); try { const sg = plan.startsWith('x:') ? null : await finSuggest(db, { id: plan, day }); z = new Set(((sg && sg.lines) || []).filter(l => l && l.fee0).map(l => l.svc)); } catch (e) { }
    x.lines = (Array.isArray(x.lines) ? x.lines : []).map(l => Object.assign({}, l, { feeFix: undefined, fee0: l && z.has(l.svc) ? 1 : 0 })); }
  const c = await finInvCalc(db, x); if (c.err) return { ok: false, error: c.err };
  if (!c.lines.length && !c.parts) return { ok: false, error: 'دست‌کم یک خدمت یا فروش قطعه وارد کنید.' };
  const old = x.id ? await db.prepare('SELECT * FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null;
  if (x.id && !old) return { ok: false, error: 'صورتحساب پیدا نشد.' };
  if (old && old.st === 'void') return { ok: false, error: 'این صورتحساب باطل شده است.' };
  if (old && set.lockDay && old.day <= set.lockDay) return { ok: false, error: 'دوره‌ی این صورتحساب بسته شده است.' };
  if (old && (role === 'staff' || role === 'consultant') && old.by !== 'خودکار') return { ok: false, error: 'ویرایش صورتحساب ثبت‌شده فقط با حسابدار است.' };
  const party = partyOfPlan(plan), id = old ? old.id : (tcut(x.sendId, 60) || uuid());
  if (!old && x.sendId && await db.prepare('SELECT id FROM fin_inv WHERE id=?').bind(id).first()) return { ok: true, id, dup: true };
  const inc = {}; c.lines.forEach(l => { const a = l.cat === 's' ? '4101' : l.cat === 'p' ? '4102' : '4105'; inc[a] = (inc[a] || 0) + l.amt; });
  const L = [];
  if (c.net > 0) L.push({ acc: '1106', dr: c.net, party, pname }); else if (c.net < 0) L.push({ acc: '1106', cr: -c.net, party, pname });
  if (c.discC + c.discD) L.push({ acc: '4201', dr: c.discC + c.discD, note: 'تخفیف کلینیک ' + c.discC + ' / پزشک ' + c.discD });
  Object.keys(inc).forEach(a => L.push({ acc: a, cr: inc[a] }));
  if (c.parts) L.push({ acc: '4103', cr: c.parts, note: 'فروش قطعات' });
  const fee = {}; c.lines.forEach(l => { if (l.feeNet > 0) fee[l.payee] = (fee[l.payee] || 0) + l.feeNet; });
  Object.keys(fee).forEach(pid => { const nm = (c.lines.find(l => l.payee === pid) || {}).pname || ''; L.push({ acc: '5101', dr: fee[pid], party: 'd:' + pid, pname: nm }, { acc: '2103', cr: fee[pid], party: 'd:' + pid, pname: nm }); });
  /* xl2 */ const r = L.some(l => pAmt(l.dr) || pAmt(l.cr)) ? finPostOps(db, { day, desc: 'صورتحساب ' + pname + (x.note ? ' — ' + x.note : ''), src: 'inv', ref: id, by: req.by, lines: L }, set) : { ops: [], id: '' };
  if (r.error) return { ok: false, error: r.error };
  const ops = old && old.doc ? finVoidOps(db, old.doc, req.by, 'ویرایش صورتحساب') : [];
  ops.push(...r.ops);
  ops.push(db.prepare(`INSERT OR REPLACE INTO fin_inv (id,no,day,plan,party,pname,nid,phone,pfile,lines,total,discC,discD,parts,net,fees,note,by,at,st,doc) VALUES (?,${old ? '?' : '(SELECT COALESCE(MAX(no),0)+1 FROM fin_inv)'},?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'ok',?)`)
    .bind(...[id].concat(old ? [old.no] : []), day, plan, party, pname, tcut(x.nid, 20), tcut(x.phone, 30), tcut(x.pfile, 30), JSON.stringify(c.lines), c.total, c.discC, c.discD, c.parts, c.net, c.fees, tcut(x.note, 500), tcut(req.by, 60), nowIso(), r.id));
  // money taken at the counter goes through the normal payments (same as the consultant's), so cash/cheques are never counted twice
  { const ps = (Array.isArray(x.pays) ? x.pays : []).map(p => p && p.kind === 'card' && p.pos ? String(p.pos) : '').filter(Boolean); if (ps.length) { await posInit(db); for (const q0 of ps) if (!(await db.prepare("SELECT id FROM fin_bank WHERE id=? AND kind='pos'").bind(q0).first())) return { ok: false, error: 'کارتخوان انتخاب‌شده پیدا نشد.' }; } } /* fx4 */
  const pays = (Array.isArray(x.pays) ? x.pays : []).slice(0, 20);
  pays.forEach((p, i) => { const q = cleanPay(Object.assign({ part: 's' }, p, { by: req.by })); if (!q.part) q.part = 's'; /* fx3 */ if (!q.kind || !q.amount || (q.kind === 'chq' && !q.due)) return;
    ops.push(db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind('iv-' + id.slice(0, 36) + '-' + (old ? 'e' + Date.now().toString(36) + i : i), plan, pname, q.kind, q.part, q.amount, q.due, q.no, q.bank, q.kind === 'chq' ? 'wait' : 'ok', nowIso(), q.by, 'صورتحساب ' + day, nowIso(), q.pos || '')); });
  ops.push(bump(db));
  for (let i = 0; i < ops.length; i += 60) await db.batch(ops.slice(i, i + 60));
  FIN_SYNC_AT = 0; FIN_FP = '';
  return { ok: true, id };
}
async function finInvVoid(db, req) {
  const o = await db.prepare('SELECT * FROM fin_inv WHERE id=?').bind(String(req.iid || '')).first(); if (!o || o.st === 'void') return { ok: false, error: 'صورتحساب پیدا نشد.' };
  const set = await finSet(db); if (set.lockDay && o.day <= set.lockDay) return { ok: false, error: 'دوره‌ی این صورتحساب بسته شده است.' };
  if (!tcut(req.note, 200)) return { ok: false, error: 'علت ابطال را بنویسید.' };
  await db.batch([...(o.doc ? finVoidOps(db, o.doc, req.by, req.note) : []), db.prepare(`UPDATE fin_inv SET st='void', note=COALESCE(note,'')||' — باطل: '||? WHERE id=?`).bind(tcut(req.note, 200), o.id)]);
  return { ok: true };
}
async function finInvList(db, req, role) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay(), q = tcut(req.q, 60);
  let sql = 'SELECT * FROM fin_inv WHERE day>=? AND day<=?', a = [from, to];
  if (req.party) { sql = 'SELECT * FROM fin_inv WHERE party=?'; a = [String(req.party)]; }
  if (q && role === 'manager') { sql += ' AND (pname LIKE ? OR pfile LIKE ? OR CAST(no AS TEXT)=?)'; a.push('%' + q + '%', '%' + q + '%', q); }
  else if (q) { sql += ' AND (pname LIKE ? OR nid LIKE ? OR phone LIKE ? OR pfile LIKE ? OR CAST(no AS TEXT)=?)'; a.push('%' + q + '%', '%' + q + '%', '%' + q + '%', '%' + q + '%', q); }
  const { results } = await db.prepare(sql + ' ORDER BY day DESC, no DESC LIMIT 2000').bind(...a).all();
  return { ok: true, from, to, items: results.map(r => { const L = parse(r.lines, []); if (role !== 'accountant' && role !== 'manager') L.forEach(l => { delete l.fee; delete l.feeNet; }); if (role === 'manager') { r.phone = ''; r.nid = ''; } return Object.assign(r, { lines: L, fees: role === 'staff' ? undefined : r.fees }); }) };
}
