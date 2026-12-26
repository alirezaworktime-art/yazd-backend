// type-change-twice-around-agreement.test.mjs (the page's own amounts + server): a surgery ended with more or fewer implants than planned; «فقط پایه ایمپلنت», the plan agreed again with other payment
// terms, back to «کامل», and «فقط پایه ایمپلنت» again. The crowns leave the file each time, whatever the order: the total is the implants done with the terms of now, all owed today.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/plans/type-change-after-surgery/type-change-twice-around-agreement.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { typeChange } from '../../harness/type-change.mjs'; import { uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const w = await surgeryPage(), { h, row } = w, T3 = ['UR6', 'UR5', 'UR4'], MORE = [...T3, 'LL6'], LESS = T3.slice(0, 2), OLD = REC.queueAdd[0].req.id, ON = { cs: '100', disc: '5' }, OFF = { cs: '40', disc: '' };
const discount = d => { for (const k of ['gdAmt', 'gdS', 'gdP']) d.pay[k] = ''; const g = w.run(d => calcPlanTotals(getPlanView(fromDoc('x', d), 1)).gd, d); if (g) Object.assign(d.pay, { gdAmt: String(g.d), gdS: String(g.dS), gdP: String(g.dP) }) };
/* 15,000,000 an implant with its uncovery, 10,500,000 its crown; three of each */
const file = (nm, terms) => w.file('بیمار ' + nm, d => { d.brand = 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = T3; d.s.crw.sel = T3; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { hlc: '0' }); d.pay = { exact: 1, unc: '500000', opt: '1', cp: '30', n1: '2', n3: '2', ...terms }; discount(d) });
const again = async (id, terms) => { const { d: cur } = row(id), nm = h.sql(`select name from plans where id='${id}'`)[0].name, q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; const d = q.record.data = JSON.parse(JSON.stringify(cur)); Object.assign(d.pay, terms); discount(d);
  const t = w.run((id, d) => { const r = fromDoc(id, d); return { total: planTotal(r), P: getProsthesisPartTotal(r), m: PLAN_TOTAL_MARK } }, id, d); q.record.total = t.total; Object.assign(q.record, t.m, { healUnits: 1 }); d.parts = { S: t.total - t.P, P: t.P }; d._v = cur.updatedAt; d.updatedAt = new Date(Date.now() + h.off() * 864e5 + 5000).toISOString(); q.next = ''; q.sendId = uuid(); return h.must('consultant', 'confirm', q) };
const work = K => ({ imp: Object.fromEntries(K.map(k => [k, { ht: 'cover' }])) }), rec = async (id, K, fin = true) => { const { r } = await w.record(id, work(K), fin, { at: new Date(Date.now() + h.off() * 864e5).toISOString() }); if (!r.ok) throw new Error(r.error) };
const owed = id => Number(h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l where l.live=1 and l.acc='1106' and l.party='p:${id}'`)[0].b) || 0;
/* what the file asks for now, what waits for the prosthesis, the surgery work in the file, the invoices and the ledger */
const state = async id => { await h.call('accountant', 'finSync', {}); const g = await h.must('staff', 'get', { id }), { sg } = row(id); return { total: g.bal.total, today: g.owe.d, later: (g.owe.later || []).reduce((t, x) => t + x.a, 0), work: sg.actual - (sg.prs || 0), inv: w.net(id), led: owed(id) } };
try {
  await h.call('accountant', 'finSync', {}); const { ownNid, type } = typeChange(w), G = { gdm: 'p', gdv: '10', gdw: 'c', gdwhy: 'آزمون' }, only = 'فقط پایه', full = 'کامل';
  const go = async (nm, start, K, steps) => { const id = await file(nm, start); ownNid(id); await rec(id, K); for (const s of steps) { if (typeof s === 'object') { await again(id, s); continue } const r = await type(id, s === only ? 1 : 0); if (!r.ok) throw new Error(s + ': ' + r.error) } return id };
  for (const [nm, K, S] of [['four for three', MORE, 60], ['two for three', LESS, 30]]) for (const [t, a, b, x] of [['the 5% given', OFF, ON, S - 2.25], ['the 5% taken off', ON, OFF, S - .75 * (K.length - 3)], ['10% given', OFF, G, S - 4.5]])
    for (const [o, steps] of [['twice around the agreement', [only, b, full, only]], ['three times', [only, b, full, only, full, only]], ['agreed again twice', [only, b, full, a, b, only]]]) { const id = await go(nm + t + o, a, K, steps), y = await state(id);
      ok(Math.abs(y.total - x * M) <= 1 && y.today === y.total && y.later === 0, nm + ', ' + t + ', ' + o + ': ' + x + ' million, all of it today', y); }
  { const id = await go('برگشت', OFF, MORE, [only, ON, full]), a = await state(id), b = await state(await go('بی‌رفت', OFF, MORE, [ON])); ok(JSON.stringify(a) === JSON.stringify(b), 'back to «کامل»: the file of a new agreement alone', { a, b }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
