// cost-fell-while-going-on.test.mjs (the page's own count + server): a patient sent to surgery again whose recorded sessions are corrected to less work, or whose plan is agreed again with another
// total, before that surgery ends. The balance of the file costs the work recorded, as its invoices and the ledger do: no rest for work that is not there, no credit for work that is.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/surgery-going-on-balance/cost-fell-while-going-on.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
const M = 1e6; let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w; let n = 0;
/* three implants at 15,000,000 with their uncovery (500,000) and healing (1,000,000), a crown of 10,000,000 on each: 79,500,000 */
const plan = d => { d.brand = 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = ['UR6', 'LR6', 'UL4']; d.s.imp.bp = Object.assign({}, d.s.imp.bp, { ko: '15,000,000' }); d.s.imp.ip = { ioh: '1000000', hlc: '1', hlm: 'c' }; d.s.crw.price = '10,000,000'; d.s.ext.price = '1,000,000'; d.fx6b = 1;
  Object.assign(d.pay, { cash: '', disc: '0' }, { opt: '1', cs: '50', cp: '50', n1: '3', n3: '3', exact: 1, unc: '500000' }) };
const imp = (...K) => ({ imp: Object.fromEntries(K.map(k => [k, {}])) }), pay = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const session = async (id, work, end) => { if (w.row(id).queue !== 'surgery') await w.toSurgery(id); const x = await w.record(id, work, end); if (!x.r.ok) ok(false, 'session recorded', x.r) };
const correct = async (id, i, work) => { const r = await w.correct(id, i, work); if (!r.ok) ok(false, 'session corrected', r) };
const refund = (id, a) => h.call('accountant', 'fx4Refund', { id, amount: String(a), note: 'برگشت پول', by: 'م' });
const see = async id => { await h.call('accountant', 'finSync', {}); const { sg } = w.row(id), g = await h.must('staff', 'get', { id }), b = g.bal, k = f => Object.fromEntries((g.owe[f] || []).map(x => [x.k, x.a]));
  const debt = Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b); return { total: b.total, rest: b.rest, credit: b.credit, now: g.owe.d, later: k('later'), crowns: sg.prs, work: sg.actual - sg.prs, invoices: w.net(id), ledger: debt + b.paid + b.wait } };
const one = (a, t) => ok(a.invoices === a.work && a.ledger === a.work && a.total === a.work + a.crowns, t + ': the file, the invoices and the ledger hold the same work', a);
/* ended after two implants */
const two = async paid => { const id = await w.file('بیمار ' + (++n), plan); await session(id, imp('UR6', 'LR6'), true); if (paid) await pay(id, paid); await h.travel(3); return id };
/* the plan agreed again with 3,000,000 off its surgery part; the earlier surgery difference stays beside it */
const again = id => { const { d } = w.row(id); d.parts = { S: 46.5 * M, P: 30 * M }; w.put(id, 'data', d); h.sql(`update plans set total=${76.5 * M} where id='${id}'`) };
try {
  await h.call('accountant', 'finSync', {});
  { const id = await two(33 * M); await w.toSurgery(id); await correct(id, 1, imp('UR6')); let a = await see(id); one(a, 'sent again, corrected to one implant'); ok(a.total === 26.5 * M && a.credit === 6.5 * M && a.rest === -6.5 * M, 'sent again, corrected to one implant: a credit of 6,500,000', a);
    ok(!(await refund(id, 6.5 * M + 1)).ok && (await refund(id, 6.5 * M)).ok, 'it can be given back, and no more'); await h.must('staff', 'fx5SurgCancel', { id, reason: 'آزمون', by: 'م' }); ok((await see(id)).total === a.total, 'the surgery day cancelled: the same cost') }
  { const id = await two(); await correct(id, 1, imp('UR6')); const b = await see(id); await w.toSurgery(id); const a = await see(id); ok(a.total === b.total && a.now === b.now && a.later.pros === b.later.pros, 'corrected before he is sent again: the same figures', { a, b }) }
  { const id = await two(); await w.toSurgery(id); await correct(id, 1, imp('UR6')); let a = await see(id); ok(a.now === 16.5 * M && a.later.pros === 10 * M && !a.later.next, 'nothing paid: one implant now and its crown later', a);
    await correct(id, 1, imp('UR6', 'LR6')); a = await see(id); one(a, 'corrected back to two'); ok(a.total === 53 * M, 'corrected back to two: 53,000,000 again', a);
    await correct(id, 1, imp('UR6')); await session(id, imp('UL4'), false); one(await see(id), 'corrected to one, one more placed'); await correct(id, 2, { ext: ['UR1'] }); one(await see(id), 'the further session corrected to an extraction'); await h.travel(3); await session(id, imp('LR6', 'UL4'), true); a = await see(id); one(a, 'the rest placed, ended'); ok(a.total === 80.5 * M, 'three implants and the extraction at the end', a) }
  { const id = await two(); await session(id, { ext: ['UR1'] }, false); await correct(id, 1, imp('UR6')); const a = await see(id); one(a, 'corrected after a further session'); ok(a.total === 27.5 * M, 'corrected after a further session: one implant, its crown and the extraction', a) }
  /* money forgiven follows the cost at the next end only: until then it makes no credit of what nobody paid */
  { const id = await w.file('بیمار ' + (++n), plan); await session(id, imp('UR6', 'LR6', 'UL4', 'UL6'), true); await h.must('staff', 'settleDone', { id, refund: null, pays: [], waive: { amount: 5 * M, note: 'آزمون بخشودن' }, by: 'م', sendId: uuid() }); await pay(id, 101 * M); await h.travel(3); await w.toSurgery(id); const b = await see(id);
    await correct(id, 1, imp('UR6', 'LR6', 'UL4')); let a = await see(id); ok(a.total === b.total && a.credit === 0, 'a forgiven amount in the file: as at the earlier end until this surgery ends', { a, b }); await h.must('staff', 'fx5SurgCancel', { id, reason: 'آزمون', by: 'م' }); a = await see(id); ok(a.total === 79.5 * M && a.credit === 21.5 * M, 'the day cancelled: the plan, nothing forgiven, the rest is his credit', a) }
  /* agreed again while the surgery goes on, the earlier difference kept beside the new plan */
  { const id = await w.file('بیمار ' + (++n), plan); await session(id, imp('UR6'), true); await h.travel(3); await session(id, imp('LR6'), false); await pay(id, 33 * M); again(id); const g = await h.must('staff', 'get', { id }), b = g.bal; ok(b.total === 53 * M && b.credit === 0 && b.rest === 20 * M, 'agreed again after a further session: the two implants and their crowns are owed', b);
    ok(!(await refund(id, 9.5 * M)).ok, 'and no credit is given back'); await h.travel(3); await session(id, imp('UL4'), true); ok((await see(id)).total === w.row(id).sg.actual, 'the third implant, ended: the work done') }
  { const id = await w.file('بیمار ' + (++n), plan); await session(id, imp('UR6'), true); again(id); const b = (await h.must('staff', 'get', { id })).bal; await w.toSurgery(id); const a = (await h.must('staff', 'get', { id })).bal; ok(a.total === b.total && a.rest === b.rest, 'agreed again and sent again, nothing recorded since: the same balance', { a, b }) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
