// cash-discount-after-crowns-billed.test.mjs (the page's own amounts + server): a patient who pays all in cash (5% off the surgery part). On one day the impression of the crowns is recorded first,
//  so the invoice of the day exists with prosthesis work only; then a GBR is done the same day. The GBR gets its 5% as when it is recorded first: the invoices, the ledger and the file agree without the
//  manager's rebuild. An invoice that already had surgery work without the discount keeps its amounts when more work comes on that day.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/cash-discount-same-day/cash-discount-after-crowns-billed.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs'; import { typeChange } from '../../harness/type-change.mjs'; import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const w = await surgeryPage(), { h, row } = w, { ownNid, books } = typeChange(w), at = () => new Date(Date.now() + h.off() * 864e5).toISOString(), W = ms => new Promise(r => setTimeout(r, ms));
const today = id => h.sql(`select net, cd, lines from fin_inv where plan='${id}' and st='ok' and day='${h.today()}'`).map(v => ({ net: v.net, cash: v.cd ? JSON.parse(v.cd).a : null, lines: JSON.parse(v.lines).map(l => l.cat + ':' + l.amt) }));
const work = { imp: { UR6: { ht: 'cover', g: 'ko' }, UR5: { ht: 'cover', g: 'ko' } } }, gbr = { imp: {}, gbr: ['LL5'] };
const file = async nm => { const id = await w.file(nm, d => { d.brand = 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; }); d.s.imp.sel = ['UR6', 'UR5']; d.s.crw.sel = ['UR6', 'UR5']; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1000000' }); Object.assign(d.pay, { exact: 1, unc: '500000', opt: '1', cs: '100', cp: '30', disc: '5', n1: '', n3: '2' }); });
  ownNid(id); const r = await w.record(id, work, true, { at: at() }); ok(r.r.ok, nm + ': the surgery', r.r); await h.call('staff', 'discharge', { id, by: 'منشی' }); return id; };
const impression = async (id, nm) => { const pt = { UR6: 'a', UR5: 'a' }; await h.call('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.appt(id, nm, 'impr', h.today(), '', '11:20'); const aid = h.appts(id).slice(-1)[0].id;
  const r = await h.call('surgery', 'prosSess', { id, aid, work: 'impr', result: '', note: '', by: 'پزشک', ty: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, sendId: uuid() }); ok(r.ok, '  the impression of the crowns', r); await W(500); };
const addGbr = async id => { await w.toSurgery(id); const r = await w.record(id, gbr, true, { at: at() }); ok(r.r.ok, '  the GBR', r.r); };
try {
  h.sql(`update fin_svc set price=10500000 where name='قالبگیری پایه'`);
  const a = await file('بیمار قالب اول'), b = await file('بیمار بدون قالب'); await h.travel(95);
  await impression(a, 'بیمار قالب اول'); const f0 = (await books(a)).file; let I = today(a); ok(I.length === 1 && I[0].lines.every(l => l[0] !== 's') && !I[0].cash, '  the invoice of the day has prosthesis work only', I);
  await addGbr(a); await addGbr(b); const x = await books(a), y = await books(b), g = x.file - f0, pros = today(a)[0].lines.filter(l => l[0] !== 's').reduce((s, l) => s + Number(l.split(':')[1]), 0); I = today(a);
  ok(I.length === 1 && I[0].cash > 0 && I[0].net === pros + g, '  the invoice takes the 5% off the GBR, nothing off the crowns', { I, g, pros }); ok(x.inv - pros === x.file && x.led === x.inv, '  file, invoices and ledger agree', x);
  ok(y.inv === y.file && y.led === y.file && today(b)[0].cash === I[0].cash, 'the GBR alone on its day: the same discount', { y, b: today(b) });
  await h.call('manager', 'td1Reshare', { op: 'run', by: 'مدیر' }); ok(JSON.stringify(today(a)) === JSON.stringify(I), 'the manager\'s rebuild finds nothing to change', { I, now: today(a) });
  /* an invoice recorded before with surgery work and without the discount: as it was */
  h.sql(`update fin_inv set cd=null where plan='${b}' and day='${h.today()}'`); await impression(b, 'بیمار بدون قالب'); ok(today(b).every(v => !v.cash), 'an earlier invoice with surgery work and no discount does not get one by itself', today(b));
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
