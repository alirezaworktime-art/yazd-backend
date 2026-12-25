// transfer-undone-after-new-plan.test.mjs (server + the page's registeredByPart): money of the site that had paid the old course of a paper file goes away after a new plan (surgery part 30,000,000) was confirmed:
// a credit transfer into the file undone, a transfer out undone, a payment voided, the day of a cheque corrected. The old course is owed again (or the plan gets the money back), and the surgery part owed is never more than its price: the
// server, the settlement sheet of the page and the debt in the file say the same at once. Run: node scripts/run-test.mjs <this file>
import { open, uuid, M } from '../paper-file-stated-balance/setup.mjs';
const { h, ok, day, paper, resave, bal, payAdd, cheque, end, fail } = await open();
const E5 = [[5 * M, -30]], WORK = { open: true, type: 'fix', stage: 'impw' };
try {
  const other = await h.add('نمونه دوم'); await h.plan(other, 'نمونه دوم'); await h.confirm(other, 'نمونه دوم', 'book');
  const html = await (await fetch(h.url)).text(), a = html.indexOf('function paperCoursePaid('), z = html.indexOf('function bouncedChequeOwed('); if (a < 0 || z < a) throw new Error('the page functions were not found');
  const registered = new Function('j', 'const paymentSheet={_o:{need:{s:30000000,p:21000000}}};' + html.slice(a, html.lastIndexOf('return X}', z) + 9) + '; return registeredByPart(j).s.paid;');
  const check = async (t, id, rest, owed) => { const x = (await h.must('staff', 'rcmJoint', { op: 'bal', ids: [id, other] })).files[0], g = await h.must('staff', 'get', { id }), why = ((g.owe || {}).why || []).concat((g.owe || {}).later || []).find(y => y.k === 'surg'), b = await bal(id), step = await h.call('consultant', 'toSurgery', { id });
    ok(b.rest === rest && x.sOwe === owed && x.surg === owed && why && why.a === owed && registered(g) === 30 * M - owed && String(step.error || '').startsWith('ACK|' + owed + '|surg'), `${t}: owes ${rest}, ${owed} of the surgery part, the same everywhere`, { rest: b.rest, sOwe: x.sOwe, surg: x.surg, why, sheet: registered(g), step: step.error }) };
  const move = (from, to, amount) => h.must('staff', 'creditMove', { from, to, amount, mid: 'mv' + uuid().slice(0, 8), by: 'منشی', note: 'x', sendId: uuid() }), undo = grp => h.must('staff', 'creditMove', { op: 'undo', grp, reason: 'اشتباه بود', by: 'منشی', sendId: uuid() });
  { const giver = await paper('نمونه دهنده', 10 * M, [[13 * M, -30]]), f = await paper('نمونه گیرنده', 10 * M, E5, WORK); await h.travel(1); await payAdd(f.id, 2 * M); const mv = await move(giver.id, f.id, 3 * M); await h.confirm(f.id, 'نمونه گیرنده', 'book');
    await check('2,000,000 on the site and 3,000,000 moved in paid the old course', f.id, 51 * M, 30 * M); await undo(mv.id); await check('the transfer in undone', f.id, 54 * M, 30 * M); await payAdd(f.id, 1 * M); await check('then 1,000,000 paid', f.id, 53 * M, 29 * M) }
  { const f = await paper('نمونه دهنده‌ی دیگر', 10 * M, E5, WORK); await h.travel(1); await payAdd(f.id, 8 * M); const mv = await move(f.id, other, 3 * M); await h.confirm(f.id, 'نمونه دهنده‌ی دیگر', 'book');
    await check('8,000,000 on the site, 3,000,000 of it moved out', f.id, 51 * M, 30 * M); await undo(mv.id); await check('the transfer out undone', f.id, 48 * M, 27 * M) }
  { const f = await paper('نمونه باطل', 10 * M, E5, WORK); await h.travel(1); const p = await payAdd(f.id, 5 * M); await h.confirm(f.id, 'نمونه باطل', 'book'); await h.must('accountant', 'paySet', { pid: p.id, st: 'del', note: 'اشتباه بود' }); await check('a payment of the old course voided', f.id, 56 * M, 30 * M) }
  { const t = 'an earlier cheque that «settled» counted, its day corrected to after the plan', f = await paper('نمونه روز چک', 10 * M, E5, WORK); await h.travel(5); const p = await payAdd(f.id, 3 * M, cheque(3 * M, -15, 5)); await resave(f, { settled: true }); await h.confirm(f.id, 'نمونه روز چک', 'book'); await h.travel(3);
    await check('an earlier cheque that «settled» counted', f.id, 51 * M, 30 * M); await h.must('accountant', 'payEdit', { pid: p.id, reason: 'تاریخ اشتباه بود', by: 'حسابدار', day: day(-1), pay: { kind: 'chq', part: 's', amount: 3 * M, due: day(30), no: '1234567890123456', bank: 'ملی', ctype: 'sayad', payee: 'نگارین', note: '' } });
    await check(t, f.id, 51 * M, 30 * M) }
} catch (e) { fail(e) }
end();
