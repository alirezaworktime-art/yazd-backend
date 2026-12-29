/* the treatment lines of a paper file: cost by the tariffs, discounts, uncovering count per session */
const parseTariffCost = v => Math.max(0, Math.min(1e12, parseInt(String(v == null ? '' : v).replace(/[^\d]/g, ''), 10) || 0));

/* ---- paper (archive) files: treatment lines (own date, doctor, count/teeth, tariff, suture), levels 1/2/3, discount
   (clinic + doctor share), past payments with ids kept, «حساب تسویه است» / «مانده‌ی بدهی طبق پرونده», paper file number apart from the
   shared counter, duplicate warnings, payment method (cash / card-to-card / POS / cheque) in pays.meth ---- */
const PAPER_TREATMENT_KINDS = { ext: 1, imp: 1, gbr1: 1, gbr2: 1, gbr3: 1, sino1: 1, sino2: 1, sinc1: 1, sinc2: 1, alv1: 1, alv2: 1, alv3: 1, pon: 1, hard1: 1, hard2: 1, hard3: 1,
  tn1: 1, tn2: 1, tn3: 1, sub: 1, aox: 1, vip: 1, ram: 1, ovd: 1, unc: 1, crw: 1, fgg: 1, tmp: 1, cbct: 1, anes: 1, heal: 1, oth: 1, sgd: 1, ext2: 1, ext3: 1, gbr4: 1, reimp: 1, pros: 1, heal2: 1, ifail: 1, esx: 1, dnt: 1 };
const PAPER_MAIN_SURGERY_KINDS = { imp: 1, aox: 1, ovd: 1, sub: 1, reimp: 1 };
const PAPER_PAYMENT_METHODS = { cash: 'نقد', xfer: 'کارت به کارت', pos: 'کارتخوان', chq: 'چک' };
const PAPER_WAITING_STAGES = { unc: ['uncover', 3], imprw: ['impr', 3], sut: ['suture', 0], impw: ['book', 0] }; /* arc9 */ /* waiting stage → task kind, default months after the last treatment (suture: 14 days) */
const parsePaperFileAmount = v => Math.max(0, Math.min(1e12, parseInt(toTrimmedEnglishDigits(v == null ? '' : v).replace(/[^\d]/g, ''), 10) || 0));
const getImplantBrandGroup = b => { b = String(b || ''); return /root|روت/i.test(b) ? 'rt' : /jd/i.test(b) ? 'it' : /avita|اویتا|آویتا/i.test(b) ? 'ir' : /stra?uman|اشترومن|استرومن/i.test(b) ? 'sw' : b ? 'ko' : ''; };
/* an implant of a brand that belongs to an added group: its group and the surgery service of the group are kept with the line (g, sv). A tooth already recorded with the same brand stays as it was
   recorded, whatever the brand's group is now */
function setPaperFixtureGroups(lines, sent, old, s) {
  const O = Object.fromEntries((Array.isArray(old) ? old : []).filter(l => l && l.id).map(l => [l.id, l.imp || {}])), N = listBrandSurgeryServices(s);
  const ofBrand = b => { const g = [...new Set((s.catalog || []).filter(c => normalizeText(c.b) === normalizeText(b)).map(c => c.g))]; return g.length === 1 ? g[0] : ''; };
  lines.forEach((l, i) => Object.keys(l.imp || {}).forEach(t => { const m = l.imp[t], was = (O[l.id] || {})[t]; if (!m.b) return;
    if (was && normalizeText(was.b) === normalizeText(m.b)) { if (was.g) Object.assign(m, { g: was.g, sv: was.sv }); return; }
    const x = ((((sent || [])[i] || {}).imp || {})[t] || {}).g, g = isAddedGroupKey(x) && N[x] ? x : ofBrand(m.b); if (isAddedGroupKey(g) && N[g]) Object.assign(m, { g, sv: N[g] }); }));
}
const getLastPhoneDigits = v => String(v || '').replace(/[^\d]/g, '').slice(-10);
/* cleans the lines sent by the page. esx / dnt: the jaws U / L / B decide the count (JAW_CHOICES); an essix step keeps its jaw */
function cleanBasicPaperLines(L, td) {
  if (!Array.isArray(L)) return { err: 'فهرست درمان‌ها نامعتبر است.' };
  if (L.length > 300) return { err: 'تعداد درمان‌ها بیش از حد است (حداکثر ۳۰۰).' };
  const out = [], seen = {};
  for (const x of L) {
    if (!x || typeof x !== 'object' || !PAPER_TREATMENT_KINDS[x.k]) return { err: 'نوع درمان نامعتبر است.' };
    const nm = x.k === 'oth' ? trimToLength(x.txt, 120) : '';
    const lab = (x.k === 'oth' ? (nm || 'سایر') : x.k) + ': ';
    const day = isDay(x.day) ? x.day : ''; if (!day) return { err: lab + 'تاریخ را درست وارد کنید.', line: x.id };
    if (day > td) return { err: lab + 'تاریخ نمی‌تواند بعد از امروز باشد.', line: x.id };
    const doc = (x.k === 'pon' || x.k === 'unc') ? 'پزشک کلینیک' : trimToLength(x.doc, 80); /* arc10 */ if (!doc) return { err: lab + 'پزشک را انتخاب کنید (اگر معلوم نیست «پزشک کلینیک»).', line: x.id };
    if (x.k === 'oth' && !nm) return { err: 'نام درمان «سایر» را بنویسید.', line: x.id };
    { const e13 = checkPaperProsthesisStep(x); if (e13) return { err: e13, line: x.id }; } /* arc13 */
    const teeth = [...new Set((Array.isArray(x.teeth) ? x.teeth : []).map(String).filter(k => /^(UR|UL|LL|LR)[1-8]$/.test(k)))].slice(0, 32);
    let n = Math.max(0, Math.min(999, parseInt(toTrimmedEnglishDigits(x.n), 10) || 0)); const scan = x.k === 'sgd' ? (['U', 'L', 'B'].includes(x.scan) ? x.scan : 'U') : ''; if (x.k === 'sgd') n = scan === 'B' ? 2 : 1; else if (x.k === 'pros') n = 1; else if (teeth.length) n = teeth.length; /* teeth decide the count; a guide counts jaws (arc9) */
    if (!n) return { err: lab + 'تعداد یا دندان‌ها را وارد کنید.', line: x.id };
    const price = isFreeRedoStep(x) ? 0 : parsePaperFileAmount(x.price), id = /^[\w-]{4,40}$/.test(String(x.id || '')) && !seen[x.id] ? String(x.id) : 'l' + uuid().slice(0, 12); seen[id] = 1;
    const imp = {}; if ((x.k === 'imp' || x.k === 'sub' || x.k === 'reimp') && x.imp && typeof x.imp === 'object') teeth.forEach(t => { const m = x.imp[t]; if (m && typeof m === 'object') imp[t] = { b: trimToLength(m.b, 60), d: trimToLength(toTrimmedEnglishDigits(m.d), 8), l: trimToLength(toTrimmedEnglishDigits(m.l), 8) }; });
    out.push(Object.assign({ id, k: x.k, day, doc, teeth, n, price, amt: n * price, sut: ['no', 'abs', 'non'].includes(x.sut) ? x.sut : '', ds: cleanLineDiscount(x.ds), txt: nm, note: trimToLength(x.note, 200), imp }, scan ? { scan } : {}, getPaperLineExtras(x)));
  }
  const r = { lines: out };
  try { if (r && Array.isArray(r.lines) && Array.isArray(L) && r.lines.length === L.length) r.lines.forEach((o, i) => { const x = L[i] || {};
    if (o.k === 'esx' || o.k === 'dnt') { o.scan = JAW_CHOICES.includes(x.scan) ? x.scan : 'U'; o.n = o.scan === 'B' ? 2 : 1; o.amt = o.n * o.price; o.teeth = []; }
    else if (o.k === 'pros' && o.ty === 'essix' && JAW_CHOICES.includes(x.scan)) o.scan = x.scan; }); } catch (e) { console.error('m43d lines', e && e.message); }
  return r;
}
function calculatePaperDiscount(dq, cost) {
  const one = p => { p = p && typeof p === 'object' ? p : {}; const m = p.m === 'p' ? 'p' : 'a'; if (m === 'p') { const v = Math.max(0, Math.min(100, Number(toTrimmedEnglishDigits(p.v).replace(/[^\d.]/g, '')) || 0)); return { m, v, amt: Math.round(cost * v / 100) }; } const v = parsePaperFileAmount(p.v); return { m, v, amt: v }; };
  const c = one(dq && dq.c), d = one(dq && dq.d);
  if (c.amt + d.amt > cost) return { err: 'جمع تخفیف (' + (c.amt + d.amt) + ') از هزینه‌ی کل (' + cost + ') بیشتر است.' };
  return { disc: { c: { m: c.m, v: c.v }, d: { m: d.m, v: d.v } }, dc: c.amt, dd: d.amt };
}

/* paper files: the discount of each treatment line (ds), and «بیمار در انتظار چه مرحله‌ای است» on edit: a changed stage updates plans.pros and the follow-up task */
function cleanLineDiscount(x) {
  if (!x || typeof x !== 'object') return undefined; const one = p => { p = p && typeof p === 'object' ? p : {}; const v = Math.max(0, Number(toTrimmedEnglishDigits(String(p.v == null ? '' : p.v))) || 0); return { m: p.m === 'p' ? 'p' : 'a', v: p.m === 'p' ? Math.min(100, v) : Math.round(v) }; };
  const o = { c: one(x.c), d: one(x.d), t: one(x.t) }; return o.c.v || o.d.v || o.t.v ? o : undefined;
}

/* ---- arc9: paper files — surgical guide line (per jaw), «waiting for the implant surgery» stage → reception booking queue, file-wide clinic discount kept for display ---- */
const cleanFileWideDiscount = g => { if (!g || typeof g !== 'object') return null; const m = g.m === 'p' ? 'p' : 'a'; const v = m === 'p' ? Math.max(0, Math.min(100, Number(toTrimmedEnglishDigits(g.v).replace(/[^\d.]/g, '')) || 0)) : parsePaperFileAmount(g.v); return v ? { m, v } : null; };

/* paper files: All on X / overdenture lines keep their bases (teeth + brand/size per base) and the overdenture counts jaws; the file kind «کامل / فقط ایمپلنت / فقط پروتز»
   (data.arc.only, data.h.iOnly / pOnly) follows the rules of the main form */
const MULTI_BASE_KINDS = { aox: 1, ovd: 1 };
const KINDS_BARRED_IMPLANT_ONLY = { pros: 1, crw: 1, tmp: 1, esx: 1, dnt: 1 };
const KINDS_BARRED_PROSTHESIS_ONLY = { ext: 1, ext2: 1, ext3: 1, imp: 1, gbr1: 1, gbr2: 1, gbr3: 1, gbr4: 1, sino1: 1, sino2: 1, sinc1: 1, sinc2: 1, alv1: 1, alv2: 1, alv3: 1, hard1: 1, hard2: 1, hard3: 1, tn1: 1, tn2: 1, tn3: 1, sgd: 1, sub: 1, vip: 1, ram: 1, unc: 1, fgg: 1, reimp: 1 };
/* the treatment lines of a paper file. «ifail» (failed implant) is free, has no ds / sut, and keeps the months until the re-implant (rm) */
function cleanPaperLines(L,td) {
  const r = cleanBasicPaperLines(L, td); if (r && !r.err && Array.isArray(L)) r.lines.forEach((o, i) => { const x = L[i]; if (!x) return;
    /* «فیل اولیه»: the flag per tooth; the failed implants of a session can carry their own tariff (fp) */
    if ((o.k === 'imp' || o.k === 'sub' || o.k === 'reimp') && x.imp && typeof x.imp === 'object') { let nf = 0; o.teeth.forEach(t => { const m = x.imp[t]; if (m && m.f && o.imp[t]) { o.imp[t].f = 1; nf++; } });
      if (nf && x.fp !== undefined && x.fp !== null && x.fp !== '') { o.fp = parsePaperFileAmount(x.fp); o.amt = (o.n - nf) * o.price + nf * o.fp; } }
    if (!MULTI_BASE_KINDS[o.k]) return;
    if (x.imp && typeof x.imp === 'object') o.imp = Object.fromEntries(o.teeth.map(t => { const m = x.imp[t]; return m && typeof m === 'object' ? [t, Object.assign({ b: trimToLength(m.b, 60), d: trimToLength(toTrimmedEnglishDigits(m.d), 8), l: trimToLength(toTrimmedEnglishDigits(m.l), 8) }, m.f ? { f: 1 } : {})] : null; }).filter(Boolean));
    if (o.k === 'ovd' && o.teeth.length) { const j = new Set(o.teeth.map(t => t.slice(0, 1))).size || 1; o.n = j; o.amt = o.n * o.price; } });
  try { if (r && Array.isArray(r.lines) && Array.isArray(L)) r.lines.forEach((o, i) => { if (o.k !== 'ifail') return; const x = L[i] || {}; o.price = 0; o.amt = 0; delete o.ds; delete o.sut; const m = parseInt(toTrimmedEnglishDigits(x.rm == null ? '' : x.rm), 10); if (m >= 1 && m <= 24) o.rm = m; }); } catch (e) { console.error('m29 lines', e && e.message); }
  return r;
}
