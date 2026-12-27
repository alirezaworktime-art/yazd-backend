// surgery-day-healing-cash-discount.test.mjs (the page's own count + server): the healing charged by the surgery session itself (ses.hlm) gets no cash discount, whatever the plan
// says. A 100% cash plan without the healing mark — every plan agreed since the healing left the plan — has the discount of its surgery work in the patient's file, so the «تخفیف نقدی»
// row of its automatic invoices is taken of the surgery work only: the invoices and the ledger add up to the cost of the file, as a cost and as a deposit, after a correction, a change of
// the healing number and the manager's rebuild. Run: WORKER=<bundle> node surgery-day-healing-cash-discount.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, HEAL = 1000000, UNC = 500000, IMP = 14500000 + UNC; /* an implant with its uncovery */
const owed = id => Number(h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l where l.live=1 and l.acc='1106' and l.party='p:${id}'`)[0].b);
const cd = id => h.sql(`select cd from fin_inv where plan='${id}' and st='ok'`).reduce((a, v) => a + (Number((JSON.parse(v.cd || 'null') || {}).a) || 0), 0);
const all = async id => { await h.call('accountant', 'finSync', {}); return { cost: w.row(id).sg.actual, invoices: w.net(id), ledger: owed(id), discount: cd(id), healings: w.qty(id, /هیلینگ/) } };
const is = (a, cost, discount, healings) => a.cost === cost && a.invoices === cost && a.ledger === cost && a.discount === discount && a.healings === healings;
const plan = (ip, exact = 1) => d => { d.brand = 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = ['UR6', 'LR6']; d.s.imp.bp = Object.assign({}, d.s.imp.bp, { ko: String(IMP - UNC) }); d.s.imp.ip = Object.assign({ ioh: String(HEAL) }, ip); d.s.crw.price = '';
  Object.assign(d.pay, { unc: String(UNC), cash: '', cs: '100', cp: '100', opt: '2', disc: '5', mode: 'cash' }); if (exact) d.pay.exact = 1; else delete d.pay.exact };
const TWO = { imp: { UR6: {}, LR6: {} } };
try {
  await h.call('accountant', 'finSync', {}); const work = 2 * IMP, off = work * 5 / 100;
  for (const [nm, more, mode] of [['cost', {}, 'c'], ['deposit', {}, 'd']]) { const id = await w.file('بیمار هیلینگ روز جراحی ' + nm, plan(more)), x = await w.record(id, TWO, true, { change: s => { s.hlm = mode } }); ok(x.r.ok && x.ses.hlr === 1, nm + ': recorded', x.r);
    let a = await all(id); ok(is(a, work - off + 2 * HEAL, off, 2), nm + ': two healings in full, the discount of the implants only (' + off + ')', a);
    await h.must('manager', 'm43Apply', { by: 'مدیر' }); a = await all(id); ok(is(a, work - off + 2 * HEAL, off, 2), nm + ': the same after the rebuild', a);
    const r = w.row(id), d = w.run((id, d, sg) => calcSessionCountsDifference({ id, data: d, surg: sg }, 1, null, 1), id, r.d, r.sg), q = await h.call('staff', 'surgCounts', { id, n: 1, hl: 1, delta: d, exact: 1, cnt: 2, by: 'پذیرش', sendId: uuid(), seen: { s: w.run(S => surgerySessionMarks(S), r.sg.sessions), v: r.d._v || r.d.updatedAt } });
    a = await all(id); ok(q.ok && is(a, work - off + HEAL, off, 1), nm + ': one healing typed: exactly one less', { q, a }) }
  /* two days: each day's invoice takes the discount of its own implants */
  { const id = await w.file('بیمار دو روز', plan({})), one = { imp: { UR6: {} } }, two = { imp: { LR6: {} } }; let x = await w.record(id, one, false); ok(x.r.ok, 'two days: first', x.r); let a = await all(id); ok(is(a, IMP - IMP * 5 / 100 + HEAL, IMP * 5 / 100, 1), 'two days: the first day', a);
    await h.travel(1); await w.toSurgery(id); x = await w.record(id, two, true, { at: new Date(Date.now() + h.off() * 864e5).toISOString() }); a = await all(id); ok(x.r.ok && is(a, work - off + 2 * HEAL, off, 2), 'two days: both', { r: x.r, a }) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
