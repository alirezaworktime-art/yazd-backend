// lab ledger: an order's row that is already in an issued invoice is never changed. When the supervisor then adds or removes a tooth, changes the work type
// or the account, or asks for the row to be priced again from the list, the answer must say so with the amount that is now missing or too much; before, the
// answer was a plain success and the page said the amount was counted again. An order whose row is still open follows the teeth as before. The amount named
// is what the same edit by the same person makes of an open row: lab reception keeps the unit price of the row, the supervisor prices from the list. Invented names only.
import { h, uuid, ok, finish, as, M5, account, order, rows, owed, workType } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), w2 = await workType('کار دو');
  const A = await account('مرکز الف', [{ w: w1, p: 1000000, b: 200000 }, { w: w2, p: 1500000 }]), B = await account('مرکز ب', [{ w: w1, p: 2000000 }]), C = await account('مرکز ج');
  const T3 = ['UR5', 'UR4', 'UR3'], T4 = T3.concat(['UR2']), T5 = T4.concat(['UR1']);
  const issued = async () => { const lid = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid }); const i = rows(lid)[0]; const f = await M5('facMake', { acct: A, ids: [i.id], disc: 0, title: 'فاکتور آزمون', sendId: uuid() }); return { lid, row: i.id, fac: f.id, no: h.sql(`select no from lab_fac where id='${f.id}'`)[0].no }; };
  const same = (o, t) => { const R = rows(o.lid); ok(R.length === 1 && R[0].id === o.row && R[0].total === 3200000 && R[0].acct === A && !!R[0].fac && R[0].L[0].q === 3, t + ': the issued row is untouched (3,200,000, 3 units, account A)', R.map(x => [x.total, x.acct === A, !!x.fac, x.L[0].q])); };

  // a tooth added, then another: the gap is counted from the invoice, with the invoice's unit price
  let o = await issued(); ok(rows(o.lid)[0].total === 3200000, 'setup: 3 teeth = 3 x 1,000,000 + 200,000');
  let r = await as('sup', 'lab5', { op: 'edit', lid: o.lid, x: { teeth: T4, pon: [] } });
  ok(r.ok === true && !r.priced && /فاکتور صادرشده/.test(r.warn || '') && (r.warn || '').includes('۱٬۰۰۰٬۰۰۰ هنوز حساب نشده') && (r.warn || '').includes('شماره‌ی ' + Number(o.no).toLocaleString('fa-IR')), 'a 4th tooth on an invoiced order: warning with 1,000,000 not billed and the invoice number', r);
  ok(/ردیف دستی/.test(r.warn || ''), 'the warning says how to bill the difference', r.warn); same(o, '4th tooth');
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
  ok(/طرف حساب قبلی ماند/.test(r.warn || '') && (r.warn || '').includes('با لیست قیمت طرف حساب تازه ۶٬۰۰۰٬۰۰۰ می‌شود'), 'account changed on an invoiced order: the row stays, and the price of the new account (6,000,000) is named', r.warn);
  ok(!/ردیف دستی|هنوز حساب نشده/.test(r.warn || '') && /محاسبه‌ی دوباره از لیست قیمت/.test(r.warn || ''), 'no manual row is proposed for a row billed to the first account; the way to correct it is named', r.warn); same(o, 'account');
  // the way the warning names: the row is returned from the invoice and priced again from the list, and it is on the new account with its price
  const owedA = owed(A); await M5('facUnrow', { id: o.fac, row: o.row }); r = await as('sup', 'lab5', { op: 'inv', lid: o.lid, force: 1 }); let R = rows(o.lid);
  ok(r.ok === true && !r.warn && R.length === 1 && R[0].acct === B && R[0].total === 6000000 && !R[0].fac && owed(A) === owedA - 3200000, 'returned from the invoice and priced again: 6,000,000 on the new account, nothing left on the first', [r, R.map(x => [x.acct === B, x.total, !!x.fac]), owed(A)]);
  // moved to an account that has no price for the work: the row stays and no amount is named
  o = await issued(); r = await as('sup', 'lab5', { op: 'edit', lid: o.lid, x: { acct: C } });
  ok(/طرف حساب قبلی ماند/.test(r.warn || '') && /طرف حساب تازه برای این کار قیمت ندارد/.test(r.warn || '') && !/می‌شود|هنوز حساب نشده|بیشتر حساب شده/.test(r.warn || '') && /محاسبه‌ی دوباره از لیست قیمت/.test(r.warn || ''), 'moved to an account without a price: the warning says so and names no amount', r.warn); same(o, 'account without a price');
  // the way it names: returned from the invoice and asked from the list, the row goes to the new account with its amount (owner, 2026-12-24: the amount stays, with a warning), not with 0
  const owedA2 = owed(A); await M5('facUnrow', { id: o.fac, row: o.row }); r = await as('sup', 'lab5', { op: 'inv', lid: o.lid, force: 1 }); R = rows(o.lid);
  ok(r.ok === true && R.length === 1 && R[0].acct === C && R[0].total === 3200000 && owed(A) === owedA2 - 3200000 && /قیمت ندارد/.test(r.warn || '') && (r.warn || '').includes('۳٬۲۰۰٬۰۰۰'), 'returned from the invoice and asked from a list that has no price: 3,200,000 stays, on the new account, with a warning', [r, R.map(x => [x.acct === C, x.total])]);
  // an open row whose work gets a type without a price in the list of the same account: the answer says what the amount of the row is now
  const w9 = await workType('کار بی‌قیمت'), open9 = async who => { const l = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid: l }); const x = await as(who, 'lab5', { op: 'edit', lid: l, x: { wtid: w9 } }); return [x, rows(l)[0].total]; };
  let q = await open9('sup'); ok(q[1] === 0 && !q[0].priced && /«کار بی‌قیمت» قیمت ندارد/.test(q[0].warn || '') && (q[0].warn || '').includes('از ۳٬۲۰۰٬۰۰۰ به ۰ رسید'), 'work type without a price set by the supervisor: the answer says 3,200,000 became 0', q);
  q = await open9('recep'); ok(q[1] === 3200000 && !q[0].priced && /«کار بی‌قیمت» قیمت ندارد/.test(q[0].warn || '') && (q[0].warn || '').includes('(۳٬۲۰۰٬۰۰۰) عوض نشد'), 'the same by lab reception: the answer says 3,200,000 stayed', q);
  // «محاسبه‌ی دوباره از لیست قیمت» on a row that is in an issued invoice: the answer says that it was not priced again
  o = await issued(); r = await as('sup', 'lab5', { op: 'inv', lid: o.lid, force: 1 });
  ok(r.ok === true && /فاکتور صادرشده/.test(r.warn || '') && /اول ردیف را از فاکتور برگردانید/.test(r.warn || ''), 'priced again from the list on an invoiced row: the answer says the row did not change', r); same(o, 'priced again');
  // a row with two lines that share the units (2 + 1): the difference is counted from the order before the edit, not from the first line
  let l2 = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid: l2 }); let i2 = rows(l2)[0];
  await M5('invSet', { id: i2.id, lines: [Object.assign({}, i2.L[0], { q: 2 }), { t: 'واحد سوم', q: 1, u: 'tooth', p: 1000000 }], disc: 0, note: '' }); i2 = rows(l2)[0];
  await M5('facMake', { acct: A, ids: [i2.id], disc: 0, title: 'فاکتور آزمون', sendId: uuid() }); r = await as('sup', 'lab5', { op: 'edit', lid: l2, x: { teeth: T4, pon: [] } });
  ok(i2.total === 3200000 && (r.warn || '').includes('۱٬۰۰۰٬۰۰۰ هنوز حساب نشده') && (r.warn || '').includes('پیش از این ویرایش ۳ واحد بود و الان ۴ واحد است'), 'units split over two lines: one more tooth is 1,000,000 not billed', [i2.total, r.warn]);
  // with the value-added tax on, the amount named is the line's, and the warning says it is before the tax
  await M5('setSave', { x: { vat: 9 } }); o = await issued(); r = await as('sup', 'lab5', { op: 'edit', lid: o.lid, x: { teeth: T4, pon: [] } }); await M5('setSave', { x: { vat: 0 } });
  ok(rows(o.lid)[0].total === 3488000 && (r.warn || '').includes('۱٬۰۰۰٬۰۰۰ (پیش از تخفیف و ارزش افزوده‌ی ردیف) هنوز حساب نشده'), 'tax 9%: 1,000,000 before the tax is not billed, and the warning says so', [rows(o.lid)[0].total, r.warn]);
  // the warning and the ledger rule agree for the person who edits. Lab reception keeps the unit price of the row: 3 x 1,000,000 with the base fee of the new
  // work (0) = 3,000,000 on an open row, so on an invoiced row 200,000 is billed too much; the supervisor prices from the list: 4,500,000, so 1,300,000 is not billed
  const openRow = async () => { const lid = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid }); return lid; }, own = lid => rows(lid).filter(x => !x.kind)[0];
  let lo = await openRow(); r = await as('recep', 'lab5', { op: 'edit', lid: lo, x: { wtid: w2 } }); ok(r.ok === true && own(lo).total === 3000000, 'reception changes the work type of an open row: 3,000,000 (unit price kept)', [r, own(lo).total]);
  o = await issued(); r = await as('recep', 'lab5', { op: 'edit', lid: o.lid, x: { wtid: w2 } });
  ok(/نوع کار عوض شد/.test(r.warn || '') && (r.warn || '').includes('۲۰۰٬۰۰۰ بیشتر حساب شده') && !/هنوز حساب نشده|ردیف دستی/.test(r.warn || ''), 'reception changes the work type of an invoiced row: the warning names the same difference (200,000 too much), not the list price', r.warn); same(o, 'work type by reception');
  lo = await openRow(); r = await as('sup', 'lab5', { op: 'edit', lid: lo, x: { wtid: w2 } }); ok(r.ok === true && own(lo).total === 4500000, 'the supervisor changes the work type of an open row: 4,500,000 from the list (the difference the warning names above: 1,300,000)', [r, own(lo).total]);
  // the account changed by lab reception: an open row keeps its amount on the new account; for an invoiced row the warning names that amount, and the list price of the correction it proposes
  lo = await openRow(); r = await as('recep', 'lab5', { op: 'edit', lid: lo, x: { acct: B } }); ok(r.ok === true && own(lo).total === 3200000 && own(lo).acct === B, 'reception changes the account of an open row: 3,200,000 stays, on the new account', [r, own(lo).total, own(lo).acct === B]);
  o = await issued(); r = await as('recep', 'lab5', { op: 'edit', lid: o.lid, x: { acct: B } });
  ok(/طرف حساب قبلی ماند/.test(r.warn || '') && (r.warn || '').includes('با قیمت واحد همین ردیف ۳٬۲۰۰٬۰۰۰ می‌شود') && (r.warn || '').includes('با لیست قیمت طرف حساب تازه ۶٬۰۰۰٬۰۰۰ می‌شود'), 'reception changes the account of an invoiced row: the kept amount (3,200,000) and the list price of the new account (6,000,000) are both named', r.warn); same(o, 'account by reception');
  // units split over two lines (2 + 1) and the work type changed: only the own line is priced again, on an open row and in the warning alike
  const split = async () => { const lid = await openRow(), i = own(lid); await M5('invSet', { id: i.id, lines: [Object.assign({}, i.L[0], { q: 2 }), { t: 'واحد سوم', q: 1, u: 'tooth', p: 1000000 }], disc: 0, note: '' }); return lid; };
  lo = await split(); r = await as('sup', 'lab5', { op: 'edit', lid: lo, x: { wtid: w2 } }); ok(own(lo).total === 4000000, 'two lines, open row, work type changed by the supervisor: 2 x 1,500,000 + the second line 1,000,000 = 4,000,000 (800,000 more)', [r, own(lo).total, own(lo).L]);
  lo = await split(); await M5('facMake', { acct: A, ids: [own(lo).id], disc: 0, title: 'فاکتور آزمون', sendId: uuid() }); r = await as('sup', 'lab5', { op: 'edit', lid: lo, x: { wtid: w2 } });
  ok(own(lo).total === 3200000 && (r.warn || '').includes('۸۰۰٬۰۰۰ هنوز حساب نشده'), 'two lines, invoiced row, work type changed by the supervisor: 800,000 not billed', [own(lo).total, r.warn]);
  lo = await split(); r = await as('recep', 'lab5', { op: 'edit', lid: lo, x: { wtid: w2 } }); ok(own(lo).total === 3000000, 'two lines, open row, work type changed by reception: 2 x 1,000,000 + 1,000,000 = 3,000,000 (200,000 less)', [r, own(lo).total, own(lo).L]);
  lo = await split(); await M5('facMake', { acct: A, ids: [own(lo).id], disc: 0, title: 'فاکتور آزمون', sendId: uuid() }); r = await as('recep', 'lab5', { op: 'edit', lid: lo, x: { wtid: w2 } });
  ok(own(lo).total === 3200000 && (r.warn || '').includes('۲۰۰٬۰۰۰ بیشتر حساب شده'), 'two lines, invoiced row, work type changed by reception: 200,000 billed too much', [own(lo).total, r.warn]);
  // lab reception may not change an invoiced order's teeth (unchanged rule)
  o = await issued(); r = await as('recep', 'lab5', { op: 'edit', lid: o.lid, x: { teeth: T4, pon: ['UR2'] } }); ok(r.ok === false && /فقط سرپرست/.test(r.error || ''), 'reception is still refused on an invoiced order', r);
  // an open row follows the teeth, and the answer says the amount was counted again
  const lid = await order(A, 'مرکز الف', T3, w1); await M5('inv', { lid });
  r = await as('recep', 'lab5', { op: 'edit', lid, x: { teeth: T4, pon: ['UR2'] } }); ok(r.ok === true && r.priced === 1 && !r.warn && rows(lid)[0].total === 4200000, 'open row: one more tooth = 4,200,000, answer marked as priced', [r, rows(lid)[0].total]);
  // an order with no ledger row yet: nothing was priced
  const lid0 = await order(A, 'مرکز الف', T3, w1); r = await as('sup', 'lab5', { op: 'edit', lid: lid0, x: { teeth: T4, pon: [] } }); ok(r.ok === true && !r.priced && !r.warn && rows(lid0).length === 0, 'no ledger row yet: the answer does not claim a new amount', r);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
