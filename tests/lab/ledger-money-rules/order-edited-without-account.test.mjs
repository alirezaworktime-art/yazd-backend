// lab ledger: the account of an order is taken away (and none is found by its doctor or clinic), the order is edited, and an account is set again. The ledger row stays on the account it is on and
// follows the teeth and the work there; every answer says the order has no account. An invoiced row is never changed, but the difference is named. Invented names only.
import { ok, finish, as, M5, account, order, send, rows, workType, orderInParts, invoiceOf, namedGap, uuid } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), w2 = await workType('کار دو'), A = await account('مرکز الف', [{ w: w1, p: 1000000 }, { w: w2, p: 1500000 }]), B = await account('مرکز ب', [{ w: w1, p: 2000000 }]), T3 = ['UR5', 'UR4', 'UR3'], T4 = T3.concat('UR2');
  const sum = l => rows(l).reduce((s, x) => s + x.total, 0), on = l => [...new Set(rows(l).map(x => x.acct))], edit = (who, lid, x) => as(who, 'lab5', { op: 'edit', lid, x }), says = r => /طرف حساب ندارد/.test(r.warn || '') && /«مرکز الف»/.test(r.warn) && !r.priced;
  const away = async (who, l) => { const n = sum(l), r = await edit(who, l, { acct: '', doc: 'پزشک ناشناس' }); ok(sum(l) === n && on(l).join() === A && says(r), who + ': account taken away: ' + n + ' stays on the first account, and the answer says so', [r, sum(l)]); };
  for (const who of ['recep', 'sup']) {
    let l = await order(A, 'جای دیگر', T3, w1), r; await send(l); await away(who, l);
    r = await edit(who, l, { teeth: T4 }); ok(sum(l) === 4000000 && on(l).join() === A && says(r), who + ': a 4th tooth without an account: 4,000,000', [r, sum(l)]);
    r = await edit(who, l, { acct: A }); ok(sum(l) === 4000000 && !r.warn && r.priced === 1, who + ': the account set again: 4,000,000', [r, sum(l)]);
    l = await order(A, 'جای دیگر', T3, w1); await send(l); await away(who, l); await edit(who, l, { teeth: T3.slice(0, 2) }); r = await edit(who, l, { acct: B }); ok(sum(l) === (who === 'sup' ? 4000000 : 2000000) && on(l).join() === B, who + ': a tooth taken off, then another account: 2 teeth on it, at the unit price the same edit gives with an account', [r, sum(l)]);
    l = await order(A, 'جای دیگر', T3, w1); await send(l); await invoiceOf(l); r = await edit(who, l, { acct: '', doc: 'پزشک ناشناس' }); r = await edit(who, l, { teeth: T4 }); ok(sum(l) === 3000000 && namedGap(r.warn) === 1000000, who + ': the row is in an issued invoice: 1,000,000 not billed is named', r);
  }
  // the work type by the supervisor, the account by reception
  let l = await order(A, 'جای دیگر', T3, w1), r; await send(l); await away('recep', l); r = await edit('sup', l, { wtid: w2 }); ok(sum(l) === 4500000 && says(r), 'another work type without an account: 3 x 1,500,000', [r, sum(l)]);
  r = await edit('recep', l, { acct: A }); ok(sum(l) === 4500000 && r.priced === 1, 'then the account: 4,500,000', [r, sum(l)]);
  // an agreed unit price is not lost by taking the account away
  l = await order(A, 'جای دیگر', T3, w1); await send(l); await M5('mset', { id: rows(l)[0].id, p: 800000 }); await away('sup', l); await edit('sup', l, { teeth: T4 }); ok(sum(l) === 3200000, 'an agreed unit price of 800,000: 4 x 800,000', sum(l));
  l = await orderInParts(A, 'جای دیگر', w1, [['UR5', 'UR4'], ['LL3']]); await send(l); await away('recep', l); await edit('recep', l, { teeth: ['UR5', 'UR4', 'LL3', 'LL4'] }); ok(sum(l) === 4000000 && rows(l).length === 2, 'an order in parts: the tooth is on the row of its part', rows(l).map(x => [x.part, x.total]));
  // invoiced on the first account, moved to the second with its manual row, then without an account: the manual row stays on the second
  l = await order(A, 'جای دیگر', T3, w1); await send(l); await invoiceOf(l); await M5('madd', { lid: l, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() }); await edit('sup', l, { acct: B }); await edit('sup', l, { acct: '', doc: 'پزشک ناشناس' }); await edit('sup', l, { teeth: T4 }); ok(rows(l).map(x => [x.acct, x.total].join()).join(' ') === [A, 3000000].join() + ' ' + [B, 400000].join(), 'the invoiced row stays on the first account, the manual row on the second', rows(l).map(x => [x.acct, x.total]));
  // no row of its own: an edit makes none on an account that was taken away
  l = await order(A, 'جای دیگر', T3, w1); await M5('madd', { lid: l, p: 400000, q: 1, note: 'اضافه کار', sendId: uuid() }); await edit('sup', l, { acct: '', doc: 'پزشک ناشناس' }); r = await edit('sup', l, { teeth: T4 }); ok(r.ok === true && rows(l).length === 1 && sum(l) === 400000, 'only a manual row: no row is made', [r, rows(l).map(x => [x.kind, x.total])]);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
