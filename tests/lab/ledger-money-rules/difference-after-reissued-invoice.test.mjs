// lab ledger: a tooth added after the invoice was billed with a manual row; the invoice is cancelled and both rows are put in a new one. When another tooth is added, the answer names the
// manual row written before the new invoice too, so only the last tooth is left to bill. Invented names only.
import { ok, finish, as, account, order, send, rows, workType, invoiceOf, inFigures, uuid, M5 } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), A = await account('مرکز الف', [{ w: w1, p: 1000000 }]), T3 = ['UR5', 'UR4', 'UR3'], T4 = T3.concat('UR2'), T5 = T4.concat('UR1'), edit = (lid, teeth) => as('sup', 'lab5', { op: 'edit', lid, x: { teeth } });
  const reissue = async l => { await M5('facDel', { id: rows(l).find(r => r.fac).fac }); await M5('facMake', { acct: A, ids: rows(l).map(r => r.id), disc: 0, title: 'فاکتور دوم', sendId: uuid() }); };
  const l = await order(A, 'جای دیگر', T3, w1); await send(l); await invoiceOf(l); let r = await edit(l, T4); ok(/1000000 هنوز حساب نشده/.test(inFigures(r.warn)), 'a fourth tooth: 1,000,000 is not billed', r); await M5('madd', { lid: l, p: 1000000, q: 1, note: 'دندان چهارم' }); await reissue(l);
  r = await edit(l, T5); ok(/1 ردیف دستی \(جمع 1000000\).*فقط 1000000 هنوز حساب نشده/.test(inFigures(r.warn)), 'after the new invoice, a fifth tooth: the manual row is named and only 1,000,000 is left', r); ok(rows(l).reduce((s, x) => s + x.total, 0) === 4000000, 'the invoiced rows are not changed', rows(l));
  r = await edit(l, T4); ok(/چیزی کم نیست/.test(inFigures(r.warn)), 'the fifth tooth taken off again: nothing is missing', r);
  const k = await order(A, 'جای دیگر', T3, w1); await send(k); await M5('madd', { lid: k, p: 300000, q: 1, note: 'کار اضافه' }); await invoiceOf(k); await reissue(k); r = await edit(k, T4); ok(/1000000 هنوز حساب نشده/.test(inFigures(r.warn)) && !/ردیف دستی \(جمع/.test(inFigures(r.warn)), 'no difference before the new invoice: an earlier manual row is not named', r);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
