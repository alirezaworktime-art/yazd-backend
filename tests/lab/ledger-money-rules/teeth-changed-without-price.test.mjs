// lab ledger: on an account without a price the row keeps its amount (owner, 2026-12-24), also when teeth are added there. When lab reception then sets an account that has a price,
// the unit price stays and all the teeth count, also those added in between. Invented names only.
import { ok, finish, as, account, order, send, rows, workType } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), A = await account('مرکز الف', [{ w: w1, p: 1000000, b: 200000 }]), C = await account('مرکز ج'), T3 = ['UR5', 'UR4', 'UR3'], edit = (who, lid, x) => as(who, 'lab5', { op: 'edit', lid, x }), total = l => rows(l)[0].total;
  for (const who of ['recep', 'sup']) for (const [teeth, want] of [[T3.concat('UR2', 'UR1'), 5200000], [T3.slice(0, 2), 2200000], [null, 3200000]]) { const l = await order(A, 'جای دیگر', T3, w1); await send(l); await edit(who, l, { acct: C }); if (teeth) await edit(who, l, { teeth }); ok(total(l) === 3200000, who + ': on the account without a price 3,200,000 stays', total(l));
    const r = await edit(who, l, { acct: A }); ok(total(l) === want && r.priced === 1 && !/قیمت ندارد/.test(rows(l)[0].note || ''), who + ': back on the account with a price, ' + (teeth ? teeth.length : 3) + ' teeth: ' + want, [r, total(l)]); }
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
