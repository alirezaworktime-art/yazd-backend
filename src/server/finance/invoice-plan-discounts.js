/* the consultant's general discount, the cash discount and the surgical guide as they enter an invoice */
/* audit2 money R2 (#11): the consultant's global discount an invoice holds — the recorded gdT (capped by the invoice's own discount); an older invoice
   without it: «خودکار» = its whole discount less the cash discount in it, otherwise only a note in exactly the format pk1 writes (null = not known) */
function getInvoiceGlobalDiscount(v) { if (!v) return null; if (v.cr) return Number(v.gdT) || 0; /* of a correction in the closed period: + or - */ const D = (Number(v.discC) || 0) + (Number(v.discD) || 0);
  if (v.gdT !== null && v.gdT !== undefined && v.gdT !== '') return Math.max(0, Math.min(D, Number(v.gdT) || 0));
  if (v.by === 'خودکار') return Math.max(0, D - getInvoiceCashDiscount(v));
  const n = String(v.note || ''), i = n.lastIndexOf(GLOBAL_DISCOUNT_LABEL); if (i < 0) return null; const m = /^(?: \((.*)\))?: (\d+)(?= · |$)/.exec(n.slice(i + GLOBAL_DISCOUNT_LABEL.length));
  return m ? Math.max(0, Math.min(D, Number(m[2]))) : null; }
/* td2 #8: the cash discount of a plan for its automatic invoices — {pct, cap, pay}: pay = the plan's terms (roundCashDiscount); after the surgery day reception's «نقد جراحی با تخفیف» (surg.m52d: its
   amount is the cap), else a plan whose terms give the page's cash discount (isCashDiscountActive: 100% cash of the surgery part, the consultant's or reception's
   «نقدی کامل»); the plan's own terms of option 3 never give one. null = none */
async function getPlanCashDiscountTerms(db, plan) { const o = await getRow(db, plan); if (!o) return null; const d = parseJsonOr(o.data, {}) || {}, sg = parseJsonOr(o.surg, {}) || {};
  if (sg.m52d && typeof sg.m52d === 'object') return { pct: Number(sg.m52d.pct) > 0 ? Number(sg.m52d.pct) : 5, cap: Number(sg.m52d.amt) || 0, pay: d.pay };
  if (isPartialCashOption(d)) return null;
  if (isCashDiscountActive(d, Number(o.total) || 0)) { const pct = getCashDiscountPercent(d.pay || {}); return pct > 0 ? { pct, cap: null, pay: d.pay } : null; }
  return null; }
/* the lines the discount given on the file (surg.m52d) is taken of: the surgery services and the «سایر خدمات» of its sessions, as the surgery cost of the file counts them;
   never the healing deposit */
const surgeryDiscountLines = (lines, CK) => lines.filter(l => l && (l.cat === 's' || isOtherServiceLine(l)) && !isHealingDepositLine(l, CK)).reduce((a, l) => a + (Number(l.amt) || 0), 0);
const CASH_DISCOUNT_NOTE_PATTERN = / ?· ?تخفیف نقدی [\d.]+٪: \d+|^تخفیف نقدی [\d.]+٪: \d+ ?·? ?/g;
/* the cash discount amount an invoice row holds (its cd), 0 = none */
const getInvoiceCashDiscount = v => { if (!v || !v.cd) return 0; const c = typeof v.cd === 'string' ? parseJsonOr(v.cd, null) : v.cd; return c && typeof c === 'object' ? (v.cr ? Number(c.a) || 0 : Math.max(0, Number(c.a) || 0)) : 0; };

/* ---- pk1 (owner request, 2026-11-09): the consultant's global discount goes into the day's automatic invoice (clinic / doctor / proportional share);
   the surgical guide (amount per jaw) becomes a service line on the first surgery day ---- */
const SURGICAL_GUIDE_SERVICE = 'سرجیکال گاید', GLOBAL_DISCOUNT_LABEL = 'تخفیف کلی مشاور', SURGERY_DISCOUNT_LABEL = 'تخفیف پارت جراحی' /* given by reception (general-discount-at-reception.js) */;
const withoutGlobalDiscountNote = note => [GLOBAL_DISCOUNT_LABEL, SURGERY_DISCOUNT_LABEL].reduce((s, l) => s.replace(new RegExp(' · ' + l + '[^·]*'), ''), String(note || '')).trim();
const parseDiscountOrGuideAmount = v => { const n = Math.round(Number(String(v == null ? '' : v).replace(/[^\d.]/g, ''))); return Number.isFinite(n) && n > 0 && n <= 1e13 ? n : 0; };
const readGlobalDiscount = d => { const p = (d && d.pay) || {}; const amt = parseDiscountOrGuideAmount(p.gdAmt); if (!amt) return null; return { amt, w: ['c', 'd', 't'].includes(p.gdw) ? p.gdw : 'c', s: Number(p.gds) === 1 /* of the surgery part only (general-discount-at-reception.js) */, why: trimToLength(String(p.gdwhy || '').trim(), 200) }; };
const readSurgicalGuide = d => { const p = (d && d.pay) || {}; const j = ['U', 'L', 'B'].includes(p.sgdj) ? p.sgdj : ''; const a = parseDiscountOrGuideAmount(p.sgda); if (!j || !a) return null; const n = j === 'B' ? 2 : 1; return { n, a, amt: n * a, j }; };
/* reception's discount on the surgery part over the surgery days of the file: the doctors' discount by the shares of each day, the clinic's by its amount, «کل» the same percent of every share.
   It is worked out of the works of all the days, never of what an invoice holds, so every day comes to its own part whatever the order. What a person's invoice holds stays there and
   counts first. me: the day being built, { day, total, fee } of its surgery lines → { day: { dC, dD } } */
const sumSurgeryLines = (lines, CK) => { const L = lines.filter(l => surgeryDiscountLines([l], CK) > 0), total = surgeryDiscountLines(L, CK); return { total, fee: Math.min(total, L.reduce((a, l) => a + (Number(l.fee) || 0), 0)) }; };
async function splitSurgeryDiscount(db, plan, g, me) {
  const CK = await clinicIncomeKeys(db, plan), D = {}; let hand = 0;
  for (const v of (await db.prepare("SELECT day, by, note, lines, discC, discD, gdT, cd, cr FROM fin_inv WHERE plan=? AND st='ok' ORDER BY CASE WHEN cr IS NULL THEN 0 ELSE 1 END, no").bind(plan).all()).results) {
    const c = v.cr ? parseJsonOr(v.cr, null) : null; if (!c && v.by !== 'خودکار') { hand += getInvoiceGlobalDiscount(v) || 0; continue; }
    const s = c ? c.now || {} : v; D[c ? c.day : v.day] = sumSurgeryLines(Array.isArray(s.lines) ? s.lines : parseJsonOr(s.lines, []) || [], CK); }
  if (me) D[me.day] = me; const K = Object.keys(D).sort(), T = K.reduce((a, k) => a + D[k].total, 0), F = K.reduce((a, k) => a + D[k].fee, 0), R = Math.min(T, Math.max(0, g.amt - hand)), out = {};
  const d = g.w === 'c' || !(T > 0) ? 0 : g.w === 'd' ? Math.min(F, R) : Math.min(F, Math.round(R * F / T));
  /* running sums, rounded down: a part is never more than its day has, and the parts add up exactly */
  const share = (x, w, k) => { const W = K.map(w), sum = W.reduce((a, v) => a + v, 0); let run = 0, given = 0; K.forEach((day, i) => { run += W[i]; const to = sum > 0 ? (run === sum ? x : Math.floor(x * run / sum)) : 0; (out[day] ||= {})[k] = to - given; given = to; }); };
  share(d, k => D[k].fee, 'dD'); share(R - d, k => D[k].total - (g.w === 'c' ? 0 : D[k].fee), 'dC'); return out; }
/* what the live invoices of a file hold of its general discount, the differences posted for closed days too (null: the file has none) */
async function readHeldGeneralDiscount(db, plan) {
  const o = await getRow(db, plan), g = o && readGlobalDiscount(parseJsonOr(o.data, {}) || {}); if (!g) return null;
  const V = (await db.prepare("SELECT day, by, note, discC, discD, gdT, cd, cr FROM fin_inv WHERE plan=? AND st='ok' ORDER BY day, no").bind(plan).all()).results;
  return { g, amt: g.amt, V, held: V.reduce((a, v) => a + (getInvoiceGlobalDiscount(v) || 0), 0) }; }
/* the works of a day became less and its invoice let go of a part of the general discount (before: readHeldGeneralDiscount before the change): the other days of the file take it at
   once — an open day with its invoice built again (rebuildOpenDayForDiscount), a closed one with a difference of today. → the text for the person, '' when nothing was let go */
async function moveGeneralDiscount(db, plan, before, day, by, role) {
  const T = []; let G = before && await readHeldGeneralDiscount(db, plan); if (G && G.g.s) return await moveSurgeryDiscount(db, plan, G, day, by, role); if (!G || G.held >= before.held) return '';
  const days = [...new Set(G.V.map(v => v.cr ? (parseJsonOr(v.cr, {}) || {}).day : v.by === 'خودکار' ? v.day : ''))].filter(d => d && d !== day).sort();
  for (const d of days) { if (G.held >= G.amt) break;
    if (!await isDayInClosedPeriod(db, d)) T.push(await rebuildOpenDayForDiscount(db, plan, d, by, role));
    else { const B = await readBooksBeforeCorrection(db, plan, d), P = B.was && await postCorrectionDifference(db, plan, B, B.was, 0, by, role); T.push(P && P.warn); }
    G = await readHeldGeneralDiscount(db, plan); }
  return T.filter(Boolean).join(' '); }
/* the same for reception's discount on the surgery part: every other day whose part is another now (splitSurgeryDiscount) */
async function moveSurgeryDiscount(db, plan, G, day, by, role) {
  const T = [], want = await splitSurgeryDiscount(db, plan, G.g), held = {};
  for (const v of G.V) { const c = v.cr ? parseJsonOr(v.cr, {}) || {} : null; if (!c && v.by !== 'خودکار') continue; const h = held[c ? c.day : v.day] ||= { all: 0, dD: 0 }; h.all += getInvoiceGlobalDiscount(v) || 0; h.dD += Number(v.discD) || 0; }
  for (const d of Object.keys(want).sort()) { const h = held[d] || { all: 0, dD: 0 }; if (d === day || (h.all === want[d].dC + want[d].dD && h.dD === want[d].dD)) continue;
    if (!await isDayInClosedPeriod(db, d)) T.push(await rebuildOpenDayForDiscount(db, plan, d, by, role));
    else { const B = await readBooksBeforeCorrection(db, plan, d), P = B.was && (B.disc = 1) && await postCorrectionDifference(db, plan, B, B.was, 0, by, role); T.push(P && P.warn); } }
  return T.filter(Boolean).join(' '); }
async function findOrCreateSurgicalGuideService(db) {
  let s = await db.prepare('SELECT id FROM fin_svc WHERE name=?').bind(SURGICAL_GUIDE_SERVICE).first();
  if (!s) { await db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind('svpk1sgd', SURGICAL_GUIDE_SERVICE, 's', 0, 'doctor', 990).run(); s = { id: 'svpk1sgd' }; }
  return s.id;
}
