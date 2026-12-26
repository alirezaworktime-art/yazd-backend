// lab ledger: an invoiced order is edited (the answer names the difference), its row is returned from the invoice, and the order is edited again before anyone prices it: the row then
// has what all the edits make of a row that was never invoiced. A manual row already written for the difference is named when the row gets the difference too. Invented names only.
import { h, uuid, ok, finish, as, L5, M5, account, order, send, rows, workType, invoiceOf, inFigures } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), w2 = await workType('کار دو'), A = await account('مرکز الف', [{ w: w1, p: 1000000 }, { w: w2, p: 1500000 }]), B = await account('مرکز ب', [{ w: w1, p: 2000000 }]);
  const T3 = ['UR5', 'UR4', 'UR3'], T4 = T3.concat('UR2'), edit = (who, lid, x) => as(who, 'lab5', { op: 'edit', lid, x }), own = l => rows(l).filter(x => !x.kind)[0], unrow = async l => { const x = own(l); await M5('facUnrow', { id: x.fac, row: x.id }); };
  const invoiced = async () => { const l = await order(A, 'جای دیگر', T3, w1); await send(l); await invoiceOf(l); return l; };
  for (const [name, first, who, then, want, acct] of [['work type by the supervisor, then a 4th tooth', { wtid: w2 }, 'sup', { teeth: T4 }, 6000000, A], ['the same, the tooth by reception', { wtid: w2 }, 'recep', { teeth: T4 }, 6000000, A], ['account B, then a 4th tooth', { acct: B }, 'sup', { teeth: T4 }, 8000000, B], ['a 4th tooth, then account B by reception', { teeth: T4 }, 'recep', { acct: B }, 4000000, B], ['a 4th tooth, then only a pontic', { teeth: T4 }, 'sup', { pon: ['UR3'] }, 4000000, A]]) {
    const l = await invoiced(), t = await order(A, 'جای دیگر', T3, w1); await send(t); await edit('sup', l, first); await edit('sup', t, first); await unrow(l); ok(own(l).total === 3000000, name + ': the return itself changes no amount', own(l).total);
    const r = await edit(who, l, then); await edit(who, t, then); ok(own(l).total === want && own(t).total === want && own(l).acct === acct && r.priced === 1 && !r.warn, name + ': ' + want + ', as a row that was never invoiced', [r, own(l).total, own(t).total]); }
  // an amount written by hand after the return is kept: the kept calculation belongs to the invoiced amounts only
  { const l = await invoiced(); await edit('sup', l, { wtid: w2 }); await unrow(l); await M5('mset', { id: own(l).id, p: 1400000 }); await edit('sup', l, { teeth: T4 }); ok(own(l).total === 5600000, 'unit price of 1,400,000 written after the return: 4 x 1,400,000', own(l).total); }
  // the difference was billed by a manual row, then the row is returned and priced again too
  const hand = async () => { const l = await invoiced(); await edit('sup', l, { teeth: T4 }); await M5('madd', { lid: l, p: 1000000, q: 1, note: 'دندان چهارم', sendId: uuid() }); await unrow(l); return l; };
  let l = await hand(), r = await L5('inv', { lid: l, force: 1 }); ok(own(l).total === 4000000 && inFigures(r.warn).includes('1 ردیف دستی (جمع 1000000)') && /دو بار حساب شده/.test(r.warn), 'priced again from the list: the manual row of 1,000,000 for the same tooth is named', r);
  r = await L5('inv', { lid: l, force: 1 }); ok(!r.warn, 'priced once more: said once', r);
  l = await hand(); r = await edit('sup', l, { teeth: T4.concat('UR1') }); ok(own(l).total === 5000000 && inFigures(r.warn).includes('1 ردیف دستی (جمع 1000000)') && !r.priced, 'the same by an edit', r);
  l = await invoiced(); await M5('madd', { lid: l, p: 200000, q: 1, note: 'اضافه کار', sendId: uuid() }); await unrow(l); r = await L5('inv', { lid: l, force: 1 }); ok(!r.warn, 'no edit after the invoice: a manual row is no doubt', r);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
