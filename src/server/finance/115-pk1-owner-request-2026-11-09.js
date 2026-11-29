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
{ const _f = finSuggest; finSuggest = async function (db, req) {
  const r = await _f.apply(this, arguments); if (!r || r.ok === false) return r;
  try { const o = await getRow(db, req.id); if (!o) return r; const d = parse(o.data, {}) || {}, sg = parse(o.surg, {}) || {}, g = pk1Sgd(d);
    if (!g) return r; const day = isDay(req.day) ? req.day : tehranDay(), first = (sg.sessions || [])[0]; if (!first || tehranDay(first.at) !== day) return r;
    const id = await pk1SgdSvc(db); if ((r.lines || []).some(l => l.svc === id)) return r;
    const s = await settings(db), pe = (await db.prepare('SELECT id, name FROM fin_payee WHERE active=1').all()).results, nm = normN(first.by || s.surgeon || (d.h || {}).doc || ''), who = pe.find(p => normN(p.name) === nm) || pe.find(p => nm && nm.length > 3 && (normN(p.name).includes(nm) || nm.includes(normN(p.name)))) || null;
    r.lines = (r.lines || []).concat([{ svc: id, name: PK1_SVC, qty: g.n, price: g.a, payee: who ? who.id : '', why: 'گاید جراحی — ' + ({ U: 'فک بالا', L: 'فک پایین', B: 'هر دو فک' })[g.j] + ' (مبلغ مشاور)' }]);
  } catch (e) { console.error('pk1 finSuggest', e && e.message); }
  return r; }; }
/* the discount: on the automatic invoice(s) of the plan, what is still left of the consultant's amount — clinic share, doctor share (capped by the doctors' fees), or split in proportion */
/* this is the pk1 part of the single finInvSave definition (finance/044) */

