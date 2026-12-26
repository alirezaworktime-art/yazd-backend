// lab ledger: when lab reception edits an order, its row keeps the agreed unit price. A price by tooth cannot be counted by jaw or by item (nor the other way round): then the amount
// stays and the answer says so. The supervisor's change of the work type or the account takes the price of the list. Invented names only.
import { ok, finish, as, account, order, send, rows, workType, invoiceOf, inFigures, M5 } from '../../harness/lab-ledger-setup.mjs';
try {
  const crown = await workType('کار دندانی'), denture = await workType('کار فکی'), T10 = ['UR5', 'UR4', 'UR3', 'UR2', 'UR1', 'UL1', 'UL2', 'UL3', 'UL4', 'UL5'], T3 = T10.slice(0, 3), T4 = T10.slice(0, 4);
  const A = await account('مرکز الف', [{ w: crown, p: 1000000 }, { w: denture, p: 4000000, u: 'jaw' }]), B = await account('مرکز ب', [{ w: crown, p: 5000000, u: 'jaw' }]);
  const edit = (who, lid, x) => as(who, 'lab5', { op: 'edit', lid, x }), total = l => rows(l)[0].total, made = async (teeth, wt) => { const l = await order(A, 'جای دیگر', teeth, wt); await send(l); return l; }, told = (r, n) => !r.priced && inFigures(r.warn).includes('مبلغ قبلی (' + n + ') عوض نشد');
  for (const [name, teeth, from, to, stays, list] of [['jaw to tooth, 10 teeth', T10, denture, crown, 4000000, 10000000], ['tooth to jaw, 3 teeth', T3, crown, denture, 3000000, 4000000]]) {
    const l = await made(teeth, from), r = await edit('recep', l, { wtid: to }); ok(total(l) === stays && told(r, stays), name + ': reception changes the work type, ' + stays + ' stays with a warning', [r, total(l)]);
    const k = await made(teeth, from), s = await edit('sup', k, { wtid: to }); ok(total(k) === list && s.priced === 1 && !s.warn, name + ': the supervisor gets the price of the list, ' + list, [s, total(k)]); }
  { const l = await made(T3, crown); await edit('recep', l, { acct: B }); ok(total(l) === 3000000, 'moved to an account with a price by jaw: 3,000,000 stays', total(l)); let r = await edit('recep', l, { teeth: T4 }); ok(total(l) === 3000000 && told(r, 3000000), 'a tooth added there: 3,000,000 stays with a warning', [r, total(l)]);
    r = await edit('recep', l, { acct: A }); ok(total(l) === 4000000 && r.priced === 1, 'back on the account with a price by tooth, the added tooth counts: 4,000,000', [r, total(l)]); }
  { const l = await made(T3, crown), r = await edit('recep', l, { acct: B, teeth: T4 }); ok(total(l) === 3000000 && told(r, 3000000), 'account and teeth in one edit: 3,000,000 stays with a warning', [r, total(l)]); }
  { const l = await made(T3, crown); await edit('recep', l, { acct: B }); await M5('mset', { id: rows(l)[0].id, q: 1, p: 5000000 }); await edit('recep', l, { teeth: T3.concat('LL3') }); ok(total(l) === 10000000, 'the row corrected by hand to the units and the price of the list follows the teeth: two jaws, 10,000,000', total(l)); }
  { const l = await made(T10, denture); await invoiceOf(l); const r = await edit('recep', l, { wtid: crown }); ok(total(l) === 4000000 && /نوع کار عوض شد/.test(r.warn) && !/هنوز حساب نشده|بیشتر حساب شده/.test(r.warn), 'the row in an issued invoice: the change is named, without an amount nobody can know', r); }
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
