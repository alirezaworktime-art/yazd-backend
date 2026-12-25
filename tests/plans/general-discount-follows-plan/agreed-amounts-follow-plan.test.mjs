// agreed-amounts-follow-plan.test.mjs (the page's own count + server, no browser): 1. a plan whose brand is chosen later, with a general discount in toman: each brand column is counted
// with the split the plan is recorded with once that brand is chosen; 2. a percent discount on a complete plan that becomes «فقط پایه ایمپلنت» at reception: the stored shares, which the
// invoices read, are those of the plan now; 3. a plan reception put on «نقدی کامل», agreed again with instalments: the terms kept for the way back are gone.
// Run: WORKER=<bundle> node agreed-amounts-follow-plan.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, OLD = REC.queueAdd[0].req.id;
const plan = (pay, more) => d => { d.brand = 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = ['UR6', 'UR5']; if (more) more(d); d.pay = Object.assign({ opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000', gdw: 'c' }, pay);
  const g = w.run(d => calcPlanTotals(getPlanView(fromDoc('x', d), 1)).gd, d); if (g) Object.assign(d.pay, { gdAmt: String(g.d), gdS: String(g.dS), gdP: String(g.dP) }) };
try {
  { const id = await w.file('بیمار برند بعداً', plan({ cs: '100', disc: '5', gdm: 'a', gdv: '5100000' }, d => { d.s.crw.sel = ['UL6'] }));
    const L = w.run((id, d) => { const c = Object.assign({}, d, { brand: 'ref' }), pv = getPlanView(fromDoc(id, c), 1), T = calcPlanTotals(pv);
      return ['ko', 'sw', 'it'].map(k => { const x = typeof brandColumnParts === 'function' ? brandColumnParts(pv, k, T) : { S: T.surg[k], P: T.pros }, r = getPlanView(fromDoc(id, Object.assign({}, c, { brand: k })), 1), t = calcPlanTotals(r); return { k, shown: [x.S, x.P, cashFor(pv, x.S, x.P)], recorded: [t.surg[k], t.pros, cashFor(r, t.surg[k], t.pros)] } }) }, id, w.row(id).d);
    ok(L.length === 3 && L.every(x => JSON.stringify(x.shown) === JSON.stringify(x.recorded)), 'brand not chosen: every brand column is what the plan is recorded with', L) }
  { const id = await w.file('بیمار بدون روکش', plan({ gdm: 'p', gdv: '10' })); h.sql(`update plans set nid='0010000211' where id='${id}'`); const r = w.row(id);
    const x = w.run((id, d) => { const d1 = JSON.parse(JSON.stringify(d)); d1.h.iOnly = 1; const a = fromDoc(id, d), b = fromDoc(id, d1), G = r => { const g = calcPlanTotals(getPlanView(r, 1)).gd; return { d: g.d, dS: g.dS, dP: g.dP } }; return { was: { S: getSurgeryPartTotal(a), P: getProsthesisPartTotal(a) }, parts: { S: getSurgeryPartTotal(b), P: getProsthesisPartTotal(b) }, total: planTotal(b), wasGd: G(a), gd: G(b), exact: 2, healUnits: 1 } }, id, r.d);
    await h.must('staff', 'queueUpdate', { id, patient: Object.assign({}, r.d.h, { name: r.name, nid: '0010000211', phone: r.d.h.phone || '09120000000', iOnly: 1, pOnly: 0, oOnly: 0 }), type: x }); const p = w.row(id).d.pay;
    ok(w.row(id).total === x.total && Number(p.gdAmt) === x.gd.d && Number(p.gdS) === x.gd.dS && Number(p.gdP) === 0, 'implants only: ten percent of the surgery part is stored, nothing for crowns', { stored: [p.gdAmt, p.gdS, p.gdP], page: x.gd }) }
  { const nm = 'بیمار اقساط دوباره', id = await w.file(nm, plan({ disc: '5' })), n = w.run((id, d) => { const r = fromDoc(id, d); return calcPlanPartTotals(copyPlanWithPayment(r, buildFullCashPayment(r))) }, id, w.row(id).d);
    await h.must('staff', 'm50PayMode', { id, mode: 'cash', total: n.total, parts: { S: n.S, P: n.P }, exact: 2, by: 'پذیرش' }); const cur = w.row(id).d; ok(!!cur.pay.m50o, 'reception\'s «نقدی کامل» keeps the consultant\'s terms', cur.pay);
    const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; q.record.data = JSON.parse(JSON.stringify(cur)); Object.assign(q.record.data.pay, { mode: 'inst', cs: '50', cp: '50', n1: '3', n3: '3' });
    Object.assign(q.record, { exact: 2, healUnits: 1, total: w.run((id, d) => planTotal(fromDoc(id, d)), id, q.record.data) }); q.record.data._v = cur.updatedAt; q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5 + 5000).toISOString(); q.next = ''; q.sendId = uuid(); await h.must('consultant', 'confirm', q);
    ok(!w.row(id).d.pay.m50o, 'agreed again with instalments: nothing is kept to go back to', w.row(id).d.pay.m50o) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
