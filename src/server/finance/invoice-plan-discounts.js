/* audit2 money R2 (#11): the consultant's global discount an invoice holds — the recorded gdT (capped by the invoice's own discount); an older invoice
   without it: «خودکار» = its whole discount, otherwise only a note in exactly the format pk1 writes (null = not known) */
function pk1T(v) { if (!v) return null; const D = (Number(v.discC) || 0) + (Number(v.discD) || 0);
  if (v.gdT !== null && v.gdT !== undefined && v.gdT !== '') return Math.max(0, Math.min(D, Number(v.gdT) || 0));
  if (v.by === 'خودکار') return D;
  const n = String(v.note || ''), i = n.lastIndexOf(PK1_TAG); if (i < 0) return null; const m = /^(?: \((.*)\))?: (\d+)(?= · |$)/.exec(n.slice(i + PK1_TAG.length));
  return m ? Math.max(0, Math.min(D, Number(m[2]))) : null; }
/* td2 #8: the cash discount of a plan for its automatic invoices — {pct, cap}: after the surgery day reception's «نقد جراحی با تخفیف» (surg.m52d: its
   amount is the cap), else a plan whose terms give the page's cash discount (j1DiscOn: 100% cash of the surgery part, the consultant's or reception's
   «نقدی کامل»); option 3 never has one. null = none */
async function td2CdPlan(db, plan) { const o = await getRow(db, plan); if (!o) return null; const d = parse(o.data, {}) || {}, sg = parse(o.surg, {}) || {};
  if (pl10Opt3(d)) return null;
  if (sg.m52d && typeof sg.m52d === 'object' && Number(sg.m52d.amt) > 0) return { pct: Number(sg.m52d.pct) > 0 ? Number(sg.m52d.pct) : 5, cap: Number(sg.m52d.amt) };
  if (j1DiscOn(d, Number(o.total) || 0)) { const pct = j1Pct(d.pay || {}); return pct > 0 ? { pct, cap: null } : null; }
  return null; }
const TD2_CDRE = / ?· ?تخفیف نقدی [\d.]+٪: \d+|^تخفیف نقدی [\d.]+٪: \d+ ?·? ?/g;
/* the cash discount amount an invoice row holds (its cd), 0 = none */
const td2CdA = v => { if (!v || !v.cd) return 0; const c = typeof v.cd === 'string' ? parse(v.cd, null) : v.cd; return c && typeof c === 'object' ? Math.max(0, Number(c.a) || 0) : 0; };

/* ---- pk1 (owner request, 2026-11-09): the consultant's global discount goes into the day's automatic invoice (clinic / doctor / proportional share);
   the surgical guide (amount per jaw) becomes a service line on the first surgery day ---- */
const PK1_SVC = 'سرجیکال گاید', PK1_TAG = 'تخفیف کلی مشاور';
const pk1Num = v => { const n = Math.round(Number(String(v == null ? '' : v).replace(/[^\d.]/g, ''))); return Number.isFinite(n) && n > 0 && n <= 1e13 ? n : 0; };
const pk1Gd = d => { const p = (d && d.pay) || {}; const amt = pk1Num(p.gdAmt); if (!amt) return null; return { amt, w: ['c', 'd', 't'].includes(p.gdw) ? p.gdw : 'c', why: tcut(String(p.gdwhy || '').trim(), 200) }; };
const pk1Sgd = d => { const p = (d && d.pay) || {}; const j = ['U', 'L', 'B'].includes(p.sgdj) ? p.sgdj : ''; const a = pk1Num(p.sgda); if (!j || !a) return null; const n = j === 'B' ? 2 : 1; return { n, a, amt: n * a, j }; };
async function pk1SgdSvc(db) {
  let s = await db.prepare('SELECT id FROM fin_svc WHERE name=?').bind(PK1_SVC).first();
  if (!s) { await db.prepare('INSERT OR IGNORE INTO fin_svc (id,name,cat,price,rule,ord,active) VALUES (?,?,?,?,?,?,1)').bind('svpk1sgd', PK1_SVC, 's', 0, 'doctor', 990).run(); s = { id: 'svpk1sgd' }; }
  return s.id;
}
/* the guide: one line on the day of the first surgery session (qty = jaws, price per jaw as typed by the consultant) */
/* this is the pk1 part of the single finSuggest definition (surgery/024) */
/* the discount: on the automatic invoice(s) of the plan, what is still left of the consultant's amount — clinic share, doctor share (capped by the doctors' fees), or split in proportion */
/* this is the pk1 part of the single finInvSave definition (finance/044) */
