// discount-and-return-of-type-healing.test.mjs (the page's own amounts + server): a plan whose «هزینه هیلینگ» is ticked without a charge type becomes «فقط پایه ایمپلنت» after the surgery,
//  so its healings come into the cost. The 5% cash discount given on the file after that is not taken of them, as of no healing: the file, the invoices and the ledger stay one amount,
//  also after the manager's rebuild and back to «کامل». They are a deposit like any other: reception can return them, all or some, once; after a return the type does not go back to
//  «کامل» and a correction leaves no fewer. Two days, and an implant recorded twice in one day. Control: a plan with the charge type.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/plans/type-change-after-surgery/discount-and-return-of-type-healing.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const w = await surgeryPage(), { h, run, row } = w, T = ['UR6', 'UR5', 'UR4'];
/* the request of reception's form: the page's amounts of the plan with both types and of the recorded sessions */
const type = (id, iOnly) => { const { d, sg } = row(id), x = d.h, a = run((id, d0, iOnly, sg) => { const d1 = JSON.parse(JSON.stringify(d0)); d1.h = Object.assign({}, d1.h, { iOnly }); const r0 = fromDoc(id, d0), r1 = fromDoc(id, d1);
  return { was: { S: getSurgeryPartTotal(r0), P: getProsthesisPartTotal(r0) }, parts: { S: getSurgeryPartTotal(r1), P: getProsthesisPartTotal(r1) }, total: planTotal(r1), ...(typeof surgeryTypeAmounts === 'function' ? { surg: surgeryTypeAmounts(r0, r1, sg) } : {}), ...PLAN_TOTAL_MARK, exact: countedExact(r1) } }, id, d, iOnly, sg);
  return h.call('staff', 'queueUpdate', { id, dupOk: 1, patient: { name: x.name, nid: x.nid, date: x.date, phone: x.phone, age: x.age, asst: x.asst, city: x.city, ref: x.ref, note: '', med: d.med, pOnly: 0, oOnly: 0, iOnly }, type: a }); };
let no = 612345870; const ownNid = id => { const d = String(++no).split('').map(Number), r = d.reduce((a, x, i) => a + x * (10 - i), 0) % 11, n = d.join('') + (r < 2 ? r : 11 - r); h.sql(`update plans set nid='${n}', data=json_set(data,'$.h.nid','${n}') where id='${id}'`); };
const plan = ip => d => { d.brand = 'ko'; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000' }; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; }); d.s.imp.sel = T; d.s.crw.sel = T; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: String(M) }, ip); for (const k of ['hlc', 'hlm']) if (!ip[k]) delete d.s.imp.ip[k]; };
const file = async (nm, ip) => { const id = await w.file(nm, plan(ip)); ownNid(id); return id; }, imp = (...K) => ({ imp: Object.fromEntries(K.map(k => [k, {}])) });
const owed = id => Number(h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l where l.live=1 and l.acc='1106' and l.party='p:${id}'`)[0].b) || 0;
const agree = async (id, want, t) => { const b = (await h.must('staff', 'get', { id })).bal, { sg } = row(id), x = { file: b.total - (sg.prs || 0), net: w.net(id) - (Number(sg.hlBack) || 0), owed: owed(id), want }; ok(x.file === want && x.net === want && x.owed === want, t, x); };
const typed = async (id, f, t) => { const r = await type(id, f); ok(r.ok && !!row(id).d.h.iOnly === !!f, t, r); };
const discount = async (id, amt, t) => { const i = await h.call('staff', 'm52SurgDisc', { id, op: 'info' }), r = await h.call('staff', 'm52SurgDisc', { id, op: 'on', by: 'منشی' }); ok(i.amt === amt && r.ok && r.amt === amt, t, { i, r }); };
const info = id => h.call('staff', 'hlReturn', { id, op: 'info' }), back = (id, n) => h.call('staff', 'hlReturn', { id, n, by: 'پذیرش', sendId: uuid() });
try {
  await h.call('accountant', 'finSync', {});
  for (const [t, ip, whole] of [['a ticked plan', { hlc: '1' }, 45 * M], ['healing as a cost (control)', { hlc: '1', hlm: 'c' }, 48 * M]]) {
    const id = await file('بیمار تخفیف ' + t, ip); await w.record(id, imp(...T), true); await typed(id, 1, t + ', «فقط پایه» after the surgery'); await agree(id, 48 * M, '  three healings in the file and the books');
    await discount(id, 2.25 * M, '  the later cash discount: 5% of the work without the healings'); await agree(id, 45.75 * M, '  off the file, the invoice and the ledger');
    await h.must('manager', 'm43Apply', { by: 'مدیر' }); await agree(id, 45.75 * M, "  the manager's rebuild"); await typed(id, 0, '  back to «کامل»'); await agree(id, whole - 2.25 * M, '  the discount stays 5% of the work'); }
  { const id = await file('بیمار عودت', { hlc: '1' }); await w.record(id, imp(...T), true); const r0 = await info(id); ok(r0.n === 0 && (await back(id, 1)).ok === false, 'a complete plan: no healing to return', r0); await typed(id, 1, '  «فقط پایه»');
    const i = await info(id); ok(i.n === 3 && i.out === 3 && i.amts.join() === [M, 2 * M, 3 * M].join(), '  its three healings can be returned', i); await h.call('staff', 'payAdd', { plan: id, id: uuid(), amount: 48 * M, kind: 'cash', part: 's', by: 'پذیرش' });
    let r = await back(id, 2); ok(r.ok && r.amount === 2 * M, '  two come back', r); await agree(id, 46 * M, '  two healings less in the file and the ledger');
    r = await type(id, 0); ok(!r.ok && row(id).d.h.iOnly, '  the type does not go back to «کامل»: their money is given back', r); await agree(id, 46 * M, '  nothing changed'); r = await back(id, 2); ok(!r.ok, '  no more than the one left', r); r = await back(id, 1); ok(r.ok && r.amount === M, '  the last one', r); await agree(id, 45 * M, '  no healing left to pay');
    const e = await w.correct(id, 1, { imp: { UR6: { ht: 'heal' }, UR5: {} } }); ok(!e.ok, '  a correction with fewer healings than were returned is refused', e); await agree(id, 45 * M, '  nothing changed'); }
  { const id = await file('بیمار دو روز', { hlc: '1' }); await w.record(id, imp('UR6', 'UR5'), false); await h.travel(1); await w.toSurgery(id); await w.record(id, imp('UR4'), true, { at: new Date(Date.now() + h.off() * 864e5).toISOString() }); await typed(id, 1, 'surgery of two days, «فقط پایه»');
    await discount(id, 2.25 * M, '  the later cash discount'); await agree(id, 45.75 * M, '  the books of both days'); ok((await info(id)).out === 3, '  three healings to return'); }
  { const id = await file('بیمار تکرار', { hlc: '1' }), at = () => ({ at: new Date(Date.now() + h.off() * 864e5).toISOString() }); await w.record(id, imp('UR6', 'UR5'), false, at()); await w.toSurgery(id); await w.record(id, imp('UR5', 'UR4'), true, at()); await typed(id, 1, 'an implant recorded in two sessions of a day, «فقط پایه»');
    const i = await info(id); ok(i.out === 3, '  one healing for it', i); await discount(id, 2.25 * M, '  the later cash discount'); await agree(id, 45.75 * M, '  the file and the books'); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
