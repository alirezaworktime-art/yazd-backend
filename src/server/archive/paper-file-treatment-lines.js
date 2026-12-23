/* ---- arc6: paper (archive) files v6 — treatment lines (own date, doctor, count/teeth, tariff, suture), levels 1/2/3, discount
   (clinic + doctor share), past payments with ids kept, «حساب تسویه است» / «مانده‌ی بدهی طبق پرونده», paper file number apart from the
   shared counter, duplicate warnings, payment method (cash / card-to-card / POS / cheque) in pays.meth ---- */
const ARC6_K = { ext: 1, imp: 1, gbr1: 1, gbr2: 1, gbr3: 1, sino1: 1, sino2: 1, sinc1: 1, sinc2: 1, alv1: 1, alv2: 1, alv3: 1, pon: 1, hard1: 1, hard2: 1, hard3: 1,
  tn1: 1, tn2: 1, tn3: 1, sub: 1, aox: 1, vip: 1, ram: 1, ovd: 1, unc: 1, crw: 1, fgg: 1, tmp: 1, cbct: 1, anes: 1, heal: 1, oth: 1, sgd: 1 };
const ARC6_SOLO = { imp: 1, aox: 1, ovd: 1, sub: 1 };
const ARC6_M = { cash: 'نقد', xfer: 'کارت به کارت', pos: 'کارتخوان', chq: 'چک' };
const ARC6_ST = { unc: ['uncover', 3], imprw: ['impr', 3], sut: ['suture', 0], impw: ['book', 0] }; /* arc9 */ /* waiting stage → task kind, default months after the last treatment (suture: 14 days) */
let A6_READY = false;
async function arc6Init(db) { if (A6_READY) return; try { await db.prepare('ALTER TABLE pays ADD COLUMN meth TEXT').run(); } catch (e) { } A6_READY = true; }
const a6Amt = v => Math.max(0, Math.min(1e12, parseInt(fxNum(v == null ? '' : v).replace(/[^\d]/g, ''), 10) || 0));
const a6G = b => { b = String(b || ''); return /root|روت/i.test(b) ? 'rt' : /jd/i.test(b) ? 'it' : /avita|اویتا|آویتا/i.test(b) ? 'ir' : /stra?uman|اشترومن|استرومن/i.test(b) ? 'sw' : b ? 'ko' : ''; };
const a6Ph = v => String(v || '').replace(/[^\d]/g, '').slice(-10);
/* a6Lines0 = layers arc6 (base) + m43d (esx / dnt: jaws U / L / B decide the count; essix step keeps its jaw; M43D_J in prosthesis/155) */
function a6Lines0(L, td) {
  if (!Array.isArray(L)) return { err: 'فهرست درمان‌ها نامعتبر است.' };
  if (L.length > 300) return { err: 'تعداد درمان‌ها بیش از حد است (حداکثر ۳۰۰).' };
  const out = [], seen = {};
  for (const x of L) {
    if (!x || typeof x !== 'object' || !ARC6_K[x.k]) return { err: 'نوع درمان نامعتبر است.' };
    const nm = x.k === 'oth' ? tcut(x.txt, 120) : '';
    const lab = (x.k === 'oth' ? (nm || 'سایر') : x.k) + ': ';
    const day = isDay(x.day) ? x.day : ''; if (!day) return { err: lab + 'تاریخ را درست وارد کنید.', line: x.id };
    if (day > td) return { err: lab + 'تاریخ نمی‌تواند بعد از امروز باشد.', line: x.id };
    const doc = (x.k === 'pon' || x.k === 'unc') ? 'پزشک کلینیک' : tcut(x.doc, 80); /* arc10 */ if (!doc) return { err: lab + 'پزشک را انتخاب کنید (اگر معلوم نیست «پزشک کلینیک»).', line: x.id };
    if (x.k === 'oth' && !nm) return { err: 'نام درمان «سایر» را بنویسید.', line: x.id };
    { const e13 = a13Chk(x); if (e13) return { err: e13, line: x.id }; } /* arc13 */
    const teeth = [...new Set((Array.isArray(x.teeth) ? x.teeth : []).map(String).filter(k => /^(UR|UL|LL|LR)[1-8]$/.test(k)))].slice(0, 32);
    let n = Math.max(0, Math.min(999, parseInt(fxNum(x.n), 10) || 0)); const scan = x.k === 'sgd' ? (['U', 'L', 'B'].includes(x.scan) ? x.scan : 'U') : ''; if (x.k === 'sgd') n = scan === 'B' ? 2 : 1; else if (x.k === 'pros') n = 1; else if (teeth.length) n = teeth.length; /* teeth decide the count; a guide counts jaws (arc9) */
    if (!n) return { err: lab + 'تعداد یا دندان‌ها را وارد کنید.', line: x.id };
    const price = a13Free(x) ? 0 : a6Amt(x.price), id = /^[\w-]{4,40}$/.test(String(x.id || '')) && !seen[x.id] ? String(x.id) : 'l' + uuid().slice(0, 12); seen[id] = 1;
    const imp = {}; if ((x.k === 'imp' || x.k === 'sub' || x.k === 'reimp') && x.imp && typeof x.imp === 'object') teeth.forEach(t => { const m = x.imp[t]; if (m && typeof m === 'object') imp[t] = { b: tcut(m.b, 60), d: tcut(fxNum(m.d), 8), l: tcut(fxNum(m.l), 8) }; });
    out.push(Object.assign({ id, k: x.k, day, doc, teeth, n, price, amt: n * price, sut: ['no', 'abs', 'non'].includes(x.sut) ? x.sut : '', ds: arc8Ds(x.ds), txt: nm, note: tcut(x.note, 200), imp }, scan ? { scan } : {}, a13X(x)));
  }
  const r = { lines: out };
  try { if (r && Array.isArray(r.lines) && Array.isArray(L) && r.lines.length === L.length) r.lines.forEach((o, i) => { const x = L[i] || {};
    if (o.k === 'esx' || o.k === 'dnt') { o.scan = M43D_J.includes(x.scan) ? x.scan : 'U'; o.n = o.scan === 'B' ? 2 : 1; o.amt = o.n * o.price; o.teeth = []; }
    else if (o.k === 'pros' && o.ty === 'essix' && M43D_J.includes(x.scan)) o.scan = x.scan; }); } catch (e) { console.error('m43d lines', e && e.message); } /* m43d */
  return r;
}
function a6Disc(dq, cost) {
  const one = p => { p = p && typeof p === 'object' ? p : {}; const m = p.m === 'p' ? 'p' : 'a'; if (m === 'p') { const v = Math.max(0, Math.min(100, Number(fxNum(p.v).replace(/[^\d.]/g, '')) || 0)); return { m, v, amt: Math.round(cost * v / 100) }; } const v = a6Amt(p.v); return { m, v, amt: v }; };
  const c = one(dq && dq.c), d = one(dq && dq.d);
  if (c.amt + d.amt > cost) return { err: 'جمع تخفیف (' + (c.amt + d.amt) + ') از هزینه‌ی کل (' + cost + ') بیشتر است.' };
  return { disc: { c: { m: c.m, v: c.v }, d: { m: d.m, v: d.v } }, dc: c.amt, dd: d.amt };
}
function a6Pays(P, td) {
  if (!Array.isArray(P)) return { pays: [] };
  if (P.length > 200) return { err: 'تعداد پرداخت‌ها بیش از حد است.' };
  const out = [], seen = {};
  for (const x of P) {
    if (!x || typeof x !== 'object') return { err: 'پرداخت نامعتبر است.' };
    const amount = a6Amt(x.amount); if (!amount) return { err: 'مبلغ هر پرداخت را بنویسید.' };
    const day = isDay(x.day) ? x.day : ''; if (!day) return { err: 'تاریخ هر پرداخت را درست وارد کنید.' };
    if (day >= td) return { err: 'پرداخت‌های این بخش باید قبل از امروز باشند؛ پرداخت امروز را در «مالی بیماران» (صندوق امروز) ثبت کنید.' };
    const meth = ARC6_M[x.meth] ? x.meth : 'cash';
    if (meth === 'pos' && !tcut(x.pos, 40)) return { err: 'کارتخوان پرداخت ' + amount + ' را انتخاب کنید.' };
    if (meth === 'xfer' && !tcut(x.acct, 60)) return { err: 'حساب مقصد کارت‌به‌کارت پرداخت ' + amount + ' را انتخاب کنید.' };
    const id = /^[\w-]{6,60}$/.test(String(x.id || '')) ? String(x.id) : ''; if (!id || seen[id]) return { err: 'شناسه‌ی پرداخت نامعتبر است؛ صفحه را تازه کنید.' }; seen[id] = 1;
    out.push({ id, amount, day, meth, pos: meth === 'pos' ? tcut(x.pos, 40) : '', bank: meth === 'xfer' ? tcut(x.acct, 60) : meth === 'chq' ? tcut(x.bank, 60) : '', no: meth === 'chq' ? tcut(fxNum(x.no), 40) : '', due: meth === 'chq' && isDay(x.due) ? x.due : '', note: tcut(x.note, 300) });
  }
  return { pays: out };
}
const a6PayNote = p => tcut('پرداخت قبلی (' + (ARC6_M[p.meth] || '') + (p.meth === 'xfer' && p.bank ? ' به حساب ' + p.bank : '') + ')' + (p.note ? ' — ' + p.note : ''), 300);
/* balance of a v6 paper file: implied (unknown) earlier payments when the file says settled / gives the remaining debt */
/* arc6Sync = arc6 (base), replaced whole by m1 B1 (finance/070) and then by m41b (archive/149) before any call: the m41b version */
async function arc6Sync(db, id) {
  const o = await getRow(db, String(id || '')); if (!o) return; const d = parse(o.data, {}) || {}, a = d.arc; if (!a || !a.v6) return;
  const entry = tehranDay(a.at || o.createdAt) || tehranDay();
  const p = await db.prepare(`SELECT kind, amount, st, at FROM pays WHERE plan=? AND st<>'del'`).bind(o.id).all();
  let paid = 0; for (const x of p.results) { if (!(x.kind === 'arc' || tehranDay(x.at) < entry)) continue; const v = Number(x.amount) || 0; if (x.st === 'ok') paid += v; else if (x.st === 'wait' && x.kind === 'chq') paid += v; }
  const net = Number(a.net) || 0, rem = a.rem == null || a.rem === '' ? null : Number(a.rem) || 0;
  const stated = !!a.settled || rem != null;
  const imp = a.settled ? Math.max(0, net - paid) : rem != null ? Math.max(0, net - paid - rem) : 0, want = paid + (!a.settled && rem != null ? rem : 0), vt = Math.max(net - imp, stated && want > net ? want : 0), over = vt - (net - imp);
  if (a.imp === imp && a.vt === vt && (Number(a.over) || 0) === over && (d.fx4c || Number(o.total) === vt)) return;
  a.imp = imp; a.vt = vt; a.over = over;
  const ops = [db.prepare('UPDATE plans SET data=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), nowIso(), o.id), bump(db)];
  if (!d.fx4c) ops.push(db.prepare('UPDATE plans SET total=? WHERE id=?').bind(vt, o.id));
  await db.batch(ops); FIN_FP = ''; FIN_SYNC_AT = 0;
}
/* the accounting vouchers of a v6 paper file: debt = cost − discount (discount on 4201 like the accountant's invoice), implied settlement */
function arc6Want(want, o, d) {
  const a = d.arc || {}, cost = Number(a.cost) || 0, dc = Number(a.dc) || 0, dd = Number(a.dd) || 0, net = cost - dc - dd, imp = Number(a.imp) || 0, day = isDay(a.day) ? a.day : tehranDay(), party = partyOfPlan(o.id);
  const L = []; if (net > 0) L.push({ acc: '1106', dr: net, party, pname: o.name }); if (dc + dd) L.push({ acc: '4201', dr: dc + dd, note: 'تخفیف پرونده‌ی کاغذی — کلینیک ' + dc + ' / پزشک ' + dd }); if (cost) L.push({ acc: '3103', cr: cost });
  want.push(['arcc', o.id, [cost, dc, dd, day].join('|'), cost > 0 ? { day, desc: 'بدهی قبلی بیمار (پرونده‌ی کاغذی) — ' + (o.name || ''), lines: L } : null]);
  want.push(['arcc', o.id + ':s', imp + '|' + day, imp > 0 ? { day, desc: 'تسویه‌ی قبلی طبق پرونده‌ی کاغذی — ' + (o.name || ''), lines: [{ acc: '3103', dr: imp }, { acc: '1106', cr: imp, party, pname: o.name }] } : null]);
  { const over = Number(a.over) || 0; want.push(['arcc', o.id + ':o', over + '|' + day, over > 0 ? { day, desc: 'پرداخت قبلی بیشتر از تعرفه‌ی امروز (پرونده‌ی کاغذی) — ' + (o.name || ''), lines: [{ acc: '1106', dr: over, party, pname: o.name }, { acc: '3103', cr: over }] } : null]); }
}
function a6Sessions0(lines, now, hdoc) {
  const by = {}; lines.forEach(l => { (by[l.day] = by[l.day] || []).push(l); });
  return Object.keys(by).sort().map((day, i) => {
    const L = by[day], solo = L.find(l => ARC6_SOLO[l.k]), imp = {}, sel = [];
    L.filter(l => l.k === 'imp' || l.k === 'sub' || l.k === 'reimp').forEach(l => l.teeth.forEach(t => { let k = t; while (imp[k]) k += 'b'; const m = l.imp[t] || {}; imp[k] = { b: m.b || '', sys: '', g: a6G(m.b), d: m.d || '', l: m.l || '', ht: '', hs: '', rs: (l.k === 'reimp' || l.ri > 0) ? 'redo' : 'new', note: (l.k === 'reimp' || l.ri > 0) ? 'پرونده‌ی کاغذی — کاشت مجدد' : 'پرونده‌ی کاغذی' }; if (l.k === 'imp' && !(l.ri > 0)) sel.push(t); }));
    const s = sel.length ? { imp: { sel: [...new Set(sel)] } } : {};
    return { n: i + 1, at: day + 'T10:00:00+03:30', jalali: pr2J(day), savedAt: now, by: (solo || L[0]).doc || hdoc || '', asst: '', sa: {}, sa2: {}, s, imp, fu: [], uncN: L.filter(l => l.k === 'unc').reduce((a, l) => a + l.n, 0),
      arcL: L.map(l => ({ id: l.id, k: l.k, txt: l.txt, n: l.n, teeth: l.teeth, doc: l.doc, sut: l.sut })), note: 'از پرونده‌ی کاغذی (بایگانی)', arc: 1 };
  });
}
const a6Money = (o, n) => {
  const t = []; if (!o) return '';
  if (o.cost !== n.cost) t.push('هزینه ' + o.cost + ' ← ' + n.cost);
  if (o.dc !== n.dc || o.dd !== n.dd) t.push('تخفیف کلینیک ' + o.dc + ' ← ' + n.dc + ' / پزشک ' + o.dd + ' ← ' + n.dd);
  if (o.settled !== n.settled) t.push(n.settled ? 'حساب تسویه است' : 'تیک «حساب تسویه است» برداشته شد');
  if (o.rem !== n.rem) t.push('مانده‌ی بدهی طبق پرونده ' + (o.rem == null ? '—' : o.rem) + ' ← ' + (n.rem == null ? '—' : n.rem));
  return t.join(' · ');
};
const a6NewId = v => /^arc-[\w-]{8,60}$/.test(String(v || '')) ? String(v) : '';
async function arc6Save0(db, req, role) {
  if (!['staff', 'consultant', 'accountant'].includes(role)) return { ok: false, error: 'پرونده‌ی کاغذی را منشی، مشاور یا حسابدار ویرایش می‌کند.' };
  if (role === 'accountant' && !req.id) return { ok: false, error: 'ورود پرونده‌ی تازه با منشی یا مشاور است؛ حسابدار اطلاعات مالی پرونده را ویرایش می‌کند.' };
  await arc6Init(db);
  const a = req.arc && typeof req.arc === 'object' ? req.arc : {}, who = tcut(req.by, 60) || '', now = nowIso(), td = tehranDay();
  const id0 = tcut(req.id, 80), o = id0 ? await getRow(db, id0) : null, d = o ? (parse(o.data, {}) || {}) : null;
  const h = { name: tcut(a.name, 200), phone: tcut(fxNum(a.phone), 30), nid: tcut(fxNum(a.nid), 30), age: tcut(fxNum(a.age), 10), city: tcut(a.city, 60), doc: tcut(a.doc, 80), pfile: fxNum(a.pfile) };
  if (o && d.h) { const bad = keepNewer(h, a.h0, Object.assign({}, d.h, { name: d.h.name || o.name, nid: d.h.nid || o.nid, pfile: d.h.file || d.h.pfile }), Object.keys(h)); if (bad.length) return { ok: false, error: keepNewerMsg(bad) }; }
  if (!h.name) return { ok: false, error: 'نام بیمار را بنویسید.' };
  if (h.pfile && !FX_FILE_RE.test(h.pfile)) return { ok: false, error: 'شماره پرونده‌ی کاغذی را درست بنویسید (حداکثر ۲۰ حرف؛ عدد، حرف، / یا -).' };
  const LL = a6Lines(a.lines, td); if (LL.err) return { ok: false, error: LL.err, line: LL.line };
  const lines = LL.lines, cost = lines.reduce((s, l) => s + l.amt, 0);
  const DQ = a6Disc(a.disc, cost); if (DQ.err) return { ok: false, error: DQ.err };
  const net = cost - DQ.dc - DQ.dd, settled = !!a.settled, rem = a.rem === '' || a.rem == null ? null : a6Amt(a.rem);
  if (settled && rem) return { ok: false, error: '«حساب تسویه است» و «مانده‌ی بدهی طبق پرونده» با هم نمی‌شوند؛ یکی را بزنید.' };
  if (rem != null && rem > net) return { ok: false, error: 'مانده‌ی بدهی طبق پرونده از هزینه‌ی خالص (' + net + ') بیشتر است.' };
  const PP = a6Pays(a.pays, td); if (PP.err) return { ok: false, error: PP.err };
  if (id0 && !o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (o && !(d.h && d.h.arc)) return { ok: false, error: 'این پرونده از بایگانی کاغذی نیست.' };
  const a0 = (d && d.arc) || {}, old = o ? (a0.v6 ? { cost: Number(a0.cost) || 0, dc: Number(a0.dc) || 0, dd: Number(a0.dd) || 0, settled: !!a0.settled, rem: a0.rem == null ? null : Number(a0.rem) } : { cost: d.fx4c ? (Number(a0.vt) || 0) : (Number(o.total) || 0), dc: 0, dd: 0, settled: false, rem: null }) : null;
  const oldNet = old ? old.cost - old.dc - old.dd : 0;
  /* fa1 E: the doctor share is recorded on every line now; a line that is the same as before keeps the share recorded earlier (m35ShNew, reports/143) */
  { let X = null; try { await m35Back(db); await finInit(db); X = await m35Ctx(db); } catch (e) { console.error('fa1e ctx', e && e.message); }
    const O = {}; (Array.isArray(a0.lines) ? a0.lines : []).forEach(l => { if (l && l.id) O[l.id] = l; });
    lines.forEach(l => { try { if (!m35Shown(l, a.only)) return; /* not listed by the report: no record */ const sh = m35ShNew(l, X, O[l.id], now); if (sh) l.sh = sh; } catch (e) { console.error('fa1e sh', e && e.message); } }); }
  if (o && oldNet !== net && Number(req.ackTotal) !== net) return { ok: false, ack: 'total', error: 'A6TOT|' + oldNet + '|' + net };
  { /* cl15 #15 (owner, 2026-12-12): a national id already on another file is refused, no override; the same name or mobile is allowed
       (the old «بیمار مشابه» question is gone). The file's own earlier / later treatment period is the same patient. */
    const ni = String(h.nid || '').replace(/[^\d]/g, ''), me = o ? o.id : '';
    if (ni.length >= 8) {
      const { results } = await db.prepare(`SELECT id, name, nid, CASE WHEN json_valid(data) THEN COALESCE(json_extract(data,'$.h.file'), json_extract(data,'$.h.pfile')) END f, CASE WHEN json_valid(data) THEN json_extract(data,'$.h.prev') END pv FROM plans`).all();
      const hit = (results || []).find(r => r.id !== me && !(h.prev && r.id === String(h.prev)) && !(me && String(r.pv || '') === me) && String(r.nid || '').replace(/[^\d]/g, '') === ni);
      if (hit) return { ok: false, error: 'این کد ملی تکراری است: قبلاً برای «' + (hit.name || 'بیمار بدون نام') + '»' + (hit.f ? ' (پرونده ' + hit.f + ')' : '') + ' ثبت شده است. همان پرونده را باز کنید.' };
    }
  }
  if (h.pfile) { const ex10 = await fxFileUsed(db, h.pfile, o ? o.id : ''); if (ex10) return { ok: false, error: 'شماره پرونده‌ی ' + h.pfile + ' قبلاً به «' + (ex10.name || 'بیمار دیگر') + '» داده شده است.' }; h.file = h.pfile; if (/^\d{1,7}$/.test(h.pfile) && Number(h.pfile) > await fxMaxNo(db)) await kvSet(db, 'xl:fileno', h.pfile).run(); } /* arc10: the paper number is the site file number */
  if (h.pfile) { const ex = await db.prepare("SELECT id, name FROM plans WHERE json_valid(data) AND CAST(json_extract(data,'$.h.pfile') AS TEXT)=? AND COALESCE(json_extract(data,'$.h.file'),'')='' AND id<>? LIMIT 1").bind(h.pfile, o ? o.id : '').first();
    if (ex) return { ok: false, error: 'شماره پرونده‌ی ' + h.pfile + ' تکراری است: قبلاً به «' + (ex.name || 'بیمار دیگر') + '» داده شده است.' }; } /* cl15 #15: no override; a file with a site number is checked by it above (its old paper number may be out of date) */
  const set = await finSet(db), lock = set.lockDay || '';
  const first = lines.map(l => l.day).concat(PP.pays.map(p => p.day)).sort()[0] || (o ? (a0.day || td) : td);
  /* payments: kept by id; new ones added, changed ones updated, removed ones soft-deleted */
  const cur = o ? (await db.prepare(`SELECT id, amount, at, meth, pos, bank, no, due, note, st, upd FROM pays WHERE plan=? AND kind='arc' AND st<>'del'`).bind(o.id).all()).results : [];
  const C = {}; cur.forEach(p => C[p.id] = p); const pops = [], pc = { add: 0, upd: 0, del: 0 }, nm = h.name, pid = o ? o.id : a6NewId(req.newId) || 'arc-' + uuid();
  /* pays0: the payments as the form loaded them (+ upd). One recorded or changed elsewhere since then is never undone by this form: untouched here = the newer one stays,
     touched here too = refused; a payment is removed only when the form had loaded it */
  const P0 = {}, RAW = {}, js = p => JSON.stringify(Object.assign({}, p, { upd: undefined })), PMSG = 'پرداخت‌های این پرونده هم‌زمان تغییر کرد؛ فرم را ببندید، پرونده را دوباره باز کنید و ثبت کنید.'; let kept = 0;
  (Array.isArray(a.pays0) ? a.pays0 : []).forEach(p => { if (p && p.id) P0[p.id] = p; }); (Array.isArray(a.pays) ? a.pays : []).forEach(p => { if (p && p.id) RAW[p.id] = p; });
  if (req._again) cur.forEach(c => { if (c.upd === o.createdAt) P0[c.id] = { id: c.id, upd: c.upd }; }); /* a new file sent again: the payments its first press stored are this form's own, so one taken out since then is removed */
  const newer = c => P0[c.id] && String(P0[c.id].upd || '') !== String(c.upd || '');
  for (const p of PP.pays) {
    const c = C[p.id], at = p.day + 'T08:30:00.000Z', note = a6PayNote(p);
    if (c) { delete C[p.id];
      if (Number(c.amount) === p.amount && tehranDay(c.at) === p.day && (c.meth || '') === p.meth && (c.pos || '') === p.pos && (c.bank || '') === p.bank && (c.no || '') === p.no && (c.due || '') === p.due && (c.note || '') === note) continue;
      if (newer(c)) { if (js(P0[p.id]) !== js(RAW[p.id])) return { ok: false, error: PMSG }; kept++; continue; }
      if (lock && (tehranDay(c.at) <= lock || p.day <= lock)) return { ok: false, error: 'پرداخت‌های قبل از ' + lock + ' (دوره‌ی بسته‌شده‌ی حسابداری) تغییر نمی‌کند؛ با حسابدار هماهنگ کنید.' };
      pops.push(db.prepare('UPDATE pays SET amount=?, at=?, meth=?, pos=?, bank=?, no=?, due=?, note=?, name=?, upd=? WHERE id=?').bind(p.amount, at, p.meth, p.pos, p.bank, p.no, p.due, note, nm, now, p.id)); pc.upd++;
    } else {
      const ex = await db.prepare('SELECT plan, st FROM pays WHERE id=?').bind(p.id).first();
      if (ex && ex.plan !== pid) return { ok: false, error: 'شناسه‌ی پرداخت تکراری است؛ صفحه را تازه کنید.' };
      if (ex) continue; /* already saved by an earlier attempt of this same save */
      if (lock && p.day <= lock) return { ok: false, error: 'پرداخت با تاریخ قبل از ' + lock + ' (دوره‌ی بسته‌شده) ثبت نمی‌شود.' };
      pops.push(db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,meth) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(p.id, pid, nm, 'arc', 's', p.amount, p.due, p.no, p.bank, 'ok', at, who, note, now, p.pos, p.meth)); pc.add++;
    }
  }
  for (const c of Object.values(C)) { if (Array.isArray(a.pays0) && !P0[c.id]) { kept++; continue; } if (!P0[c.id] || newer(c)) return { ok: false, error: PMSG };
    if (lock && tehranDay(c.at) <= lock) return { ok: false, error: 'پرداخت‌های قبل از ' + lock + ' (دوره‌ی بسته‌شده‌ی حسابداری) حذف نمی‌شود.' }; pops.push(db.prepare(`UPDATE pays SET st='del', upd=?, note=COALESCE(note,'')||' — حذف از فرم پرونده‌ی کاغذی' WHERE id=?`).bind(now, c.id)); pc.del++; }
  if (lock && o && (old.cost !== cost || old.dc !== DQ.dc || old.dd !== DQ.dd) && (a0.day || first) <= lock) return { ok: false, error: 'هزینه و تخفیف پرونده‌ای که در دوره‌ی بسته‌شده (' + lock + ') ثبت شده تغییر نمی‌کند؛ با حسابدار هماهنگ کنید.' };
  const arc = { v6: 1, lines, disc: DQ.disc, dc: DQ.dc, dd: DQ.dd, cost, net, settled, rem, imp: a0.v6 ? a0.imp || 0 : 0, vt: net, other: tcut(a.other, 2000), note: tcut(a.note, 3000), day: first, visits: [], vt0: a0.v6 ? undefined : (a0.vt != null ? a0.vt : undefined), gd: a9Gd(a.gd), msgs: a10Msgs(a.msgs) }; /* arc10 */
  delete arc.vt0;
  const sessions = a6Sessions(lines, now, h.doc);
  let money = a6Money(old, { cost, dc: DQ.dc, dd: DQ.dd, settled, rem }); if (pc.add + pc.upd + pc.del) money = [money, 'پرداخت‌های قبلی: ' + [pc.add ? pc.add + ' افزوده' : '', pc.upd ? pc.upd + ' ویرایش' : '', pc.del ? pc.del + ' حذف' : ''].filter(Boolean).join('، ')].filter(Boolean).join(' · ');
  if (o) { /* edit: patient data, treatment lines, money; sessions done later on the site stay */
    const ph0 = String((d.h || {}).phone || ''); d.h = Object.assign(d.h || {}, h, { arc: 1 }); if (!h.pfile) delete d.h.pfile;
    const a8 = await arc8Stage(db, o, a0, a, lines, h, who, now, td); if (a8.err) return { ok: false, error: a8.err }; d.arc = Object.assign(arc, { at: a0.at || now, by: a0.by || '', upd: now, updBy: who, open: a8.open, type: a8.type, stage: a8.stage });
    const sg0 = parse(o.surg, null), keep = ((sg0 && sg0.sessions) || []).filter(x => x && !x.arc);
    const all = sessions.concat(keep).sort((p, q) => String(p.at) < String(q.at) ? -1 : 1).map((x, i) => Object.assign(x, { n: i + 1 }));
    let sg = null; if (all.length) { sg = Object.assign({ planned: 0, actual: 0, diff: 0 }, sg0 || {}, { sessions: all, arc: 1 });
      if (!keep.length || String(a8.stage || '') !== String(a0.stage || '')) { /* a surgery recorded on the site keeps its own end (unless the stage itself is changed here, as the queue then is) and discharge */ sg.finished = (a8.open && a8.stage === 'impw') ? false : (a0.stage === 'impw' ? true : (sg0 ? sg0.finished !== false : true)); /* arc9 */ }
      sg.lastDay = all.map(x => tehranDay(x.at) || String(x.at).slice(0, 10)).sort().pop();
      if (!keep.length) { if (!sg.finishedAt) sg.finishedAt = sg.lastDay + 'T12:00:00Z'; if (!sg.dis) sg.dis = { at: now, by: who, care: false, note: 'بایگانی (پرونده‌ی کاغذی)' }; } }
    await db.batch([db.prepare('UPDATE plans SET name=?, nid=?, data=?, surg=?, surgN=?, updatedAt=? WHERE id=?').bind(h.name, h.nid, JSON.stringify(d), sg ? JSON.stringify(sg) : '', all.length, now, o.id), ...pops, bump(db)]);
    if (!d.fx4c) await db.prepare('UPDATE plans SET total=? WHERE id=?').bind(net, o.id).run();
    await arc6Sync(db, o.id); FIN_FP = ''; FIN_SYNC_AT = 0;
    try { if (ph0 !== String(h.phone || '')) await phSync(db, o.id, ph0); } catch (e) { console.error('phSync arc6', e && e.message); } /* audit2 #30 */
    return { ok: true, id: o.id, edit: 1, money, kept };
  }
  const open = !!a.open, type = PR2_TYPES.includes(a.type) ? a.type : 'fix', P = pr2Path(type);
  let st = String(a.stage || ''), task = '', mo = 0;
  if (open) { if (ARC6_ST[st]) { [task, mo] = ARC6_ST[st]; st = P.includes('heal') ? 'heal' : P[0]; } else if (!P.includes(st) || st === 'done') return { ok: false, error: 'مرحله‌ی فعلی درمان را انتخاب کنید.' }; }
  const last = lines.map(l => l.day).sort().pop() || td;
  let due = isDay(a.due) ? a.due : (task === 'suture' ? addDays(14, last) : addMonths(mo || 3, last)); if (due < td) due = td; /* never overdue on the day it is entered */
  const data = { h: Object.assign({}, h, { arc: 1, date: pr2J(first) }), arc: Object.assign(arc, { at: now, by: who, open, type, stage: open ? String(a.stage || '') : '' }), s: {}, status: 'confirmed', updatedAt: now };
  if (!h.pfile) delete data.h.pfile;
  const surg = sessions.length ? { sessions, finished: true, finishedAt: last + 'T12:00:00Z', lastDay: last, planned: 0, actual: 0, diff: 0, arc: 1, dis: { at: now, by: who, care: false, note: 'بایگانی (پرونده‌ی کاغذی)' } } : null;
  const row = { id: pid, name: h.name, nid: h.nid, status: 'confirmed', jalali: pr2J(first), total: net, edits: 0, createdAt: now, updatedAt: now, queue: surg ? 'surgdone' : 'done', queuedAt: now, doneAt: now, doneDay: td,
    data: JSON.stringify(data), surg: surg ? JSON.stringify(surg) : '', surgN: sessions.length, surgAt: surg ? now : '' };
  const pros = open ? { type, stage: st, at: now, ready: '', arc: 1, log: [{ k: st, at: now, by: who, note: 'ورود از پرونده‌ی کاغذی (بایگانی)؛ ادامه‌ی درمان' }] }
    : { type, stage: 'done', at: now, arc: 1, log: [{ k: 'done', at: now, by: who, note: 'پرونده‌ی کاغذی؛ درمان قبلاً تمام شده' }] };
  const ops = [putRow(db, row), db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pros), pid), ...pops, bump(db)];
  if (task) ops.push(taskIns(db, row, task, due, task === 'book' ? 'cont' : lines.filter(l => l.k === 'imp').flatMap(l => l.teeth).join(','), h.phone));
  if (task === 'book') { ops.push(db.prepare("UPDATE plans SET queue='surgpart' WHERE id=?").bind(pid)); if (surg) ops.push(db.prepare("UPDATE plans SET surg=json_set(surg,'$.finished',json('false')) WHERE id=?").bind(pid)); } /* arc9: the rest of the surgery is still to come */
  await db.batch(ops);
  await arc6Sync(db, pid); FIN_FP = ''; FIN_SYNC_AT = 0;
  return { ok: true, id: pid, money };
}
/* «مالی بیماران»: a payment dated before today is an earlier payment — not in today's cash box; posted against 3103 like paper payments */
/* arc6PastPay = layers arc6 (base: a paper file, posted against 3103) + R12/B3 (finance/069: amount digits only; a closed day is the accountant's;
   an earlier-dated payment of a normal patient is cash/POS money of that day). The base part runs for a paper file or when no patient is found. */
async function arc6PastPay(db, req, role) {
  await fx7Init(db); /* R12 + B3 */
  const e = q10Payee(req) || fx7AmtErr(req.pay && req.pay.amount); if (e) return { ok: false, error: e }; /* q10: a typed cheque payee, as in payAdd */
  { const o = await getRow(db, String(req.id || ''));
    if (o) {
      const d = parse(o.data, {}) || {}, paper = String(o.id).startsWith('arc-') || !!(d.h && d.h.arc), q0 = fx7NoXfer(req.pay || {}), day = q0.day, td = tehranDay();
      if (isDay(day) && day < td && role !== 'accountant' && (!paper || q0.kind === 'chq') && await fx7Closed(db, day)) return { ok: false, error: FX7_CLOSED(day) };
      if (isDay(day) && day < td && role !== 'accountant' && !paper) { const hd = await cashHold(db, day, q0.kind === 'cash'); if (hd && hd !== day) return { ok: false, error: cashHeldMsg(day, hd, 'ثبت دریافت') }; } /* fa1 K */
      if (!paper) {
        if (!isDay(day) || day >= td || day < '1990-01-01') return { ok: false, error: 'تاریخ پرداخت درست نیست.' };
        const set = await finSet(db); if (set.lockDay && day <= set.lockDay) return { ok: false, error: 'این تاریخ در دوره‌ی بسته‌شده‌ی حسابداری است (' + set.lockDay + ').' };
        const q = await fx7MapPay(db, q0), p = cleanPay(q);
        if (!p.kind) return { ok: false, error: 'نوع پرداخت را انتخاب کنید.' }; if (!p.amount) return { ok: false, error: 'مبلغ را وارد کنید.' };
        if (p.kind === 'chq' && !p.due) return { ok: false, error: 'تاریخ سررسید چک را درست وارد کنید.' }; { const e1 = id1Chq(p); if (e1) return { ok: false, error: e1 }; }
        if (p.pos && !(await fx7PosOk(db, p.pos))) return { ok: false, error: 'کارتخوان انتخاب‌شده پیدا نشد.' };
        const id = tcut(req.pid, 60) || ('pp-' + (tcut(req.sendId, 50) || uuid())), at = day + 'T08:30:00.000Z', now = nowIso();
        const ex = await db.prepare('SELECT plan FROM pays WHERE id=?').bind(id).first(); if (ex) return ex.plan === o.id ? { ok: true, id, dup: true } : { ok: false, error: 'شناسه‌ی پرداخت تکراری است.' };
        const meth = p.kind === 'chq' ? 'chq' : p.kind === 'cash' ? 'cash' : q._xfer ? 'xfer' : 'pos';
        await db.batch([...closedCashOps(db, p.kind === 'cash' ? { [day]: p.amount } : {}, 'NOT EXISTS (SELECT 1 FROM pays WHERE id=?)', id), db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,meth,acct,payee,ctype) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
          .bind(id, o.id, o.name || '', p.kind, p.part || 's', p.amount, p.due, p.no, p.bank, p.kind === 'chq' ? 'wait' : 'ok', at, p.by, tcut('دریافت در ' + pr2J(day) + (p.note ? ' — ' + p.note : ''), 300), now, p.pos || '', meth,
            q._xfer || '', p.kind === 'chq' && FIN1_PAYEE.includes(q.payee) ? q.payee : '', p.kind === 'chq' && FIN1_CT[q.ctype] ? q.ctype : ''), bump(db)]);
        FIN_FP = ''; FIN_SYNC_AT = 0;
        return { ok: true, id, past: day };
      }
    } }
  /* arc6: a paper file (or no patient found) */
  await arc6Init(db);
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const q = req.pay || {}, day = q.day, td = tehranDay();
  if (!isDay(day) || day >= td || day < '1990-01-01') return { ok: false, error: 'تاریخ پرداخت درست نیست.' };
  const set = await finSet(db); if (set.lockDay && day <= set.lockDay) return { ok: false, error: 'این تاریخ در دوره‌ی بسته‌شده‌ی حسابداری است (' + set.lockDay + ').' };
  const p = cleanPay(q); if (!p.kind) return { ok: false, error: 'نوع پرداخت را انتخاب کنید.' }; if (!p.amount) return { ok: false, error: 'مبلغ را وارد کنید.' };
  if (p.kind === 'chq' && !p.due) return { ok: false, error: 'تاریخ سررسید چک را درست وارد کنید.' }; { const e1 = id1Chq(p); if (e1) return { ok: false, error: e1 }; }
  const id = tcut(req.pid, 60) || ('pp-' + (tcut(req.sendId, 50) || uuid())), at = day + 'T08:30:00.000Z', now = nowIso();
  const ex = await db.prepare('SELECT plan FROM pays WHERE id=?').bind(id).first(); if (ex) return ex.plan === o.id ? { ok: true, id, dup: true } : { ok: false, error: 'شناسه‌ی پرداخت تکراری است.' };
  const meth = p.kind === 'chq' ? 'chq' : p.kind === 'cash' ? 'cash' : p.pos ? 'pos' : 'xfer';
  if (p.kind === 'chq') await db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,meth,payee,ctype) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, o.id, o.name || '', 'chq', p.part, p.amount, p.due, p.no, p.bank, 'wait', at, p.by, tcut('دریافت در ' + pr2J(day) + (p.note ? ' — ' + p.note : ''), 300), now, '', meth, FIN1_PAYEE.includes(q.payee) ? q.payee : '', FIN1_CT[q.ctype] ? q.ctype : '').run();
  else await db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,meth) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id, o.id, o.name || '', 'arc', p.part || 's', p.amount, '', '', p.bank || '', 'ok', at, p.by, a6PayNote({ meth, bank: p.bank, note: p.note }), now, p.pos || '', meth).run();
  await bump(db).run(); FIN_FP = ''; FIN_SYNC_AT = 0;
  return { ok: true, id, past: day };
}
async function arc6Meta(db) {
  await finInit(db);
  const { results } = await db.prepare(`SELECT name FROM fin_payee WHERE kind='doctor' AND active=1 ORDER BY ord, name`).all();
  return { ok: true, docs: results.map(r => r.name), def: { unc: 500000, heal: 160000 } };
}
/* before the role switch: v6 save, earlier-dated payments, master doctor list */
async function arc6Route__0(db, req, role) {
  const a = req.action;
  if (a === 'fxArc' && req.arc && typeof req.arc === 'object' && req.arc.v6) return req.sendId ? once(db, req.sendId, () => arc6Save(db, req, role), 'fxArc6') : arc6Save(db, req, role);
  if (a === 'payAdd' && req.pay && typeof req.pay === 'object' && req.pay.day && req.pay.day !== tehranDay()) return payAddOnce(db, req, () => arc6PastPay(db, req, role));
  if (a === 'arc6Meta') return arc6Meta(db);
  return null;
}
/* arc6Route layer 1 (was plans/admission-to-surgery-booking.js) */
async function arc6Route__1(db, req, role) {
  const a = req && req.action;
  if (a === 'fx7aLeft') return fx7aLeft(db, req, role);
  if (a === 'fx7aBack') return fx7aBack(db, req, role);
  if (a === 'fx7aName') return fx7aName(db, req, role);
  if (a === 'sendDoc' && req.kind !== 'surg' && req.id && !tcut(req.name, 200) && role === 'staff') { const o = await getRow(db, tcut(req.id, 60)); if (o && !o.name) return { ok: false, error: 'NONAME|' + o.id + '|این بیمار نام ندارد. برای ارسال به پزشک، نام بیمار لازم است؛ نام را بنویسید تا در پرونده ثبت شود.' }; }
  if (a === 'queueAdd' && req.intake && (role === 'staff' || role === 'consultant')) { const g = await fx7aIntakeClaim(db, req); if (g) return g; }
  return arc6Route__0.apply(this, arguments); }
/* arc6Route layer 2 (was auth/multi-role-login.js) */
async function arc6Route__2(db, req, role) {
  if (req && (req.action === 'pwShared' || req.action === 'pwSharedGet')) return role === 'manager' ? m42Shared(db, req) : { ok: false, error: 'فقط مدیر رمزهای مشترک را خاموش و روشن می‌کند.' };
  return arc6Route__1.apply(this, arguments); }
/* arc6Route layer 3 (was surgery/assistant-correction.js) */
async function arc6Route__3(db, req, role) {
  if (req && req.action === 'surgEditList') return role === 'surgery' ? m42dList(db) : { ok: false, error: 'این فهرست برای ورود پزشک است.' };
  if (req && req.action === 'surgEdit') { if (role !== 'surgery') return { ok: false, error: 'ویرایش جلسه‌ی جراحی فقط با ورود پزشک (کارتابل روز جراحی) ممکن است.' };
    return once(db, req.sendId, () => m42dEdit(db, req, role), 'surgEdit'); }
  return arc6Route__2.apply(this, arguments); }
/* arc6Route layer 4 (was surgery/assistant-correction.js) */
async function arc6Route__4(db, req, role) {
  if (req && req.action === 'surgDrop') return once(db, req.sendId, () => td1Drop(db, req, role), 'surgDrop');
  return arc6Route__3.apply(this, arguments); }
/* arc6Route layer 5 (was surgery/manager-session-correction.js) */
async function arc6Route__5(db, req, role) {
  if (req && req.action === 'surgFix') return once(db, req.sendId, () => m43bFix(db, req, role), 'surgFix');
  return arc6Route__4.apply(this, arguments); }
/* arc6Route layer 6 (was finance/doctor-tariffs-and-shares.js) */
async function arc6Route__6(db, req, role) {
  if (req && ['m43Get', 'm43Save', 'm43Apply'].includes(req.action)) { if (role !== 'manager') return { ok: false, error: 'تعرفه و سهم پزشکان فقط با ورود مدیر است.' };
    return req.action === 'm43Get' ? m43Get(db) : req.action === 'm43Save' ? m43Save(db, req) : m43Apply(db, req); }
  return arc6Route__5.apply(this, arguments); }
/* arc6Route layer 7 (was finance/payment-method-change.js) */
async function arc6Route__7(db, req, role) { if (req && req.action === 'm50PayMode') return m50PayMode(db, req, role); return arc6Route__6.apply(this, arguments); }
/* arc6Route layer 8 (was archive/paper-file-duplicate-check.js) */
async function arc6Route__8(db, req, role) { if (req && req.action === 'm51Dup') return m51Dup(db, req, role); return arc6Route__7.apply(this, arguments); }
/* arc6Route layer 9 (was surgery/cash-discount-after-surgery.js) */
async function arc6Route__9(db, req, role) { if (req && req.action === 'm52SurgDisc') return m52SurgDisc(db, req, role); return arc6Route__8.apply(this, arguments); }
/* arc6Route layer 10 (was surgery/flow-audit-fixes.js) */
async function arc6Route__10(db, req, role) { const a = req && req.action;
  /* m54Pat and m54Surg never get here: m54c (174) answers both first, so their old code is gone */
  if (a === 'm54Close') return m54Close(db, req, role);
  return arc6Route__9.apply(this, arguments); }
/* arc6Route layer 11 (was surgery/174-m54c-the-extra-fields-of-m54a.js) */
async function arc6Route__11(db, req, role) { const a = req && req.action;
  if (a === 'm54Surg' || (a === 'm54Pat' && String(req.op || 'get') !== 'get')) return { ok: false, error: 'این بخش برداشته شده است.' };
  if (a === 'm54Pat') { const id = String(req.id || ''); if (!id) return { ok: false, error: 'بیمار مشخص نیست.' }; const c = parse(await kvGet(db, 'm54c:' + id), null); if (c) { delete c.t; delete c.a; } /* audit2 #27: the ids the close shut stay on the server */ return { ok: true, p: {}, s: {}, c }; }
  return arc6Route__10.apply(this, arguments); }
/* arc6Route layer 12 (was plans/patient-sms-number.js) */
async function arc6Route__12(db, req, role) { if (req && req.action === 'm57Sms') return m57Sms(db, req, role); return arc6Route__11.apply(this, arguments); }
/* arc6Route layer 13 (was prosthesis/continue-treatment-stage.js) */
async function arc6Route__13(db, req, role) { if (req && req.action === 'm61') { if (!['surgery', 'doctor', 'manager'].includes(role)) return { ok: false, error: 'این کار با پزشک است.' }; return req.sendId ? once(db, req.sendId, () => m61(db, req, role), 'm61') : m61(db, req, role); } return arc6Route__12.apply(this, arguments); }
/* arc6Route layer 14 (was finance/deposit-correction.js) */
async function arc6Route__14(db, req, role) { if (req && req.action === 'depDay') { if (role !== 'consultant') return { ok: false, error: 'این کار با مشاور است.' }; await fx7Init(db); return { ok: true, closed: await fx7Closed(db, tehranDay()) ? 1 : 0, msg: FX7_CLOSED(tehranDay()) }; }
  if (req && req.action === 'depEdit') { if (!['consultant', 'manager', 'staff'].includes(role)) return { ok: false, error: 'اصلاح بیعانه با مشاور، مدیر یا پذیرش است.' }; return once(db, req.sendId, () => depEdit(db, req, role), 'depEdit'); } return arc6Route__13.apply(this, arguments); }
/* arc6Route layer 15 (was plans/duplicate-identity-check.js) */
async function arc6Route__15(db, req, role) { if (req && (req.action === 'queueAdd' || req.action === 'queueUpdate')) { const g = await rcp1Gate(db, req, typeof req.id === 'string' ? req.id.slice(0, 60) : ''); if (g) return g; }
  if (req && req.action === 'rcp1Dup') { if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با این ورود ممکن نیست.' }; return { ok: true, dup: (req.patient && req.patient.prev) ? [] : await rcp1Dup(db, req.patient, typeof req.id === 'string' ? req.id.slice(0, 60) : '') }; } return arc6Route__14.apply(this, arguments); }
/* arc6Route layer 16 (was finance/reception-money-requests.js) */
async function arc6Route__16(db, req, role) {
  if (req && req.action === 'rcmJoint') return req.op === 'pay' && req.sendId ? once(db, req.sendId, () => rcmJoint(db, req, role), 'rcmJoint') : rcmJoint(db, req, role);
  if (req && req.action === 'rcmRedo') return req.sendId ? once(db, req.sendId, () => rcmRedo(db, req, role), 'rcmRedo') : rcmRedo(db, req, role);
  if (req && req.action === 'payEdit') return req.sendId ? once(db, req.sendId, () => payEdit(db, req, role), 'payEdit') : payEdit(db, req, role); /* finance/payment-corrections */
  if (req && req.action === 'creditMove') return req.sendId ? once(db, req.sendId, () => creditMove(db, req, role), 'creditMove') : creditMove(db, req, role);
  return arc6Route__15.apply(this, arguments); }
/* arc6Route layer 17 (was archive/notes-for-all-roles.js) */
async function arc6Route__17(db, req, role) {
  if (req && req.action === 'nt3') return nt3(db, req, role);
  return arc6Route__16.apply(this, arguments); }
/* arc6Route layer 18 (was archive/patient-full-delete.js) */
async function arc6Route__18(db, req, role) {
  if (req && req.action !== 'm1Rep') { const g = await cl15Gone(db, req); if (g) return { ok: false, gone: 1, id: g, error: 'این پرونده را مدیر به‌طور کامل حذف کرده است.' }; }
  return arc6Route__17.apply(this, arguments); }
/* arc6Route layer 19 (was finance/cheque-alarm.js) */
async function arc6Route__19(db, req, role) {
  if (req && (req.action === 'cl15ChqMark' || req.action === 'cl15ChqGet')) return cl15ChqOp(db, req, role);
  const r = await arc6Route__18.apply(this, arguments);
  try { if (req && ['apptSet', 'sendDoc', 'queueReopen', 'apptRef', 'queueAdd', 'queueUpdate'].includes(req.action)) {
      const plan = await cl15CamePlan(db, req); if (plan) { const x = (await cl15ChqMap(db, plan))[plan];
        if (x && (x.u || x.b)) { const out = r || { ok: true }; if (out.ok !== false) { out.cl15Chq = x; return out; } } } } } catch (e) { console.error('cl15 came', e && e.message); }
  return r; }
/* arc6Route layer 20 (was plans/marketers.js) */
async function arc6Route__20(db, req, role) { if (req && req.action === 'mktList') return td1Mkt(db, req, role); return arc6Route__19.apply(this, arguments); }
/* arc6Route layer 21 (was finance/doctor-share-rebuild.js) */
async function arc6Route__21(db, req, role) { if (req && req.action === 'td1Reshare') return td1Reshare(db, req, role); return arc6Route__20.apply(this, arguments); }
/* arc6Route layer 22 (was surgery/healing-deposit.js) */
async function arc6Route__22(db, req, role) { if (req && req.action === 'hlReturn') return req.op === 'info' ? hlReturn(db, req, role) : once(db, req.sendId, () => hlReturn(db, req, role), 'hlReturn'); return arc6Route__21.apply(this, arguments); }
/* arc6Route layer 23 (was plans/all-on-x-brand.js) */
async function arc6Route(db, req, role) {
  if (req && req.action === 'queueUpdate' && role === 'manager') { const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
    const h = ((parse(o.data, {}) || {}).h) || {}; req.patient = Object.assign({}, req.patient && typeof req.patient === 'object' ? req.patient : {}, { phone: h.phone || '', nid: o.nid || h.nid || '', nophone: h.nophone ? 1 : 0 }); req.dupOk = 1; }
  return arc6Route__22.apply(this, arguments); }
/* after any payment change: a settled / remaining-debt paper file keeps its balance */
async function arc6After__0(out, req, env) {
  try {
    if (!out || typeof out !== 'object' || out.ok === false) return out;
    const a = req.action, db = env.DB;
    /* fa1 E: the recorded doctor share of a line is for the manager and the accountant only */
    if ((a === 'get' || a === 'pdfFull') && req._role !== 'manager' && req._role !== 'accountant' && out.data && out.data.arc && Array.isArray(out.data.arc.lines)) out.data.arc.lines.forEach(l => { if (l) delete l.sh; });
    if ((a === 'get' || a === 'pdfFull') && ['doctor', 'surgery', 'lab', 'inventory'].includes(req._role) && out.data && out.data.arc && out.data.arc.v6) { const A = out.data.arc; (A.lines || []).forEach(l => { delete l.price; delete l.amt; }); ['cost', 'net', 'dc', 'dd', 'disc', 'imp', 'vt', 'rem', 'settled'].forEach(k => delete A[k]); return out; }
    if (!['payAdd', 'paySet', 'refundPay', 'settleDone', 'fx4Refund', 'fx4RefundCancel'].includes(a)) return out;
    let id = String(req.id || req.plan || '');
    if (a === 'paySet' && req.pid) { const p = await db.prepare('SELECT plan FROM pays WHERE id=?').bind(String(req.pid)).first(); id = p ? p.plan : ''; }
    if (a === 'refundPay' && !id && req.rid) { const r = await db.prepare('SELECT plan FROM refunds WHERE id=?').bind(String(req.rid)).first(); id = r ? r.plan : ''; }
    if (id && id.startsWith('arc-')) await arc6Sync(db, id);
  } catch (e) { console.error('arc6After', e && e.message); }
  return out;
}
/* arc6After layer 1 (was finance/reception-money-requests.js) */
async function arc6After(out, req, env) {
  const r = await arc6After__0.apply(this, arguments);
  try { if (r && r.ok && req && req.action === 'finChqoList' && Array.isArray(r.in)) r.in = rcmMerge(r.in, x => x.grp || ''); } catch (e) { console.error('rcm1 chq list', e && e.message); }
  return r; }
Object.assign(STAFF_ACTIONS, { arc6Meta: 1 }); Object.assign(ACC_ACTIONS, { arc6Meta: 1, fxArc: 1 }); Object.assign(SURG_ACTIONS, { arc6Meta: 1 }); Object.assign(DOC_ACTIONS, { arc6Meta: 1 }); Object.assign(MGR_ACTIONS, { arc6Meta: 1 });

