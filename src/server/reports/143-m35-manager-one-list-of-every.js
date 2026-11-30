/* ---- m35 (owner, 2026-11-16): manager «گزارش پزشکان» — one list of every service done in the period, from
   (a) paper files (arc v6 lines, the doctor of each line) and (b) the visit bills (fin_inv: surgery sheet, prosthesis stages and «کار امروز» go there
   automatically; the accountant's own bills too). Each row: amount, discounts, doctor share from «تعرفه‌ی پزشکان», deduction and payable.
   Owner's rules: total discount → doctor share −50% of it; clinic-share discount → no effect; doctor-share discount → −100%.
   File-wide discounts are spread over the lines by amount (doctor-share part by doctor share). Op «drRep» / «drMap» / «drMapSave» of m1Rep. ---- */
const M35_MAPK = 'm35:map';
const M35_KEYS = Object.keys(M1_ARC).concat(Object.keys(M1_ARC_NM));
async function m35Map(db) { const m = parse(await kvGet(db, M35_MAPK), {}) || {}; const out = {}; for (const k of M35_KEYS) out[k] = typeof m[k] === 'string' && m[k] ? m[k] : (M1_ARC[k] || M1_ARC_NM[k]); return out; }
function m35Svcs(l, MAP) { if (M1_ARC[l.k] || M1_ARC_NM[l.k]) { const n = Math.max(1, Number(l.n) || (Array.isArray(l.teeth) ? l.teeth.length : 0) || 1); return MAP[l.k] ? [[MAP[l.k], n]] : []; } return m1ArcSvcs(l); }
const m35N = v => { const n = Number(String(v == null ? '' : v).replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };
const m35V = (p, base) => { if (!p || p.v === '' || p.v == null) return 0; const v = m35N(fxNum(String(p.v))); return p.m === 'p' ? Math.round(base * Math.min(100, v) / 100) : Math.round(v); };
/* spread an amount over parts by weight, exact to the toman */
function m35Split(total, w) { const s = w.reduce((a, x) => a + x, 0); if (!total || !s) return w.map(() => 0); let left = total; return w.map((x, i) => { if (i === w.length - 1) return left; const v = Math.round(total * x / s); left -= v; return v; }); }
/* ---- fa1 E (owner, 2026-12-01; audit doctors/1 and doctors/3): the doctor share of a paper-file line is recorded on the line (l.sh) when the line is
   entered or edited — per service row: share, deduction, payable and the rule used — and «گزارش پزشکان» and «مالی» read that record, so a later change of
   the fee table or of the mapping table does not move the past. A line without a record (not yet saved, or its doctor / fee is still missing) is
   computed from today's tables as before. ---- */
const M35_HEAL = 'بستن هیلینگ', M35_N_NONE = 'پزشک کلینیک (بدون سهم)', M35_N_NODOC = 'پزشک در جدول پزشکان پیدا نشد', M35_N_NOFEE = 'تعرفه‌ی سهم این پزشک ثبت نشده';
async function m35Ctx(db) {
  const [sv, pe, fe] = await db.batch([db.prepare('SELECT id, name, rule, cat, price FROM fin_svc'), db.prepare('SELECT id, name, kind FROM fin_payee'), db.prepare('SELECT svc, payee, amount FROM fin_fee')]);
  const S = {}, SN = {}, P = {}, PN = {}, F = {}; sv.results.forEach(s => { S[s.id] = s; SN[normN(s.name)] = s; }); pe.results.forEach(p => { P[p.id] = p; if (p.kind !== 'clinic') PN[normN(p.name)] = p; }); fe.results.forEach(f => F[f.svc + '|' + f.payee] = Number(f.amount) || 0);
  const payeeLoose = n => { const k = normN(n); if (!k) return null; return PN[k] || Object.values(PN).find(p => k.length > 3 && (normN(p.name).includes(k) || k.includes(normN(p.name)))) || null; };
  return { sv, pe, S, SN, P, PN, F, payeeLoose, MAP: await m35Map(db) };
}
/* the line's own discounts. The owner's split: «کل» counts half for the doctor; when «کل» and «سهم پزشک» are both typed, «کل» already holds the doctor part */
function m35LineD(l) { const b = Math.max(0, Number(l.amt) || 0), ds = l.ds || {}; const D = Math.min(b, m35V(ds.d, b)); let T = m35V(ds.t, b), C; if (T) { T = Math.min(b, T); C = 0; } else { C = Math.min(b - D, m35V(ds.c, b)); }
  const tOnly = T ? Math.max(0, T - D) : 0; return { b, c: C, d: D, t: tOnly, net: b - (T ? T : C + D) }; }
/* the service rows of one line from today's tables; r = the rule used: clinic (clinic service), none (clinic doctor, no share), fix (fixed amount), fee (fee table); '' = doctor or fee still missing */
function m35LineSv(l, X) { const p = X.payeeLoose(l.doc), doc = p ? p.name : (tcut(l.doc, 80) || '');
  return { doc, rows: m35Svcs(l, X.MAP).map(([name, q]) => { const svc = X.SN[normN(name)]; if (!svc) return { s: name, q, miss: 1 };
    const c = svc.rule === 'clinic' && name !== M35_HEAL; let f = 0, n = '', r = c ? 'clinic' : '', u = 0;
    if (!c) { if (!p) { if (/پزشک کلینیک/.test(doc)) { n = M35_N_NONE; r = 'none'; } else n = M35_N_NODOC; } else { u = name === M35_HEAL ? 160000 : (X.F[svc.id + '|' + p.id] || 0); if (u) { f = Math.round(u * q); r = name === M35_HEAL ? 'fix' : 'fee'; } else n = M35_N_NOFEE; } }
    return { s: svc.name, q, f, c: c ? 1 : 0, n, r, u }; }) }; }
const m35ShOk = sh => !!(sh && sh.v === 1 && Array.isArray(sh.rows) && sh.rows.length);
/* what decides the services, the count and the doctor of a line: while it is the same, an edit of the file keeps the recorded share */
function m35ShKey(l) { const T = (Array.isArray(l.teeth) ? l.teeth : []).slice().sort(), pt = l.pt || {}, im = l.imp || {};
  return JSON.stringify([l.k, l.ty || '', l.redo ? 1 : 0, Number(l.ri) || 0, Number(l.n) || 0, T, T.map(t => pt[t] || ''), l.k === 'imp' ? T.map(t => a6G((im[t] || {}).b)) : [], l.k === 'oth' ? (l.txt || '') : '', l.doc || '']); }
/* the record of one line: kept from the earlier save while the line is the same (X may be null then), else made from today's tables; null = nothing to record yet */
function m35ShNew(l, X, old, now) {
  const key = m35ShKey(l); let rows, doc, at = now, bf = 0;
  if (old && m35ShOk(old.sh) && old.sh.key === key) { rows = old.sh.rows.map(x => ({ s: x.s, q: x.q, f: Number(x.f) || 0, c: x.c ? 1 : 0, n: x.n || '', r: x.r || '', u: Number(x.u) || 0 })); doc = old.sh.doc || ''; at = old.sh.at || now; bf = old.sh.bf ? 1 : 0; }
  else { if (!X) return null; const L = m35LineSv(l, X); if (!L.rows.length || L.rows.some(x => x.miss || !x.r)) return null; rows = L.rows; doc = L.doc; }
  const LD = m35LineD(l), ts = m35Split(LD.t, rows.map(x => Number(x.q) || 0));
  rows.forEach((x, j) => { x.d = Math.min(x.f, (j === 0 ? LD.d : 0) + Math.round(ts[j] / 2)); x.p = x.f - x.d; });
  return Object.assign({ v: 1, key, at, doc, rows }, bf ? { bf: 1 } : {});
}
/* (a) paper files: the rows of «گزارش پزشکان» — also the paper-file part of «مالی» (m1Rep0), so both pages give one number */
async function m35Arc(db, from, to, X) {
  const rows = [], skip = {};
  const ar = await db.prepare(`SELECT id, name, data FROM plans WHERE id LIKE 'arc-%' AND data LIKE '%"v6":1%'`).all();
  for (const o of ar.results) { const d = parse(o.data, {}) || {}, a2 = d.arc || {}; if (!a2.v6 || !Array.isArray(a2.lines)) continue; const h = d.h || {};
    const all = a2.lines.filter(l => l && l.k !== 'ifail' && !(M2_AX[l.k] && a2.only === 'i'));
    const amtOf = l => Math.max(0, Number(l.amt) || 0), cost = all.reduce((a, l) => a + amtOf(l), 0);
    const anyDs = all.some(l => l.ds && ['c', 'd', 't'].some(k => m35V(l.ds[k], amtOf(l))));
    /* file-wide: «تخفیف کلی سهم کلینیک» (gd) on what is left; old files: disc.c / disc.d of the whole file */
    const lineD = all.map(m35LineD);
    if (!anyDs && a2.disc) { const dc = m35V(a2.disc.c, cost), dd = m35V(a2.disc.d, cost); const sc = m35Split(Math.min(cost, dc), all.map(amtOf)); sc.forEach((v, i) => { lineD[i].c += v; lineD[i].net -= v; }); lineD.__dd = dd; }
    const gdAmt = a2.gd ? m35V(a2.gd, lineD.reduce((a, x) => a + x.net, 0)) : 0;
    if (gdAmt) { const sg = m35Split(Math.min(gdAmt, lineD.reduce((a, x) => a + x.net, 0)), lineD.map(x => x.net)); sg.forEach((v, i) => { lineD[i].c += v; lineD[i].net -= v; }); }
    const fileRows = [];
    all.forEach((l, li) => { if (!isDay(l.day) || l.day < from || l.day > to) return; const rec = m35ShOk(l.sh), SH = rec ? l.sh : m35LineSv(l, X); if (!SH.rows.length) { const kk = l.k + (l.ty ? ':' + l.ty : ''); skip[kk] = (skip[kk] || 0) + 1; return; }
      const qs = SH.rows.map(x => Number(x.q) || 0), LD = lineD[li], amts = m35Split(LD.b, qs), cs = m35Split(LD.c, qs), ts = m35Split(LD.t, qs), ns = m35Split(LD.net, qs);
      SH.rows.forEach((x, j) => { if (x.miss) { skip[x.s] = (skip[x.s] || 0) + 1; return; }
        const r = { src: 'arc', day: l.day, plan: o.id, pat: o.name || h.name || '', file: h.pfile || h.file || '', svc: x.s, qty: x.q, doc: SH.doc || '', clinic: x.c ? 1 : 0, amt: amts[j], dC: cs[j], dD: 0, dT: ts[j], net: ns[j], fee: Number(x.f) || 0, note: x.n || '', _dd: j === 0 ? LD.d : 0 };
        if (rec) r._sd = Number(x.d) || 0; /* the recorded deduction of this row */
        rows.push(r); fileRows.push(r); }); });
    /* doctor-share discounts: the line's own goes to that line's doctor; an old file-wide one is spread by doctor share */
    fileRows.forEach(r => { if (r._dd) { r.dD = r._dd; } delete r._dd; });
    if (lineD.__dd) { const sp = m35Split(lineD.__dd, fileRows.map(r => r.fee)); fileRows.forEach((r, i) => { r.dD += sp[i]; r.net -= sp[i]; if (r._sd != null) r._sd += sp[i]; }); }
  }
  for (const r of rows) { r.ded = Math.min(r.fee, r._sd != null ? r._sd : r.dD + Math.round(r.dT / 2)); delete r._sd; r.pay = r.fee - r.ded; }
  return { rows, skip };
}
/* one time after the release: every paper-file line that has no record yet gets the share «گزارش پزشکان» shows at that moment (same code as the report),
   so no reported number moves with the release. Safe to call on every request: kv «fa1e:back» marks it done; a second run finds nothing left to write.
   One row in the audit table with the count and the totals. A file saved by someone in the same moment is left alone (it got its record from that save). */
const M35_BFK = 'fa1e:back'; let M35_BF = false, M35_BFP = null, M35_BFT = 0;
async function m35Back(db) {
  if (M35_BF) return; if (M35_BFP) return M35_BFP; if (Date.now() - M35_BFT < 300000) return; /* after an error: not again for five minutes */
  M35_BFP = (async () => { try {
    if (await kvGet(db, M35_BFK)) { M35_BF = true; return; }
    await finInit(db); const X = await m35Ctx(db), now = nowIso(), ops = [];
    const sel = () => db.prepare(`SELECT id, data FROM plans WHERE id LIKE 'arc-%' AND data LIKE '%"v6":1%'`).all();
    for (const o of (await sel()).results) { const d = parse(o.data, null), a2 = d && d.arc; if (!a2 || !a2.v6 || !Array.isArray(a2.lines)) continue; let ch = 0;
      for (const l of a2.lines) { if (!l || l.k === 'ifail' || l.sh) continue; const sh = m35ShNew(l, X, null, now); if (!sh) continue; sh.bf = 1; l.sh = sh; ch++; }
      if (ch) ops.push(db.prepare('UPDATE plans SET data=? WHERE id=? AND data=?').bind(JSON.stringify(d), o.id, o.data)); }
    for (let i = 0; i < ops.length; i += 40) await db.batch(ops.slice(i, i + 40));
    /* the count and the totals are read back from what is really stored */
    const c = { files: 0, lines: 0, share: 0, deduction: 0, payable: 0 };
    if (ops.length) for (const o of (await sel()).results) { const d = parse(o.data, null), L = d && d.arc && Array.isArray(d.arc.lines) ? d.arc.lines : []; let n = 0;
      for (const l of L) { if (!l || !m35ShOk(l.sh) || !l.sh.bf) continue; n++; l.sh.rows.forEach(x => { c.share += Number(x.f) || 0; c.deduction += Number(x.d) || 0; c.payable += Number(x.p) || 0; }); }
      if (n) { c.files++; c.lines += n; } }
    const m = n => Math.round(n).toLocaleString('en-US'); /* the change log shows the note: the count and the totals are in it */
    const info = JSON.stringify(Object.assign({ note: 'سهم پزشک ' + c.lines + ' ردیف از ' + c.files + ' پرونده‌ی کاغذی، همان عدد گزارش پزشکان، ثبت شد: جمع سهم ' + m(c.share) + ' · قابل پرداخت ' + m(c.payable) }, c));
    await db.batch([db.prepare(`INSERT INTO audit (at,user,role,action,target,info,ip) SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM audit WHERE action='fa1eBack')`).bind(now, 'سیستم', 'system', 'fa1eBack', '', info, ''),
      db.prepare('INSERT INTO kv (k,v,t) VALUES (?,?,?) ON CONFLICT(k) DO NOTHING').bind(M35_BFK, JSON.stringify(Object.assign({ at: now }, c)), Date.now())]);
    M35_BF = true;
  } catch (e) { M35_BFT = Date.now(); console.error('fa1e back', e && e.message); } finally { M35_BFP = null; } })();
  return M35_BFP;
}
async function m35Rows(db, from, to) {
  const X = await m35Ctx(db), { sv, pe, S, P } = X;
  const iv = await db.prepare(`SELECT id, no, day, plan, pname, pfile, lines, total, discC, discD, note, by FROM fin_inv WHERE st='ok' AND day>=? AND day<=? ORDER BY day, no`).bind(from, to).all();
  /* (a) paper files */
  const A = await m35Arc(db, from, to, X), rows = A.rows, skip = A.skip;
  /* (b) visit bills */
  const plans = {}; for (const v of iv.results) { if (v.plan && !plans[v.plan]) plans[v.plan] = 1; }
  const gdOf = {}; for (const id of Object.keys(plans)) { try { const o = await getRow(db, id); if (o) { const g = pk1Gd(parse(o.data, {}) || {}); if (g) gdOf[id] = g.w; } } catch (e) { } }
  for (const v of iv.results) { const L = (parse(v.lines, []) || []).filter(l => l && Number(l.qty) > 0); if (!L.length) continue;
    const tot = (typeof PK1_TAG !== 'undefined' && v.by === 'خودکار' && String(v.note || '').includes(PK1_TAG) && gdOf[v.plan] === 't');
    const discC = Number(v.discC) || 0, discD = Number(v.discD) || 0;
    const amts = L.map(l => Number(l.amt) || 0), fees = L.map(l => Number(l.fee) || 0);
    const tS = tot ? m35Split(discC + discD, amts) : amts.map(() => 0), cS = tot ? amts.map(() => 0) : m35Split(discC, amts), dS = tot ? amts.map(() => 0) : m35Split(discD, fees);
    L.forEach((l, i) => { const s = S[l.svc] || {}, p = P[l.payee] || null, clinic = s.rule === 'clinic' || !p || p.kind === 'clinic';
      const dName = clinic ? (l.initName || (p && p.kind !== 'clinic' ? p.name : '') || '') : p.name;
      rows.push({ src: 'inv', day: v.day, plan: v.plan || '', no: v.no, pat: v.pname || '', file: v.pfile || '', svc: l.name || s.name || l.svc, qty: Number(l.qty) || 0, doc: dName, clinic: clinic ? 1 : 0,
        amt: amts[i], dC: cS[i], dD: dS[i], dT: tS[i], net: amts[i] - cS[i] - dS[i] - tS[i], fee: clinic ? 0 : fees[i], note: l.fee0 ? 'بدون سهم (کاشت مجدد / فیل اولیه)' : '' }); }); }
  for (const r of rows) { if (r.src !== 'inv') continue; r.ded = Math.min(r.fee, r.dD + Math.round(r.dT / 2)); r.pay = r.fee - r.ded; }
  rows.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : String(a.pat).localeCompare(String(b.pat), 'fa'));
  return { rows, skip: Object.entries(skip).map(([k, n]) => ({ k, n })), svcs: sv.results.map(s => ({ name: s.name, rule: s.rule || '' })), docs: pe.results.filter(p => p.kind !== 'clinic').map(p => p.name) };
}
async function m35Op(db, req, role) {
  if (role !== 'manager') return { ok: false, error: 'این گزارش برای مدیر است.' };
  await finInit(db);
  if (req.op === 'drMap') { const m = await m35Map(db); return { ok: true, map: m, keys: M35_KEYS, def: Object.assign({}, M1_ARC, M1_ARC_NM), svcs: (await db.prepare('SELECT name FROM fin_svc ORDER BY ord, name').all()).results.map(x => x.name) }; }
  if (req.op === 'drMapSave') { const m = req.map && typeof req.map === 'object' ? req.map : {}, names = new Set((await db.prepare('SELECT name FROM fin_svc').all()).results.map(x => x.name)), out = {};
    for (const k of M35_KEYS) { const v = tcut(m[k], 120); if (v && !names.has(v)) return { ok: false, error: '«' + v + '» در فهرست خدمات حسابداری نیست.' }; if (v && v !== (M1_ARC[k] || M1_ARC_NM[k])) out[k] = v; }
    await db.batch([kvSet(db, M35_MAPK, JSON.stringify(out)), bump(db)]); return { ok: true, map: await m35Map(db) }; }
  const td = tehranDay(), to = isDay(req.to) ? req.to : td, from = isDay(req.from) ? req.from : to; if (from > to) return { ok: false, error: 'تاریخ «از» بعد از «تا» است.' };
  await m35Back(db); const r = await m35Rows(db, from, to); return Object.assign({ ok: true, from, to }, r, { rows: r.rows.slice(0, 30000), cut: r.rows.length > 30000 });
}
/* m1Rep: ops «drRxc» (m35RxcSet) and «drRep» / «drMap» / «drMapSave» (m35Op) — the m35 part of the single definition (surgery/125) */

