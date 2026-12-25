// deposit-of-new-plan.test.mjs (server + the page's registeredByPart): a new plan (51,000,000; surgery part 30,000,000) is confirmed on a paper file that still owes 5,000,000 of its old course, and its deposit
// («بیعانه») of 10,000,000 is the plan's whenever its time is: taken by the page before the confirm reached the server, after it, or entered the next day with the day of the confirm. The old course stays owed, the
// surgery part is 10,000,000 less, and «settled» lets only the old 5,000,000 go. A payment noted «بیعانه» that reception took before there was a plan pays the old course first: only the 5,000,000 above it is the plan's. Run: node scripts/run-test.mjs <this file>
import { open, uuid, M } from '../paper-file-stated-balance/setup.mjs';
const { h, ok, paper, resave, bal, payAdd, form, refund, end, fail } = await open();
const E5 = [[5 * M, -30]], WORK = { open: true, type: 'fix', stage: 'impw' }, at = ms => new Date(Date.now() + h.off() * 864e5 + ms).toISOString();
try {
  const other = await h.add('نمونه دوم'); await h.plan(other, 'نمونه دوم'); await h.confirm(other, 'نمونه دوم', 'book');
  const html = await (await fetch(h.url)).text(), a = html.indexOf('function paperCoursePaid('), z = html.indexOf('function bouncedChequeOwed('); if (a < 0 || z < a) throw new Error('the page functions were not found');
  const registered = new Function('j', 'const paymentSheet={_o:{need:{s:30000000,p:21000000}}};' + html.slice(a, html.lastIndexOf('return X}', z) + 9) + '; return registeredByPart(j).s.paid;');
  const figures = async id => { const x = (await h.must('staff', 'rcmJoint', { op: 'bal', ids: [id, other] })).files[0]; return { rest: (await bal(id)).rest, sOwe: x.sOwe, surg: x.surg, sheet: registered(await h.must('staff', 'get', { id })) } };
  const is = (x, rest, owed) => x.rest === rest && x.sOwe === owed && x.surg === owed && x.sheet === 30 * M - owed;
  /* the consultation deposit as the page sends it: its own id, the time the money was taken */
  const deposit = (id, ms) => h.must('consultant', 'payAdd', { id, pid: 'dep-' + id.slice(0, 36) + '-f', _ux8: 1, rcvAt: at(ms), sentAt: at(0), sendId: uuid(), pay: { kind: 'cash', part: 's', amount: 10 * M, by: 'مشاور', note: 'بیعانه' } });
  const settled = async (t, f, rest, owed) => { const F = await form(f.id, { settled: true, rem: '' }), r = await resave(f, { settled: true, rem: '' }), x = await figures(f.id); ok(r.ok && is(x, rest, owed) && F.bal === rest, `${t}: «settled» leaves ${rest}, as the form showed`, [r, F, x]);
    const c = await resave(f, {}), y = await figures(f.id); ok(c.ok && is(y, rest, owed), `${t}: the form saved again changes nothing`, y) };
  for (const [t, ms] of [['the deposit taken 2 seconds before the confirm arrived', -2000], ['the deposit after the confirm', 0]]) {
    const f = await paper('نمونه بیعانه ' + ms, 10 * M, E5, WORK); await h.travel(1); await h.confirm(f.id, 'نمونه بیعانه ' + ms, 'book'); await new Promise(r => setTimeout(r, 50)); await deposit(f.id, ms);
    const x = await figures(f.id); ok(is(x, 46 * M, 20 * M), t + ': 46,000,000 owed, 20,000,000 of the surgery part', x); await settled(t, f, 41 * M, 20 * M) }
  { const name = 'نمونه بیعانه‌ی دیروز', f = await paper(name, 10 * M, E5, WORK), hr = new Date(Date.now() + h.off() * 864e5 + 3.5 * 36e5).getUTCHours(); await h.travel(1 + (18 - hr) / 24); const day = h.today(); await h.confirm(f.id, name, 'book'); await h.travel(1); await payAdd(f.id, 10 * M, { day });
    const t = 'entered the next day with the day of an afternoon confirm', x = await figures(f.id); ok(is(x, 46 * M, 20 * M), t + ': the plan\'s', x); await settled(t, f, 41 * M, 20 * M) }
  { const t = 'a deposit reception took a day before the plan', name = 'نمونه بیعانه‌ی پذیرش', f = await paper(name, 10 * M, E5, WORK); await h.travel(1); await payAdd(f.id, 10 * M, { note: 'بیعانه' }); await h.travel(1); await h.confirm(f.id, name, 'book');
    const x = await figures(f.id); ok(is(x, 46 * M, 25 * M), t + ': the old 5,000,000 is paid, the rest is the plan\'s', x); await settled(t, f, 46 * M, 25 * M) }
  { const t = '«settled» after the deposit, before the plan', name = 'نمونه تسویه', f = await paper(name, 10 * M, E5, WORK); await h.travel(1); await payAdd(f.id, 10 * M, { note: 'بیعانه' }); const F = await form(f.id, { settled: true, rem: '' }); await resave(f, { settled: true, rem: '' });
    let b = await bal(f.id); ok(b.rest === -5 * M && F.bal === -5 * M, t + ': what is above the old debt stays the patient\'s credit', [F, b]); await h.confirm(f.id, name, 'book'); const x = await figures(f.id); ok(is(x, 46 * M, 25 * M), t + ': it is of the plan then', x); }
  { const t = 'a deposit given back before the plan', name = 'نمونه پس دادن', f = await paper(name, 10 * M, [[10 * M, -30]], WORK); await h.travel(1); await payAdd(f.id, 5 * M, { note: 'بیعانه' }); await refund(f.id, 5 * M); await h.confirm(f.id, name, 'book');
    const x = await figures(f.id); ok(is(x, 51 * M, 30 * M), t + ': nothing is paid for the plan, the old course is paid', x); }
} catch (e) { fail(e) }
end();
