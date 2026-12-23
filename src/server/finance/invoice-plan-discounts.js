/* audit2 money R2 (#11): the consultant's global discount an invoice holds — the recorded gdT (capped by the invoice's own discount); an older invoice
   without it: «خودکار» = its whole discount, otherwise only a note in exactly the format pk1 writes (null = not known) */
function getInvoiceGlobalDiscount(v) { if (!v) return null; const D = (Number(v.discC) || 0) + (Number(v.discD) || 0);
  if (v.gdT !== null && v.gdT !== undefined && v.gdT !== '') return Math.max(0, Math.min(D, Number(v.gdT) || 0));
  if (v.by === 'خودکار') return D;
  const n = String(v.note || ''), i = n.lastIndexOf(GLOBAL_DISCOUNT_LABEL); if (i < 0) return null; const m = /^(?: \((.*)\))?: (\d+)(?= · |$)/.exec(n.slice(i + GLOBAL_DISCOUNT_LABEL.length));
  return m ? Math.max(0, Math.min(D, Number(m[2]))) : null; }
/* td2 #8: the cash discount of a plan for its automatic invoices — {pct, cap}: after the surgery day reception's «نقد جراحی با تخفیف» (surg.m52d: its
   amount is the cap), else a plan whose terms give the page's cash discount (isCashDiscountActive: 100% cash of the surgery part, the consultant's or reception's
   «نقدی کامل»); option 3 never has one. null = none */
async function getPlanCashDiscountTerms(db, plan) { const o = await getRow(db, plan); if (!o) return null; const d = parseJsonOr(o.data, {}) || {}, sg = parseJsonOr(o.surg, {}) || {};
  if (isPartialCashOption(d)) return null;
  if (sg.m52d && typeof sg.m52d === 'object' && Number(sg.m52d.amt) > 0) return { pct: Number(sg.m52d.pct) > 0 ? Number(sg.m52d.pct) : 5, cap: Number(sg.m52d.amt) };
  if (isCashDiscountActive(d, Number(o.total) || 0)) { const pct = getCashDiscountPercent(d.pay || {}); return pct > 0 ? { pct, cap: null } : null; }
  return null; }
const CASH_DISCOUNT_NOTE_PATTERN = / ?· ?تخفیف نقدی [\d.]+٪: \d+|^تخفیف نقدی [\d.]+٪: \d+ ?·? ?/g;
/* the cash discount amount an invoice row holds (its cd), 0 = none */
const getInvoiceCashDiscount = v => { if (!v || !v.cd) return 0; const c = typeof v.cd === 'string' ? parseJsonOr(v.cd, null) : v.cd; return c && typeof c === 'object' ? Math.max(0, Number(c.a) || 0) : 0; };

/* ---- pk1 (owner request, 2026-11-09): the consultant's global discount goes into the day's automatic invoice (clinic / doctor / proportional share);
   the surgical guide (amount per jaw) becomes a service line on the first surgery day ---- */
const SURGICAL_GUIDE_SERVICE = 'سرجیکال گاید', GLOBAL_DISCOUNT_LABEL = 'تخفیف کلی مشاور';
const parseDiscountOrGuideAmount = v => { const n = Math.round(Number(String(v == null ? '' : v).replace(/[^\d.]/g, ''))); return Number.isFinite(n) && n > 0 && n <= 1e13 ? n : 0; };
const readGlobalDiscount = d => { const p = (d && d.pay) || {}; const amt = parseDiscountOrGuideAmount(p.gdAmt); if (!amt) return null; return { amt, w: ['c', 'd', 't'].includes(p.gdw) ? p.gdw : 'c', why: trimToLength(String(p.gdwhy || '').trim(), 200) }; };
const readSurgicalGuide = d => { const p = (d && d.pay) || {}; const j = ['U', 'L', 'B'].includes(p.sgdj) ? p.sgdj : ''; const a = parseDiscountOrGuideAmount(p.sgda); if (!j || !a) return null; const n = j === 'B' ? 2 : 1; return { n, a, amt: n * a, j }; };
async function findOrCreateSurgicalGuideService(db) {
  let s = await db.prepare('SELECT id FROM fin_svc WHERE name=?').bind(SURGICAL_GUIDE_SERVICE).first();
  if (!s) { await db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind('svpk1sgd', SURGICAL_GUIDE_SERVICE, 's', 0, 'doctor', 990).run(); s = { id: 'svpk1sgd' }; }
  return s.id;
}
/* the guide: one line on the day of the first surgery session (qty = jaws, price per jaw as typed by the consultant) */
/* this is the pk1 part of the single suggestInvoice definition (surgery/024) */
/* the discount: on the automatic invoice(s) of the plan, what is still left of the consultant's amount — clinic share, doctor share (capped by the doctors' fees), or split in proportion */
/* this is the pk1 part of the single saveInvoice definition (finance/044) */
