// surgery-part-of-new-plan.test.mjs (server + the page's registeredByPart): a new plan (51,000,000; surgery part 30,000,000) is confirmed on a paper file whose old course was paid in full, in different
// ways: before the entry, with a payment, a cheque of an earlier date or a cheque of the site, with a statement saved late, after a refund. The money of the old course is not
// money of the new plan: every file shows the same surgery-part figures as the file whose old course was paid before the entry (joint settlement, the step to surgery, what is
// owed now and later, what the settlement sheet takes as registered for the plan), and they agree with the balance of the file. Run: node scripts/run-test.mjs <this file>
import { open, M } from '../paper-file-stated-balance/setup.mjs';
const { h, ok, J, paper, resave, bal, payAdd, cheque, refund, end, fail } = await open();
let n = 0; const same = (x, y) => JSON.stringify(x) === JSON.stringify(y), E5 = [[5 * M, -30]], site = (amount, k) => Object.assign(cheque(amount, 0, k), { day: undefined });
const WAYS = {
  'paid before the entry': { pays: [[10 * M, -30]] },
  'the old debt paid on the site': { pays: E5, before: id => payAdd(id, 5 * M) },
  'the old debt paid on the site, marked as of the prosthesis part': { pays: E5, before: id => payAdd(id, 5 * M, { part: 'p' }) },
  'settled late, after 2,000,000 on the site': { pays: E5, before: async (id, f) => { await payAdd(id, 2 * M); await resave(f, { settled: true }) } },
  'a stated debt of 2,000,000 paid on the site': { pays: E5, stated: { rem: '2000000' }, before: id => payAdd(id, 2 * M) },
  'an earlier cheque of 5,000,000 in hand': { pays: E5, before: id => payAdd(id, 5 * M, cheque(5 * M, -10, 1)) },
  'a cheque of the site in hand': { pays: E5, before: id => payAdd(id, 5 * M, site(5 * M, 2)) },
  'a creditor whose 3,000,000 was given back': { pays: [[13 * M, -30]], before: id => refund(id, 3 * M) },
};
const PLANS = {
  'the whole surgery part': { need: 30 * M },
  'option 3, 70% in cash': { opt: '3', c3: '70', need: 21 * M },
  '24,000,000 agreed in cash': { opt: '1', cash: '24000000', need: 24 * M },
};
try {
  const other = await h.add('نمونه دوم'); await h.plan(other, 'نمونه دوم'); await h.confirm(other, 'نمونه دوم', 'book');
  /* what the settlement sheet «تعیین تکلیف مالی» takes as registered for each part: the page's own functions, from the page this bundle serves */
  const html = await (await fetch(h.url)).text(), a = html.indexOf('function paperCoursePaid('), z = html.indexOf('function bouncedChequeOwed('); if (a < 0 || z < a) throw new Error('the page functions were not found');
  const registered = new Function('j', 'const paymentSheet={_o:{need:{s:30000000,p:21000000}}};' + html.slice(a, html.lastIndexOf('return X}', z) + 9) + '; const X = registeredByPart(j); return { s: X.s, p: X.p };');
  const figures = async id => { const j = await h.must('staff', 'rcmJoint', { op: 'bal', ids: [id, other] }), x = j.files[0], g = await h.must('staff', 'get', { id }), o = g.owe || {}, L = v => (v || []).map(y => [y.k, y.a]);
    return { rest: x.rest, sNeed: x.sNeed, sOwe: x.sOwe, surg: x.surg, now: o.d, why: L(o.why), later: L(o.later), agreed: g.bal.agreedNow, waitB: g.bal.waitB, gotP: g.bal.gotP, sheet: registered(g) } };
  const files = {};
  for (const [pn, pay] of Object.entries(PLANS)) for (const [wn, w] of Object.entries(WAYS)) { const name = 'نمونه پارت ' + (++n), f = await paper(name, 10 * M, w.pays, Object.assign({ open: true, type: 'fix', stage: 'impw' }, w.stated)); await h.travel(1); if (w.before) await w.before(f.id, f);
    await h.confirm(f.id, name, 'book'); if (pay.opt) h.sql(`update plans set data=json_set(data,'$.pay.opt','${pay.opt}'${pay.c3 ? `,'$.pay.c3','${pay.c3}'` : ''}${pay.cash ? `,'$.pay.cash','${pay.cash}'` : ''}) where id='${f.id}'`); (files[pn] = files[pn] || []).push([wn, f, name]); }
  /* every file against the first of its plan */
  const alike = async (t, rest, owed, paid) => { for (const [pn, L] of Object.entries(files)) { let A = null;
    for (const [wn, f] of L) { const x = await figures(f.id); if (!A) { A = x; ok(x.rest === rest && x.sOwe === owed && x.sNeed === 30 * M && x.surg === PLANS[pn].need - paid && x.sheet.s.paid === paid && !x.sheet.p.paid, `${pn}, ${t}: owes ${rest}, ${owed} of the surgery part, ${PLANS[pn].need - paid} short of the step to surgery`, x); continue } ok(same(x, A), `${pn}, ${t}: ${wn}, the same`, [x, A]) } } };
  await alike('nothing paid for the plan', 51 * M, 30 * M, 0);
  for (const L of Object.values(files)) for (const [, f] of L) await payAdd(f.id, 4 * M);
  await alike('4,000,000 paid for it', 47 * M, 26 * M, 4 * M);
  for (const [pn, L] of Object.entries(files)) for (const [, f] of L) { await payAdd(f.id, PLANS[pn].need - 4 * M); await payAdd(f.id, 3 * M, { part: 'p' }) }
  for (const L of Object.values(files)) for (const [, f, name] of L) { await h.must('staff', 'toSurgery', { id: f.id }); await h.surg(f.id, name) }
  { const L = Object.entries(files); for (const [pn, X] of L) { let A = null; for (const [wn, f] of X) { const x = await figures(f.id); if (!A) { A = x; const left = 30 * M - PLANS[pn].need; ok(x.rest === 18 * M + left && x.sOwe === left && x.surg === 0, `${pn}, after the surgery: owes ${18 * M + left}, ${left} of the surgery part`, x); continue } ok(same(x, A), `${pn}, after the surgery: ${wn}, the same`, [x, A]) } } }
  /* a cheque that had paid the old course bounces after the plan: its amount is owed again for the old course, the plan's figures stay; confirmed again (also by a page that does not send the marks): the same */
  { const name = 'نمونه چک برگشتی', f = await paper(name, 10 * M, E5, { open: true, type: 'fix', stage: 'impw' }), q = await payAdd(f.id, 5 * M, site(5 * M, 3)); await h.confirm(f.id, name, 'book');
    const x = await figures(f.id); ok(x.rest === 51 * M && x.sOwe === 30 * M && x.surg === 30 * M, 'a cheque of the site paid the old course: the plan is owed in full', x);
    const again = async (t, change) => { await h.travel(1); const g = await h.must('consultant', 'get', { id: f.id }), arc = JSON.parse(J(g.data.arc, 1e6)); change(arc); const n0 = h.sql(`select updatedAt v from plans where id='${f.id}'`)[0].v;
      const r = await h.call('consultant', 'confirm', { record: { id: f.id, name: g.name, nid: g.nid, total: g.data.ctot, jalali: g.jalali, data: Object.assign({}, g.data, { arc }) }, next: '', sendId: 'again-' + t.length + f.id.slice(4) });
      const y = await figures(f.id); ok(r.ok && h.sql(`select updatedAt v from plans where id='${f.id}'`)[0].v > n0 && same(y, x), 'confirmed again ' + t + ': the same', y) };
    await again('as loaded', () => {}); await again('without the marks', a => { delete a.np; delete a.sp });
    await h.must('accountant', 'paySet', { pid: q.id, st: 'bounce' });
    const z = await figures(f.id); ok(z.rest === 56 * M && z.sOwe === 30 * M && z.surg === 30 * M, 'the cheque bounced: 5,000,000 more is owed, the surgery part of the plan as before', z);
    for (const role of ['doctor', 'surgery', 'lab']) { const g = await h.call(role, 'get', { id: f.id }), a = (g.data || {}).arc || {}; ok(a.np === undefined && a.sp === undefined, role + ' is not sent the marks', a) } }
} catch (e) { fail(e) }
end();
