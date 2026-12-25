// lab ledger: an order whose row was made, or put in an issued invoice, comes back from the clinic and is started again in another shape (whole, in parts, or divided
// anew). Every edit that makes the work cost something else than what is billed is answered with the amount, as for an order of the same shape, and the row of a
// part is not taken for the row of another part of the new division. Invented names only.
import { h, ok, finish, as, M5, account, order, send, rows, workType, orderInParts, restart, invoiceOf, inFigures, namedGap, uuid } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), w2 = await workType('کار دو');
  const A = await account('مرکز الف', [{ w: w1, p: 1000000 }, { w: w2, p: 1500000 }]), B = await account('مرکز ب', [{ w: w1, p: 2000000 }]);
  const T3 = ['UR5', 'UR4', 'UR3'], T4 = T3.concat('UR2'), T2 = T3.slice(0, 2), S = [['UR5', 'UR4'], ['UR3']], S2 = [['UR5'], ['UR4', 'UR3']];
  const edit = (lid, x, who = 'sup') => as(who, 'lab5', { op: 'edit', lid, x }), own = lid => rows(lid).filter(x => !x.kind), sum = lid => own(lid).reduce((s, x) => s + x.total, 0), on = (lid, a) => own(lid).filter(x => x.acct === a).reduce((s, x) => s + x.total, 0);
  const make = async (first, again, inv) => { const lid = first ? await orderInParts(A, 'جای دیگر', w1, first) : await order(A, 'جای دیگر', T3, w1); await send(lid); if (sum(lid) !== 3000000) throw new Error('setup ' + sum(lid)); if (inv) await invoiceOf(lid); await restart(lid, w1, again); return lid; };
  // the invoiced row(s) of 3,000,000 against the order's new shape
  for (const [name, first, again] of [['whole, then in parts', null, S], ['in parts, then whole', S, null], ['parts 2+1, then divided anew 1+2', S, S2]]) {
    let lid = await make(first, again, true), n0 = own(lid).length, r = await edit(lid, { teeth: T4, pon: [] });
    ok(sum(lid) - 3000000 + namedGap(r.warn) === 1000000, name + ': a 4th tooth is billed by a new row or named as not billed (1,000,000)', [r.warn, sum(lid)]);
    lid = await make(first, again, true); r = await edit(lid, { teeth: T2, pon: [] }); ok(namedGap(r.warn) === -1000000 && sum(lid) === 3000000 && own(lid).length === n0, name + ': a tooth removed: 1,000,000 billed too much, the invoiced rows untouched', [r.warn, sum(lid)]);
    lid = await make(first, again, true); r = await edit(lid, { wtid: w2 }); ok(namedGap(r.warn) === 1500000 && /نوع کار عوض شد/.test(r.warn || ''), name + ': work type changed: 1,500,000 not billed', r.warn);
    r = await edit(lid, { teeth: T2, pon: [] }); ok(namedGap(r.warn) === 0 && !/هنوز حساب نشده|بیشتر حساب شده/.test(r.warn || ''), name + ': then 2 teeth: 2 x 1,500,000 = the invoice', r.warn);
    lid = await make(first, again, true); await M5('madd', { lid, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() }); r = await edit(lid, { acct: B });
    ok(on(lid, A) === 3000000 && inFigures(r.warn).includes('کل کار الان 6000000 می‌شود') && /در فاکتور طرف حساب قبلی ماند/.test(r.warn || '') && /۱ ردیف دستی این سفارش \(جمع ۴۰۰٬۰۰۰\) هم به طرف حساب تازه رفت/.test(r.warn || ''), name + ': account changed: the 3,000,000 left on the first account and the manual row are both named', r.warn);
    lid = await make(first, again, true); r = await as('sup', 'lab5', { op: 'inv', lid, force: 1 }); ok(r.ok === true && /فاکتور صادرشده/.test(r.warn || '') && /از فاکتور برگردانید/.test(r.warn || '') && sum(lid) === 3000000, name + ': priced again from the list: the answer says nothing changed', r);
    // the way the warning names: returned from the invoice, priced again
    lid = await make(first, again, true); r = await edit(lid, { teeth: T4.concat('UR1'), pon: [] }); for (const x of own(lid).filter(x => x.fac)) await M5('facUnrow', { id: x.fac, row: x.id }); r = await as('sup', 'lab5', { op: 'inv', lid, force: 1 }); ok(r.ok === true && sum(lid) === 5000000 && !r.warn, name + ': returned from the invoice and priced again: 5 teeth = 5,000,000', [r, own(lid).map(x => [x.part, x.total])]);
    r = await edit(lid, { note: 'یادداشت' }); ok(r.ok === true && !r.warn, name + ': an edit without money: no warning', r);
    // open rows: priced again in the new shape
    lid = await make(first, again, false); await send(lid); ok(sum(lid) === 3000000, name + ': open rows, sent again: 3,000,000', own(lid).map(x => [x.part, x.total])); r = await edit(lid, { teeth: T4, pon: [] }); ok(sum(lid) === 4000000 && r.priced === 1, name + ': open rows, a 4th tooth: 4,000,000', [r, own(lid).map(x => [x.part, x.total])]);
  }
  let lid, r;
  // the same division started again keeps its rows, with a price agreed by hand
  lid = await orderInParts(A, 'جای دیگر', w1, S); await send(lid); await M5('mset', { id: own(lid)[0].id, p: 900000, q: 2, mat: 0 }); await restart(lid, w1, [S[1], S[0]]); await send(lid); ok(own(lid).map(x => x.total).join() === '1800000,1000000', 'the same parts started again, in another order: the agreed price stays', own(lid).map(x => x.total));
  await restart(lid, w1, S2); r = await edit(lid, { pon: ['UR4'] }); ok(sum(lid) === 3000000 && (r.warn || '').includes('۱٬۸۰۰٬۰۰۰') && /مبلغ دستی آن را در ردیف تازه بنویسید/.test(r.warn || ''), 'divided anew: priced from the list, and the row with the agreed price is named', [r.warn, own(lid).map(x => x.total)]);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
