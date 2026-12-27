// lab ledger, automatic invoicing: an order in parts of different work, one of them without a price in the account's list. The work that has a price is billed when the order is sent,
// whichever part comes first. An order with no priced work at all still gets no automatic row. Invented names only.
import { h, uuid, ok, finish, as, L5, M5, account, proc, rows, send, workType } from '../../harness/lab-ledger-setup.mjs';
try {
  const w0 = await workType('کار بی‌قیمت'), w5 = await workType('کار با قیمت'), A = await account('مرکز الف', [{ w: w5, p: 5000000 }]);
  await M5('setSave', { x: { auto_invoice: 1 } });
  const started = async P => { const lid = (await h.must('lab', 'lab4New', { name: 'سفارش آزمون', clinic: 'جای دیگر', acct: A, lid: uuid(), order: { for: 'tryin', teeth: P.flatMap(x => x[1]), note: '' } })).id; await h.must('lab', 'labStart', { lid, parts: P.map(([wt, teeth]) => ({ wt, proc, teeth })) }); return lid; };
  const teeth = async (lid, t) => { const r = await as('recep', 'lab5', { op: 'edit', lid, x: { teeth: t } }); if (!r.ok) throw new Error(r.error); }, at = l => rows(l).map(x => [x.part, x.total]), sum = l => rows(l).reduce((s, x) => s + x.total, 0), owed = async () => (await M5('moein', { acct: A })).b.deb;

  let l = await started([[w5, ['UR4', 'UR3']], [w0, ['UR5']]]); await send(l); ok(sum(l) === 10000000 && rows(l).length === 2, 'the priced part first: 2 x 5,000,000', at(l));
  l = await started([[w0, ['UR5']], [w5, ['UR4', 'UR3']]]); const before = await owed(), r = await send(l); ok(r.ok && sum(l) === 10000000 && rows(l).length === 2, 'the part without a price first: the same 10,000,000', at(l)); ok(await owed() - before === 10000000, 'and the account owes 10,000,000 more', await owed());
  await L5('inv', { lid: l }); ok(sum(l) === 10000000 && rows(l).length === 2, '«price from the list» pressed afterwards: nothing is billed twice', at(l));
  l = await started([[w0, ['UR5']], [w0, ['UL5']], [w5, ['UR4']]]); await send(l); ok(sum(l) === 5000000, 'only the last of three parts has a price: 5,000,000', at(l));
  l = await started([[w0, ['UR5']], [w5, ['UR4', 'UR3']]]); await teeth(l, ['UR4', 'UR3']); await send(l); ok(sum(l) === 10000000 && rows(l).length === 1, 'the tooth without a price taken off before sending: 10,000,000, one row', at(l));
  for (const P of [[[w5, ['UR5']], [w0, ['UR4']]], [[w0, ['UR4']], [w5, ['UR5']]]]) { const n = P[0][0] === w5 ? 'first' : 'last';
    l = await started(P); await teeth(l, ['UR4']); await send(l); ok(sum(l) === 0, `the priced tooth (${n} part) taken off before sending: nothing is billed`, at(l)); await teeth(l, ['UR4', 'UR5']); ok(sum(l) === 5000000, 'it comes back after sending: 5,000,000', at(l)); }
  l = await started([[w0, ['UR5']], [w0, ['UR4']]]); await send(l); ok(rows(l).length === 0, 'no part has a price: no automatic row, the supervisor bills it by hand', at(l));
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
