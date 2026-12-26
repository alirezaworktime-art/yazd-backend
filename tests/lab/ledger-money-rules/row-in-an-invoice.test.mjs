// lab ledger: an order's row that is in an issued invoice is never changed. After an edit of the order the answer says what the invoice does not have (a tooth more or less, another work type,
// another account), with the invoice's number and its units, and names the manual rows of the order; the page does not say that the amount was counted again. Nothing is said when nothing about
// the money changed. The way the answer names works: the row is returned from the invoice and priced again from the list. Invented names only.
import { h, uuid, ok, finish, as, L5, M5, account, order, rows, owed, send, workType, orderInParts, restart, invoiceOf, inFigures } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), w2 = await workType('کار دو'), A = await account('مرکز الف', [{ w: w1, p: 1000000, b: 200000 }, { w: w2, p: 1500000 }]), B = await account('مرکز ب', [{ w: w1, p: 2000000 }]), C = await account('مرکز ج');
  const T3 = ['UR5', 'UR4', 'UR3'], T4 = T3.concat('UR2'), T5 = T4.concat('UR1'), edit = (who, lid, x) => as(who, 'lab5', { op: 'edit', lid, x });
  const issued = async () => { const l = await order(A, 'جای دیگر', T3, w1); await M5('inv', { lid: l }); const fac = await invoiceOf(l); return { l, fac, row: rows(l)[0].id, no: h.sql(`select no from lab_fac where id='${fac}'`)[0].no }; };
  const same = o => { const R = rows(o.l).filter(x => !x.kind); return R.length === 1 && R[0].id === o.row && R[0].total === 3200000 && R[0].acct === A && !!R[0].fac; }, told = (o, r, ...a) => r.ok && !r.priced && a.concat('شماره‌ی ' + o.no + ' است').every(v => inFigures(r.warn).includes(v)), quiet = r => r.ok && !r.warn && !r.priced;

  let o = await issued(), r;
  for (const [who, teeth, n0, n1] of [['sup', T4, 3, 4], ['recep', T5, 4, 5], ['sup', ['UR5', 'UR4'], 5, 2]]) { r = await edit(who, o.l, { teeth }); ok(same(o) && told(o, r, `این کار ${n0} واحد بود و الان ${n1} واحد است؛ در فاکتور 3 واحد است`, 'ردیف دستی'), who + ', ' + n1 + ' teeth: the row stays, the answer names 3 units in the invoice and ' + n1, r); }
  r = await edit('recep', o.l, { teeth: T3 }); ok(same(o) && quiet(r), 'the teeth are as in the invoice again: nothing to say', r);
  r = await edit('sup', o.l, { pon: ['UR4'] }); ok(same(o) && quiet(r), 'only a pontic: nothing to say, and no claim of a new amount', r);
  await edit('sup', o.l, { teeth: T4 }); await M5('madd', { lid: o.l, p: 1000000, q: 1, note: 'دندان اضافه', sendId: uuid() }); r = await edit('sup', o.l, { teeth: T3 }); ok(same(o) && told(o, r, 'الان 3 واحد است', '1 ردیف دستی هم دارد (جمع 1000000)'), 'the 4th tooth was billed by a manual row and is taken off: the answer names the manual row', r);
  o = await issued(); r = await edit('sup', o.l, { wtid: w2 }); ok(same(o) && told(o, r, 'نوع کار عوض شد'), 'another work type: said', r);
  r = await L5('inv', { lid: o.l, force: 1 }); ok(same(o) && told(o, r, 'اول ردیف را از فاکتور برگردانید'), '«محاسبه‌ی دوباره از لیست قیمت»: the row stays, and the answer says so', r);
  o = await issued(); r = await edit('sup', o.l, { acct: B }); ok(same(o) && told(o, r, 'فاکتور به حساب «مرکز الف» است و سفارش به حساب «مرکز ب»', 'از فاکتور برگردانید'), 'another account: said with both accounts', r);
  r = await edit('sup', o.l, { pon: ['UR4'] }); ok(same(o) && quiet(r), 'then only a pontic: not said again', r);
  const a0 = owed(A); await M5('facUnrow', { id: o.fac, row: o.row }); r = await L5('inv', { lid: o.l, force: 1 }); ok(!r.warn && rows(o.l).length === 1 && rows(o.l)[0].total === 6000000 && rows(o.l)[0].acct === B && owed(A) === a0 - 3200000, 'returned from the invoice and priced again: 6,000,000 on the new account, nothing left on the first', [r, rows(o.l).map(x => x.total)]);
  o = await issued(); await edit('sup', o.l, { acct: C }); await M5('facUnrow', { id: o.fac, row: o.row }); r = await L5('inv', { lid: o.l, force: 1 }); ok(rows(o.l)[0].total === 3200000 && rows(o.l)[0].acct === C && /قیمت ندارد/.test(r.warn || ''), 'the same to an account without a price: 3,200,000 goes along, with the warning, not 0', [r, rows(o.l).map(x => x.total)]);

  // an order in two parts, and rows of an earlier shape: only the row whose teeth changed is named, and the later tooth of the order is on its own row
  let l = await orderInParts(A, 'جای دیگر', w1, [['UR5', 'UR4'], ['LL3']]); await send(l); await invoiceOf(l); r = await edit('recep', l, { teeth: ['UR5', 'UR4', 'LL3', 'LL4'] }); ok(r.ok && !r.priced && (r.warn || '').split('فاکتور صادرشده').length === 2 && inFigures(r.warn).includes('این کار 1 واحد بود و الان 2 واحد است؛ در فاکتور 1 واحد است'), 'in parts, a tooth more in the lower part: only that row is named', r);
  l = await orderInParts(A, 'جای دیگر', w1, [['UR5', 'UR4'], ['UR3']]); await send(l); await invoiceOf(l); await restart(l, w1); r = await edit('recep', l, { teeth: T4 }); ok(r.ok && !r.warn && rows(l).filter(x => !x.fac).map(x => x.total).join() === '1200000', 'both parts in an invoice, started again whole, a 4th tooth: it gets its own row (1 x 1,000,000 + 200,000), nothing to say about the invoice', [r, rows(l).map(x => [x.part, x.total])]);
  await invoiceOf(l); r = await edit('recep', l, { teeth: T5 }); ok(!r.priced && inFigures(r.warn).includes('این کار 1 واحد بود و الان 2 واحد است؛ در فاکتور 1 واحد است'), 'that row in an invoice too, a 5th tooth: 1 unit there, 2 now', r);
  // one amount for the whole work, typed on an account without a list
  l = await order(C, 'جای دیگر', T3, w1); await M5('inv', { lid: l }); await M5('mset', { id: rows(l)[0].id, q: 1, p: 3000000 }); await invoiceOf(l); r = await edit('recep', l, { teeth: T4 }); ok(rows(l)[0].total === 3000000 && inFigures(r.warn).includes('در فاکتور یک مبلغ برای کل کار است'), 'one amount for the whole work in the invoice, a tooth more: said', r);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
