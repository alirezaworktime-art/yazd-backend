// lab ledger: an order's row that is already in an issued invoice is never changed. When the supervisor then adds or removes a tooth, changes the work type
// or the account, the answer must say so with the amount that is now missing or too much; before, the answer was a plain success and the page said the
// amount was counted again. An order whose row is still open follows the teeth as before. Invented names only.
import { h, uuid, ok, finish, as, M5, account, order, rows, workType } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), w2 = await workType('کار دو');
  const A = await account('مرکز الف', [{ w: w1, p: 1000000, b: 200000 }, { w: w2, p: 1500000 }]), B = await account('مرکز ب', [{ w: w1, p: 2000000 }]);
  const T3 = ['UR5', 'UR4', 'UR3'], T4 = T3.concat(['UR2']), T5 = T4.concat(['UR1']);
  const issued = async () => { const lid = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid }); const i = rows(lid)[0]; const f = await M5('facMake', { acct: A, ids: [i.id], disc: 0, title: 'فاکتور آزمون', sendId: uuid() }); return { lid, row: i.id, no: h.sql(`select no from lab_fac where id='${f.id}'`)[0].no }; };
  const same = (o, t) => { const R = rows(o.lid); ok(R.length === 1 && R[0].id === o.row && R[0].total === 3200000 && R[0].acct === A && !!R[0].fac && R[0].L[0].q === 3, t + ': the issued row is untouched (3,200,000, 3 units, account A)', R.map(x => [x.total, x.acct === A, !!x.fac, x.L[0].q])); };

  // a tooth added, then another: the gap is counted from the invoice, with the invoice's unit price
  let o = await issued(); ok(rows(o.lid)[0].total === 3200000, 'setup: 3 teeth = 3 x 1,000,000 + 200,000');
  let r = await as('sup', 'lab5', { op: 'edit', lid: o.lid, x: { teeth: T4, pon: [] } });
  ok(r.ok === true && !r.priced && /فاکتور صادرشده/.test(r.warn || '') && (r.warn || '').includes('۱٬۰۰۰٬۰۰۰ هنوز حساب نشده') && (r.warn || '').includes('شماره‌ی ' + Number(o.no).toLocaleString('fa-IR')), 'a 4th tooth on an invoiced order: warning with 1,000,000 not billed and the invoice number', r);
  ok(/ردیف دستی/.test(r.warn || ''), 'the warning says how to bill the difference', r.warn); same(o, '4th tooth'); console.log('     ' + r.warn);
  r = await as('sup', 'lab5', { op: 'edit', lid: o.lid, x: { teeth: T5, pon: [] } });
  ok((r.warn || '').includes('۲٬۰۰۰٬۰۰۰ هنوز حساب نشده') && (r.warn || '').includes('۳ واحد') && (r.warn || '').includes('۵ واحد'), 'a 5th tooth: the gap to the invoice is 2 units = 2,000,000', r.warn); same(o, '5th tooth');
  r = await as('sup', 'lab5', { op: 'edit', lid: o.lid, x: { pon: ['UR1'] } });
  ok(r.ok === true && !r.warn && !r.priced, 'only a base turned into a pontic (same units): no warning, and no claim of a new amount', r);
  // a tooth removed
  o = await issued(); r = await as('sup', 'lab5', { op: 'edit', lid: o.lid, x: { teeth: ['UR5', 'UR4'], pon: [] } });
  ok((r.warn || '').includes('۱٬۰۰۰٬۰۰۰ بیشتر حساب شده') && !/ردیف دستی/.test(r.warn || ''), 'a tooth removed from an invoiced order: 1,000,000 billed too much', r.warn); same(o, 'tooth removed');
  // the work type changed: the new list price against the invoice
  o = await issued(); r = await as('sup', 'lab5', { op: 'edit', lid: o.lid, x: { wtid: w2 } });
  ok(/نوع کار عوض شد/.test(r.warn || '') && (r.warn || '').includes('۱٬۳۰۰٬۰۰۰ هنوز حساب نشده'), 'work type changed on an invoiced order: 3 x 1,500,000 against 3,200,000 = 1,300,000 not billed', r.warn); same(o, 'work type');
  // the account changed: the row stays on the invoice of the first account
  o = await issued(); r = await as('sup', 'lab5', { op: 'edit', lid: o.lid, x: { acct: B } });
  ok(/طرف حساب قبلی ماند/.test(r.warn || '') && (r.warn || '').includes('۲٬۸۰۰٬۰۰۰ هنوز حساب نشده'), 'account changed on an invoiced order: the row stays, 6,000,000 against 3,200,000', r.warn); same(o, 'account');
  // lab reception may not change an invoiced order's teeth (unchanged rule)
  o = await issued(); r = await as('recep', 'lab5', { op: 'edit', lid: o.lid, x: { teeth: T4, pon: ['UR2'] } }); ok(r.ok === false && /فقط سرپرست/.test(r.error || ''), 'reception is still refused on an invoiced order', r);
  // an open row follows the teeth, and the answer says the amount was counted again
  const lid = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid });
  r = await as('recep', 'lab5', { op: 'edit', lid, x: { teeth: T4, pon: ['UR2'] } }); ok(r.ok === true && r.priced === 1 && !r.warn && rows(lid)[0].total === 4200000, 'open row: one more tooth = 4,200,000, answer marked as priced', [r, rows(lid)[0].total]);
  // an order with no ledger row yet: nothing was priced
  const lid0 = await order(A, 'مرکز الف', T3, w1); r = await as('sup', 'lab5', { op: 'edit', lid: lid0, x: { teeth: T4, pon: [] } }); ok(r.ok === true && !r.priced && !r.warn && rows(lid0).length === 0, 'no ledger row yet: the answer does not claim a new amount', r);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
