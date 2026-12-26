// new-agreement-after-surgery.test.mjs (the page's own count + server): the consultant agrees the plan again after a surgery of two days, with another general discount: the automatic
// invoices and the ledger follow at once, so they stay the surgery part of what the patient owes. With the period of those days closed, their invoices stay as they are and the
// difference is dated today. A plan of implants only that becomes complete after the surgery gives the crowns their share of the discount: it leaves the surgery invoice.
// Agreed again without a change of the discount: no invoice is touched. Run: WORKER=<bundle> node new-agreement-after-surgery.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, T = ['UR6', 'UR5'], OLD = REC.queueAdd[0].req.id;
const discount = (d, v) => { Object.assign(d.pay, { gdv: v, gdm: 'a', gdw: 'c', gdwhy: v ? 'آزمون' : '', gdAmt: '', gdS: '', gdP: '' }); const g = v && w.run(d => calcPlanTotals(getPlanView(fromDoc('x', d), 1)).gd, d); if (g) Object.assign(d.pay, { gdAmt: String(g.d), gdS: String(g.dS), gdP: String(g.dP) }) };
const plan = (v, iOnly) => d => { d.brand = 'ko'; d.h = Object.assign({}, d.h, iOnly ? { iOnly: 1 } : {}); d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000' }; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = T; discount(d, v) };
const totals = (id, d) => w.run((id, d) => { const r = fromDoc(id, d); return { total: planTotal(r), P: getProsthesisPartTotal(r), S: getSurgeryPartTotal(r), gd: calcPlanTotals(getPlanView(r, 1)).gd } }, id, d);
/* the consultant's form with another general discount, as the page counts it */
const again = async (id, nm, v) => { const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)), cur = w.row(id).d; delete q.action; q.record.data = JSON.parse(JSON.stringify(cur)); if (v !== null) discount(q.record.data, v);
  const t = totals(id, q.record.data); q.record.total = t.total; q.record.data.parts = { S: t.total - t.P, P: t.P }; q.record.data._v = cur.updatedAt; q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5 + 5000).toISOString(); q.next = ''; q.record.exact = 2; q.record.healUnits = 1; q.sendId = uuid(); return h.must('consultant', 'confirm', q) };
const invs = id => h.sql(`select no, day, net, total, gdT, cr from fin_inv where plan='${id}' and st='ok' order by day, no`), sum = (V, k) => V.reduce((a, v) => a + (Number(v[k]) || 0), 0);
const owed = id => Number(h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and l.acc='1106' and l.party='p:${id}' and d.src='inv'`)[0].b) || 0;
const agree = (id, t) => { const r = w.row(id), V = invs(id), S = r.total - totals(id, r.d).P; ok(sum(V, 'net') === S && owed(id) === S, t, { surgery: S, invoices: sum(V, 'net'), ledger: owed(id), V }); return V };
try {
  await h.call('accountant', 'finSync', {}); const nm = 'بیمار توافق دوباره', id = await w.file(nm, plan('')); let x = await w.record(id, { imp: { UR6: {} } }, false); await h.travel(1); await w.toSurgery(id);
  x = await w.record(id, { imp: { UR5: {} } }, true, { at: new Date(Date.now() + h.off() * 864e5).toISOString() }); ok(x.r.ok && w.row(id).sg.actual === w.row(id).total, 'surgery of two days, as planned', x.r); const V0 = agree(id, 'without a discount: the two invoices are the surgery part'), last = h.today();
  await again(id, nm, null); ok(JSON.stringify(invs(id)) === JSON.stringify(V0), 'agreed again as it was: no invoice is touched', invs(id));
  await again(id, nm, '5100000'); agree(id, 'agreed again with a discount of 5,100,000: the invoices follow at once');
  await again(id, nm, '40000000'); agree(id, 'a discount larger than the first day\'s work: both days take their share');
  await again(id, nm, '5100000'); agree(id, 'a smaller discount'); await again(id, nm, ''); agree(id, 'no discount any more: the invoices are whole again');
  await again(id, nm, '5100000'); const own = invs(id); await h.travel(1); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: last } }); const rec = V => JSON.stringify(V.filter(v => !v.cr).map(v => [v.no, v.day, v.net, v.gdT]));
  await again(id, nm, '7300000'); let V = agree(id, 'closed period: the difference of the new discount is in the books'); ok(rec(V) === rec(own) && V.some(v => v.cr && v.day === h.today()), 'the invoices of the closed days are as they were, the difference has today\'s date', V);
  await again(id, nm, ''); V = agree(id, 'closed period: the discount taken off again'); ok(rec(V) === rec(own), 'the invoices of the closed days are as they were', V);
  /* implants only → complete */
  { await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } }); const id = await w.file('بیمار روکش هم', plan('5100000', true)); x = await w.record(id, { imp: { UR6: {}, UR5: {} } }, true, { at: new Date(Date.now() + h.off() * 864e5).toISOString() }); ok(x.r.ok, 'implants only, surgery done', x.r); agree(id, 'the whole discount is on the surgery invoice');
    const r = w.row(id), d1 = JSON.parse(JSON.stringify(r.d)); d1.h.iOnly = 0; const a = totals(id, r.d), b = totals(id, d1), g = t => ({ d: t.gd.d, dS: t.gd.dS, dP: t.gd.dP }); h.sql(`update plans set nid='0010000211' where id='${id}'`);
    await h.must('staff', 'queueUpdate', { id, patient: Object.assign({}, r.d.h, { name: r.name, nid: '0010000211', phone: r.d.h.phone || '09120000000', pOnly: 0, iOnly: 0, oOnly: 0 }), type: { was: { S: a.S, P: a.P }, parts: { S: b.S, P: b.P }, total: b.total, wasGd: g(a), gd: g(b), exact: 1 } });
    ok(w.row(id).total === b.total, 'complete: the page\'s total', { t: w.row(id).total, b }); agree(id, 'the crowns\' share of the discount left the surgery invoice') }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
