// form-shows-file-balance.test.mjs (the page's formula against the server): the paper form's «مانده‌ی بیمار» is the balance the file and the debtors /
// creditors list show, also after money was received on the site, a cheque bounced or money was refunded. The page's own calcPaperTotals is taken from the
// page this bundle serves and run on the file as the page loads it (no browser). Run: node scripts/run-test.mjs <this file>
import { open, M } from './setup.mjs';
const { h, ok, paper, bal, payAdd, cheque, form, same, refund, end, fail } = await open();
try {
  const S = await paper('نمونه تسویه', 10 * M, [[5 * M, -30]], { settled: true }), R = await paper('نمونه مانده‌دار', 10 * M, [[5 * M, -30]], { rem: '2000000' }), P = await paper('نمونه بی‌علامت', 10 * M, [[5 * M, -30]]);
  await same(S.id, 'settled, as entered'); await same(R.id, 'remaining debt, as entered'); await same(P.id, 'no statement, as entered');
  await h.travel(2);
  // ---- 2,000,000 cash on the site
  await payAdd(S.id, 2 * M); await payAdd(R.id, 2 * M); await payAdd(P.id, 2 * M);
  let F = await form(S.id), b = await bal(S.id); ok(b.credit === 2 * M && F.bal === -2 * M, 'settled file + 2,000,000 on the site: creditor 2,000,000 in the file and in the form', [F, b]);
  F = await form(R.id); b = await bal(R.id); ok(b.rest === 0 && F.bal === 0, 'remaining debt 2,000,000 + 2,000,000 on the site: balance 0 in the file and in the form', [F, b]);
  F = await form(P.id); b = await bal(P.id); ok(b.rest === 3 * M && F.bal === 3 * M, 'no statement: 3,000,000 in both', [F, b]);
  for (const role of ['consultant', 'accountant', 'manager']) { F = await form(R.id, {}, role); ok(F.bal === 0, 'the same for the ' + role, F) }
  // ---- a cheque on the site: in hand, then bounced
  const c = await payAdd(R.id, 1 * M, cheque(1 * M, -1, 1)); await same(R.id, 'cheque in hand');
  await h.must('accountant', 'paySet', { pid: c.id, st: 'bounce' }); await same(R.id, 'cheque bounced');
  // ---- an earlier cheque that bounced is owed in the form too
  const c2 = await payAdd(S.id, 3 * M, cheque(3 * M, -20, 2)); await same(S.id, 'earlier cheque in hand');
  await h.must('accountant', 'paySet', { pid: c2.id, st: 'bounce' }); F = await form(S.id); b = await bal(S.id); ok(b.rest === 1 * M && F.bal === 1 * M, 'settled file, 2,000,000 credit, earlier cheque of 3,000,000 bounced: owes 1,000,000 in both', [F, b]);
  // ---- a refund of the credit
  const K = await paper('نمونه استرداد', 10 * M, [[5 * M, -30]], { settled: true }); await h.travel(1); await payAdd(K.id, 2 * M); await refund(K.id, 2 * M); await same(K.id, 'credit refunded');
  // ---- what the form shows while a statement is ticked is what the file has after saving (checked with the saves in statement-made-later.test.mjs)
  F = await form(P.id, { settled: true }); ok(F.bal === 0, 'form of the file without a statement, «settled» ticked now: balance 0', F);
} catch (e) { fail(e) }
end();
