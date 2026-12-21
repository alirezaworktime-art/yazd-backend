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
   the fee table or of the mapping table does not move the past. A line without a record (not yet saved, or its doctor is still missing) is
   computed from today's tables as before; so is one service row of a recorded line whose fee is still missing (an «open» row, r = ''). ---- */
const M35_HEAL = 'بستن هیلینگ', M35_N_NONE = 'پزشک کلینیک (بدون سهم)', M35_N_NODOC = 'پزشک در جدول پزشکان پیدا نشد', M35_N_NOFEE = 'تعرفه‌ی سهم این پزشک ثبت نشده';
const M35_E_BF = 'سهم پزشک پرونده‌های کاغذی هنوز ثبت نشده است؛ چند لحظه بعد دوباره بزنید.';
/* the lines «گزارش پزشکان» lists: not «فیلد شدن ایمپلنت», and not All on X / اوردنچر of a «فقط ایمپلنت» file — only these get a record */
const m35Shown = (l, only) => !!l && l.k !== 'ifail' && !(M2_AX[l.k] && only === 'i');
async function m35Ctx(db) {
  await td1StarInit(db); /* td2: the paper file's «جراحی GBR*» is booked as «GBR ستاره‌دار» (finance/195) */
  const [sv, pe, fe] = await db.batch([db.prepare('SELECT id, name, rule, cat, price FROM fin_svc'), db.prepare('SELECT id, name, kind FROM fin_payee'), db.prepare('SELECT svc, payee, amount FROM fin_fee')]);
  const S = {}, SN = {}, P = {}, PN = {}, F = {}; sv.results.forEach(s => { S[s.id] = s; SN[normN(s.name)] = s; }); pe.results.forEach(p => { P[p.id] = p; if (p.kind !== 'clinic') PN[normN(p.name)] = p; }); fe.results.forEach(f => F[f.svc + '|' + f.payee] = Number(f.amount) || 0);
  const payeeLoose = n => { const k = normN(n); if (!k) return null; return PN[k] || Object.values(PN).find(p => k.length > 3 && (normN(p.name).includes(k) || k.includes(normN(p.name)))) || null; };
  return { sv, pe, S, SN, P, PN, F, payeeLoose, MAP: await m35Map(db) };
}
/* the line's own discounts. The owner's split: «کل» counts half for the doctor; when «کل» and «سهم پزشک» are both typed, «کل» already holds the doctor part */
function m35LineD(l) { const b = Math.max(0, Number(l.amt) || 0), ds = l.ds || {}; const D = Math.min(b, m35V(ds.d, b)); let T = m35V(ds.t, b), C; if (T) { T = Math.min(b, T); C = 0; } else { C = Math.min(b - D, m35V(ds.c, b)); }
  const tOnly = T ? Math.max(0, T - D) : 0; return { b, c: C, d: D, t: tOnly, net: b - (T ? T : C + D) }; }
/* the service rows of one line from today's tables; r = the rule used: clinic (clinic service), none (clinic doctor, no share), fix (fixed amount), fee (fee table); '' = doctor or fee still missing */
function m35RowSv(name, q, p, doc, X) { const svc = X.SN[normN(name)]; if (!svc) return { s: name, q, miss: 1 };
  const c = svc.rule === 'clinic' && name !== M35_HEAL; let f = 0, n = '', r = c ? 'clinic' : '', u = 0;
  if (!c) { if (!p) { if (/پزشک کلینیک/.test(doc)) { n = M35_N_NONE; r = 'none'; } else n = M35_N_NODOC; } else { u = name === M35_HEAL ? 160000 : (X.F[svc.id + '|' + p.id] || 0); if (u) { f = Math.round(u * q); r = name === M35_HEAL ? 'fix' : 'fee'; } else n = M35_N_NOFEE; } }
  return { s: svc.name, q, f, c: c ? 1 : 0, n, r, u }; }
function m35LineSv(l, X) { const p = X.payeeLoose(l.doc), doc = p ? p.name : (tcut(l.doc, 80) || '');
  return { doc, p, rows: m35Svcs(l, X.MAP).map(([name, q]) => m35RowSv(name, q, p, doc, X)) }; }
const m35ShOk = sh => !!(sh && sh.v === 1 && Array.isArray(sh.rows) && sh.rows.length);
/* what decides the share of a line: its service rows (kind of work and count — not the raw fields a save normalises, and not the mapping table) and
   its doctor (pon / unc: the save always writes «پزشک کلینیک», so the doctor is no part of it). While it is the same, a save keeps the recorded share */
function m35ShKey(l) { const mapped = M1_ARC[l.k] || M1_ARC_NM[l.k], n = Math.max(1, Number(l.n) || (Array.isArray(l.teeth) ? l.teeth.length : 0) || 1);
  return JSON.stringify([mapped ? [[l.k, n]] : m1ArcSvcs(l).slice().sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0), (l.k === 'pon' || l.k === 'unc') ? '' : normN(l.doc)]); }
/* the record of one line: kept from the earlier save while the line is the same (X may be null then), else made from today's tables; null = nothing to record yet */
function m35ShNew(l, X, old, now) {
  const key = m35ShKey(l); let rows, doc, at = now, bf = 0;
  if (old && m35ShOk(old.sh) && old.sh.key === key) { doc = old.sh.doc || ''; at = old.sh.at || now; bf = old.sh.bf ? 1 : 0; const p = X ? X.payeeLoose(l.doc) : null;
    rows = old.sh.rows.map(x => { if (!x.r && p) { const y = m35RowSv(x.s, x.q, p, doc, X); if (!y.miss && y.r) return y; } /* an open row is recorded as soon as its fee exists */
      return { s: x.s, q: x.q, f: Number(x.f) || 0, c: x.c ? 1 : 0, n: x.n || '', r: x.r || '', u: Number(x.u) || 0 }; }); }
  else { if (!X) return null; const L = m35LineSv(l, X); /* nothing known yet, or the doctor is not in the list: no record. One service without a fee stays an open row and does not hold the others back */
    if (!L.rows.some(x => x.r) || (!L.p && L.rows.some(x => !x.r))) return null; rows = L.rows.map(x => x.miss ? { s: x.s, q: x.q, f: 0, c: 0, n: '', r: '', u: 0 } : x); doc = L.doc; }
  const LD = m35LineD(l), ts = m35Split(LD.t, rows.map(x => Number(x.q) || 0));
  rows.forEach((x, j) => { x.d = Math.min(x.f, (j === 0 ? LD.d : 0) + Math.round(ts[j] / 2)); x.p = x.f - x.d; });
  return Object.assign({ v: 1, key, at, doc, rows }, bf ? { bf: 1 } : {});
}
/* a save that sends the lines of a paper file back (confirm of a plan): the record belongs to the server — kept by line id while the work is the same, never taken from the request */
function m35ShKeep(a0, a1) { if (!a1 || !Array.isArray(a1.lines)) return; const O = {}; (a0 && Array.isArray(a0.lines) ? a0.lines : []).forEach(l => { if (l && l.id) O[l.id] = l; });
  a1.lines.forEach(l => { if (!l || typeof l !== 'object') return; const o = O[l.id]; let keep = false; try { keep = !!(o && m35ShOk(o.sh) && o.sh.key === m35ShKey(l)); } catch (e) { } if (keep) l.sh = o.sh; else delete l.sh; }); }
/* (a) paper files: the rows of «گزارش پزشکان» — also the paper-file part of «مالی» (m1Rep0), so both pages give one number */
/* st (the one-time record only): collects the report rows of the lines recorded by m35Back */
async function m35Arc(db, from, to, X, st) {
  const rows = [], skip = {};
  const ar = await db.prepare(`SELECT id, name, data FROM plans WHERE id LIKE 'arc-%' AND data LIKE '%"v6":1%'`).all();
  for (const o of ar.results) { const d = parse(o.data, {}) || {}, a2 = d.arc || {}; if (!a2.v6 || !Array.isArray(a2.lines)) continue; const h = d.h || {};
    const all = a2.lines.filter(l => m35Shown(l, a2.only));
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
      const bf = !!(st && rec && l.sh.bf); if (bf) { st.f[o.id] = 1; st.lines++; }
      SH.rows.forEach((x0, j) => { const open = rec && !x0.r, x = open ? m35RowSv(x0.s, x0.q, X.payeeLoose(l.doc), SH.doc || '', X) : x0; /* an open row of a record: from today's table, as before */
        if (x.miss) { skip[x.s] = (skip[x.s] || 0) + 1; return; }
        const r = { src: 'arc', day: l.day, plan: o.id, pat: o.name || h.name || '', file: h.pfile || h.file || '', svc: x.s, qty: x.q, doc: SH.doc || '', clinic: x.c ? 1 : 0, amt: amts[j], dC: cs[j], dD: 0, dT: ts[j], net: ns[j], fee: Number(x.f) || 0, note: x.n || '', _dd: j === 0 ? LD.d : 0 };
        if (rec && !open) r._sd = Number(x.d) || 0; /* the recorded deduction of this row */
        rows.push(r); fileRows.push(r); if (bf) st.rows.push(r); }); });
    /* doctor-share discounts: the line's own goes to that line's doctor; an old file-wide one is spread by doctor share */
    fileRows.forEach(r => { if (r._dd) { r.dD = r._dd; } delete r._dd; });
    if (lineD.__dd) { const sp = m35Split(lineD.__dd, fileRows.map(r => r.fee)); fileRows.forEach((r, i) => { r.dD += sp[i]; r.net -= sp[i]; if (r._sd != null) r._sd += sp[i]; }); }
  }
  for (const r of rows) { r.ded = Math.min(r.fee, r._sd != null ? r._sd : r.dD + Math.round(r.dT / 2)); delete r._sd; r.pay = r.fee - r.ded; }
  return { rows, skip };
}
/* one time after the release: every paper-file line the report lists and that has no record yet gets the share «گزارش پزشکان» shows at that moment
   (same code as the report), so no reported number moves with the release. Safe to call on every request: kv «fa1e:back» marks it done.
   One row in the audit table: the count and the totals are what the report shows for the recorded lines, read back from what is stored.
   Returns true when the record is done. While it is not, nothing may change the tables the shares are read from (fees, services, doctors, mapping):
   the callers that change them pass force = 1 (try again now, not five minutes after an error) and refuse on false. */
const M35_BFK = 'fa1e:back'; let M35_BF = false, M35_BFP = null, M35_BFT = 0;
async function m35Back(db, force) {
  if (M35_BF) return true; if (M35_BFP) return M35_BFP; if (!force && Date.now() - M35_BFT < 300000) return false; /* after an error: not on every request */
  M35_BFP = (async () => { try {
    if (await kvGet(db, M35_BFK)) { M35_BF = true; return true; }
    await finInit(db); const X = await m35Ctx(db), now = nowIso(); let left = 1;
    /* a file saved by someone in the same moment is not overwritten (compare-and-swap); it is read again in the next pass, until nothing is left to write */
    for (let pass = 0; pass < 6 && left; pass++) { const ops = [];
      for (const o of (await db.prepare(`SELECT id, data FROM plans WHERE id LIKE 'arc-%' AND data LIKE '%"v6":1%'`).all()).results) { const d = parse(o.data, null), a2 = d && d.arc; if (!a2 || !a2.v6 || !Array.isArray(a2.lines)) continue; let ch = 0;
        for (const l of a2.lines) { if (!m35Shown(l, a2.only) || !isDay(l.day) || l.sh) continue; const sh = m35ShNew(l, X, null, now); if (!sh) continue; sh.bf = 1; l.sh = sh; ch++; }
        if (ch) ops.push(db.prepare('UPDATE plans SET data=? WHERE id=? AND data=?').bind(JSON.stringify(d), o.id, o.data)); }
      for (let i = 0; i < ops.length; i += 40) await db.batch(ops.slice(i, i + 40));
      left = ops.length; }
    if (left) throw new Error('files keep changing');
    const st = { f: {}, lines: 0, rows: [] }; await m35Arc(db, '0000-00-00', '9999-99-99', X, st);
    const c = { files: Object.keys(st.f).length, lines: st.lines, share: 0, deduction: 0, payable: 0 }; st.rows.forEach(r => { c.share += r.fee; c.deduction += r.ded; c.payable += r.pay; });
    const m = n => Math.round(n).toLocaleString('en-US'); /* the change log shows the note: the count and the totals are in it */
    const info = JSON.stringify(Object.assign({ note: 'سهم پزشک ' + c.lines + ' ردیف از ' + c.files + ' پرونده‌ی کاغذی، همان عدد گزارش پزشکان، ثبت شد: جمع سهم ' + m(c.share) + ' · قابل پرداخت ' + m(c.payable) }, c));
    await db.batch([db.prepare(`INSERT INTO audit (at,user,role,action,target,info,ip) SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM audit WHERE action='fa1eBack')`).bind(now, 'سیستم', 'system', 'fa1eBack', '', info, ''),
      db.prepare('INSERT INTO kv (k,v,t) VALUES (?,?,?) ON CONFLICT(k) DO NOTHING').bind(M35_BFK, JSON.stringify(Object.assign({ at: now }, c)), Date.now())]);
    M35_BF = true; return true;
  } catch (e) { M35_BFT = Date.now(); console.error('fa1e back', e && e.message); return false; } finally { M35_BFP = null; } })();
  return M35_BFP;
}
async function m35Rows(db, from, to) {
  const X = await m35Ctx(db), { sv, pe, S, P } = X; await m1Init(db);
  const iv = await db.prepare(`SELECT id, no, day, plan, pname, pfile, lines, total, discC, discD, note, by, gdT, cd FROM fin_inv WHERE st='ok' AND day>=? AND day<=? ORDER BY day, no`).bind(from, to).all();
  /* (a) paper files */
  const A = await m35Arc(db, from, to, X), rows = A.rows, skip = A.skip;
  /* (b) visit bills */
  const plans = {}; for (const v of iv.results) { if (v.plan && !plans[v.plan]) plans[v.plan] = 1; }
  const m1f = await m1From(db);
  const gdOf = {}; for (const id of Object.keys(plans)) { try { const o = await getRow(db, id); if (o) { const g = pk1Gd(parse(o.data, {}) || {}); if (g) gdOf[id] = g.w; } } catch (e) { } }
  for (const v of iv.results) { const L = (parse(v.lines, []) || []).filter(l => l && Number(l.qty) > 0); if (!L.length) continue;
    /* audit2 money R1 + R2 (#11): the consultant's global discount (w=t) is a total discount on the invoice that holds it, whoever saved it: the amount T
       is the recorded gdT (pk1T); an older invoice without it: «خودکار» = its whole discount, a person's (from m1from on) only a note in exactly pk1's
       format — otherwise the old rule. Only a discount above T is the person's own (clinic / doctor as recorded). Days before m1from keep the old rule. */
    const hasT = v.gdT !== null && v.gdT !== undefined && v.gdT !== '';
    const tag = typeof PK1_TAG !== 'undefined' && gdOf[v.plan] === 't' && (hasT ? Number(v.gdT) > 0 : String(v.note || '').includes(PK1_TAG));
    const T = tag && (v.by === 'خودکار' || v.day >= m1f) ? pk1T(v) : null, tot = T !== null;
    /* td2 #8: the cash discount (cd) inside the clinic discount is the clinic's own discount — never part of the consultant's global discount T */
    const cdA = Math.min(Number(v.discC) || 0, td2CdA(v)), discC = (Number(v.discC) || 0) - cdA, discD = Number(v.discD) || 0;
    const amts = L.map(l => Number(l.amt) || 0), fees = L.map(l => Number(l.fee) || 0);
    let pkT = discC + discD, xC = 0, xD = 0;
    if (tot && v.by !== 'خودکار') { pkT = Math.min(pkT, Math.max(0, T)); const R = discC + discD - pkT, aS = amts.reduce((a, x) => a + x, 0), fS = fees.reduce((a, x) => a + x, 0);
      const eD = aS > 0 ? Math.min(fS, Math.round(pkT * fS / aS)) : 0; xD = Math.min(R, Math.max(0, discD - eD)); xC = R - xD; }
    const tS = tot ? m35Split(pkT, amts) : amts.map(() => 0), cS0 = tot ? m35Split(xC, amts) : m35Split(discC, amts), dS = tot ? m35Split(xD, fees) : m35Split(discD, fees);
    const cS = cdA ? (z => cS0.map((x, i) => x + z[i]))(m35Split(cdA, amts)) : cS0;
    L.forEach((l, i) => { const s = S[l.svc] || {}, p = P[l.payee] || null, clinic = s.rule === 'clinic' || !p || p.kind === 'clinic';
      const dName = clinic ? (l.spn || l.initName || (p && p.kind !== 'clinic' ? p.name : '') || '') : p.name; /* td4 #8: a clinic-income line names the doctor who has its share */
      rows.push({ src: 'inv', day: v.day, plan: v.plan || '', no: v.no, pat: v.pname || '', file: v.pfile || '', svc: l.name || s.name || l.svc, qty: Number(l.qty) || 0, doc: dName, clinic: clinic ? 1 : 0,
        amt: amts[i], dC: cS[i], dD: dS[i], dT: tS[i], net: amts[i] - cS[i] - dS[i] - tS[i], fee: clinic && !l.sp ? 0 : fees[i], note: l.fee0 ? 'بدون سهم (کاشت مجدد / فیل اولیه)' : '' }); }); }
  for (const r of rows) { if (r.src !== 'inv') continue; r.ded = Math.min(r.fee, r.dD + Math.round(r.dT / 2)); r.pay = r.fee - r.ded; }
  rows.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : String(a.pat).localeCompare(String(b.pat), 'fa'));
  return { rows, skip: Object.entries(skip).map(([k, n]) => ({ k, n })), svcs: sv.results.map(s => ({ name: s.name, rule: s.rule || '' })), docs: pe.results.filter(p => p.kind !== 'clinic').map(p => p.name) };
}
async function m35Op(db, req, role) {
  if (role !== 'manager') return { ok: false, error: 'این گزارش برای مدیر است.' };
  await finInit(db);
  if (req.op === 'drMap') { const m = await m35Map(db); return { ok: true, map: m, keys: M35_KEYS, def: Object.assign({}, M1_ARC, M1_ARC_NM), svcs: (await db.prepare('SELECT name FROM fin_svc ORDER BY ord, name').all()).results.map(x => x.name) }; }
  if (req.op === 'drMapSave') { if (!(await m35Back(db, 1))) return { ok: false, error: M35_E_BF }; /* the mapping is one of the tables the shares are read from */
    const m = req.map && typeof req.map === 'object' ? req.map : {}, names = new Set((await db.prepare('SELECT name FROM fin_svc').all()).results.map(x => x.name)), out = {};
    for (const k of M35_KEYS) { const v = tcut(m[k], 120); if (v && !names.has(v)) return { ok: false, error: '«' + v + '» در فهرست خدمات حسابداری نیست.' }; if (v && v !== (M1_ARC[k] || M1_ARC_NM[k])) out[k] = v; }
    await db.batch([kvSet(db, M35_MAPK, JSON.stringify(out)), bump(db)]); return { ok: true, map: await m35Map(db) }; }
  const td = tehranDay(), to = isDay(req.to) ? req.to : td, from = isDay(req.from) ? req.from : to; if (from > to) return { ok: false, error: 'تاریخ «از» بعد از «تا» است.' };
  await m35Back(db); const r = await m35Rows(db, from, to); return Object.assign({ ok: true, from, to }, r, { rows: r.rows.slice(0, 30000), cut: r.rows.length > 30000 });
}
/* m1Rep: ops «drRxc» (m35RxcSet) and «drRep» / «drMap» / «drMapSave» (m35Op) — the m35 part of the single definition (surgery/125) */

