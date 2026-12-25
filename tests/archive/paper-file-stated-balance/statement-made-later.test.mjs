// statement-made-later.test.mjs (server + the page's formula): «حساب تسویه است» or a remaining debt ticked or changed in the paper form after money moved on
// the site speaks of the balance of that moment, as the form shows it while it is ticked: after a refund or a credit transfer of the patient's credit it
// leaves no debt, after a payment on the site it leaves no credit. What is paid afterwards lowers the debt as for any patient. Work done on the site is
// never settled by the statement of the paper file. A form saved again without touching the statement changes nothing. What such a statement counted is
// counted once: a payment whose day is corrected afterwards, or a bounced cheque voided afterwards, leaves the balance as it was. The figures of the
// statement are not sent to the roles that see no money.
// Run: node scripts/run-test.mjs <this file>
import { open, M, uuid } from './setup.mjs';
const { h, ok, day, paper, resave, bal, payAdd, cheque, form, same, refund, end, fail } = await open();
try {
  // ---- a paper creditor (13,000,000 paid on 10,000,000) whose credit was given back in cash, then «settled» is ticked
  const A = await paper('نمونه بستانکار', 10 * M, [[13 * M, -30]]); let b = await bal(A.id); ok(b.credit === 3 * M, 'paper file paid 13,000,000 on 10,000,000: creditor 3,000,000', b);
  await h.travel(2); await refund(A.id, 3 * M); b = await bal(A.id); ok(b.rest === 0 && b.credit === 0, 'the 3,000,000 is refunded in cash: balance 0', b);
  let F = await form(A.id, { settled: true }); ok(F.bal === 0, 'form, «settled» ticked: shows balance 0', F);
  let r = await resave(A, { settled: true }); b = await bal(A.id); ok(r.ok && b.rest === 0 && b.credit === 0 && b.listDebt === 0, '«settled» saved after the refund: the patient owes nothing', b);
  await same(A.id, 'settled after a refund');
  r = await resave(A, { settled: false }); b = await bal(A.id); ok(r.ok && b.rest === 0 && b.credit === 0, 'tick taken off: still 0', b);
  r = await resave(A, { rem: '0' }); b = await bal(A.id); ok(r.ok && b.rest === 0 && b.listDebt === 0, 'remaining debt «0» after the refund: owes nothing', b);
  // ---- the same when the credit was moved to another file
  const B = await paper('نمونه انتقال', 10 * M, [[13 * M, -30]]), T = await h.add('نمونه گیرنده'); await h.plan(T, 'نمونه گیرنده'); await h.confirm(T, 'نمونه گیرنده', 'book');
  await h.must('staff', 'creditMove', { from: B.id, to: T, amount: 3 * M, mid: 'mv' + uuid().slice(0, 10), note: 'آزمون', by: 'منشی' });
  F = await form(B.id); b = await bal(B.id); ok(b.rest === 0 && F.bal === 0 && F.other === -3 * M, 'credit of 3,000,000 moved to another file: balance 0 in the file and in the form (the transfer is not counted as money received)', [F, b]);
  r = await resave(B, { settled: true }); b = await bal(B.id); ok(r.ok && b.rest === 0 && b.credit === 0 && b.listDebt === 0, '«settled» saved after the transfer: owes nothing', b);
  await same(B.id, 'settled after a transfer');
  // ---- a remaining debt of 2,000,000 paid on the site, then «settled» is ticked: no credit appears
  const C = await paper('نمونه مانده‌دار', 10 * M, [[5 * M, -30]], { rem: '2000000' }); await h.travel(1); await payAdd(C.id, 2 * M);
  b = await bal(C.id); ok(b.rest === 0 && b.credit === 0, 'stated debt of 2,000,000 paid on the site: balance 0', b); await same(C.id, 'stated debt paid on the site');
  F = await form(C.id, { settled: true, rem: '' }); ok(F.bal === 0, 'form, «settled» ticked instead: balance 0', F);
  r = await resave(C, { settled: true, rem: '' }); b = await bal(C.id); ok(r.ok && b.rest === 0 && b.credit === 0 && b.listCredit === 0, '«settled» saved: balance 0, no credit to refund', b);
  await payAdd(C.id, 1 * M); b = await bal(C.id); ok(b.credit === 1 * M, 'paid 1,000,000 after that: creditor 1,000,000', b); await same(C.id, 'paid after the statement');
  r = await resave(C, {}); const b2 = await bal(C.id); ok(r.ok && b2.rest === b.rest && b2.total === b.total, 'the form saved again without touching the statement: nothing changes', [b, b2]);
  // ---- a new remaining debt typed later is the debt of that moment
  const D = await paper('نمونه مانده‌ی تازه', 10 * M, [[5 * M, -30]]); await h.travel(1); await payAdd(D.id, 2 * M); b = await bal(D.id); ok(b.rest === 3 * M, 'no statement, 2,000,000 paid on the site: owes 3,000,000', b);
  F = await form(D.id, { rem: '1000000' }); r = await resave(D, { rem: '1000000' }); b = await bal(D.id); ok(r.ok && b.rest === 1 * M && F.bal === 1 * M, 'remaining debt 1,000,000 typed now: owes 1,000,000, as the form showed', [F, b]);
  await payAdd(D.id, 1 * M); b = await bal(D.id); ok(b.rest === 0 && b.credit === 0, 'and paying it settles the file', b);
  // ---- work done on the site is owed whatever the paper file states; money received on the site pays it first
  const site = (f, v) => h.sql(`update plans set surg=json_set(case when json_valid(surg) then surg else '{}' end,'$.diff',${v}) where id='${f.id}'`);
  const E = await paper('نمونه کار سایت', 10 * M, [[5 * M, -30]]); site(E, 4 * M); b = await bal(E.id); ok(b.rest === 9 * M, 'paper file owing 5,000,000 with 4,000,000 of work on the site: owes 9,000,000', b);
  F = await form(E.id, { settled: true }); r = await resave(E, { settled: true }); b = await bal(E.id); ok(r.ok && b.rest === 4 * M && F.bal === 4 * M, '«settled» ticked: the paper part is settled, the 4,000,000 of the site stays owed', [F, b]);
  const G = await paper('نمونه کار و پرداخت سایت', 10 * M, [[5 * M, -30]]); site(G, 4 * M); await h.travel(1); await payAdd(G.id, 1 * M);
  r = await resave(G, { settled: true }); b = await bal(G.id); ok(r.ok && b.rest === 3 * M, '1,000,000 paid on the site, then «settled»: 3,000,000 of the site work is still owed', b); await same(G.id, 'site work partly paid');
  const H = await paper('نمونه پرداخت بیشتر', 10 * M, [[5 * M, -30]]); site(H, 4 * M); await h.travel(1); await payAdd(H.id, 6 * M);
  r = await resave(H, { settled: true }); b = await bal(H.id); ok(r.ok && b.rest === 0 && b.credit === 0, '6,000,000 paid on the site (4,000,000 for the site work), then «settled»: balance 0', b); await same(H.id, 'site work paid in full');
  // ---- a payment on the site that a later statement counted, then only its day corrected to before the day the file was entered: counted once
  const K = await paper('نمونه اصلاح تاریخ', 10 * M, [[5 * M, -30]], { rem: '2000000' }); await h.travel(2); const pk = await payAdd(K.id, 2 * M);
  r = await resave(K, { settled: true, rem: '' }); b = await bal(K.id); ok(r.ok && b.rest === 0 && b.credit === 0 && b.total === 7 * M, 'stated debt of 2,000,000 paid on the site, «settled» saved: balance 0', b);
  r = await h.call('accountant', 'payEdit', { pid: pk.id, reason: 'تاریخ اشتباه بود', day: day(-10), pay: { kind: 'cash', part: 's', amount: 2 * M, note: '' }, by: 'حسابدار' });
  b = await bal(K.id); ok(r.ok && b.rest === 0 && b.credit === 0 && b.listDebt === 0 && b.total === 7 * M && b.paid === 7 * M, 'the day of that payment corrected to before the file was entered: the same 2,000,000 is not counted twice, balance 0', [r, b]);
  await same(K.id, 'day of a counted payment corrected');
  r = await resave(K, { settled: false, rem: '0' }); b = await bal(K.id); ok(r.ok && b.rest === 0 && b.credit === 0, 'the statement changed after that (remaining debt «0»): still 0', b);
  // ---- «settled» ticked after an earlier cheque bounced, then the dead cheque is voided: no credit appears
  const Q = await paper('نمونه چک برگشتی', 10 * M, [[5 * M, -30]]); await h.travel(1); const cq = await payAdd(Q.id, 3 * M, cheque(3 * M, -10, 8)); await h.must('accountant', 'paySet', { pid: cq.id, st: 'bounce' });
  b = await bal(Q.id); ok(b.rest === 5 * M, 'no statement, an earlier cheque of 3,000,000 bounced: owes 5,000,000', b);
  F = await form(Q.id, { settled: true }); r = await resave(Q, { settled: true }); b = await bal(Q.id); ok(r.ok && b.rest === 0 && b.credit === 0 && F.bal === 0, '«settled» ticked now: balance 0, as the form showed', [F, b]);
  r = await h.call('accountant', 'paySet', { pid: cq.id, st: 'del', note: 'چک برگشتی باطل شد', by: 'حسابدار' }); b = await bal(Q.id);
  ok(r.ok && b.rest === 0 && b.credit === 0 && b.listCredit === 0 && b.total === 5 * M, 'the bounced cheque voided afterwards: still balance 0, no credit to refund', [r, b]); await same(Q.id, 'bounced cheque voided after the statement');
  // ---- the figures of the statement are money: not sent to the roles that see none
  for (const role of ['doctor', 'surgery']) { const g = await h.call(role, 'get', { id: C.id }), a = (g.data || {}).arc || {}; ok(g.ok !== false && a.v6 && a.sb === undefined && a.sd === undefined && a.sx === undefined && a.vt === undefined, role + ': the paper file comes without what its statement counted', { ok: g.ok, sb: a.sb, sd: a.sd, sx: a.sx }); }
  { const g = await h.call('accountant', 'get', { id: C.id }), a = g.data.arc; ok(a.sb === 2 * M && !!a.sd, 'the accountant still gets it (2,000,000 counted by the statement)', { sb: a.sb, sd: a.sd }); }
} catch (e) { fail(e) }
end();
