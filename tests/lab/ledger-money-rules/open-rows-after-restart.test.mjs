// lab ledger: the order comes back, is started again in another shape and is sent. The automatic pricing at sending has no reader, so it never takes an amount away: an amount agreed by
// hand stays and «نظارت» says so, and rows returned from an invoice stay beside the row of the later teeth. The next edit prices the order in its present shape, every tooth once. Invented names only.
import { h, ok, finish, as, L5, M5, account, send, rows, workType, orderInParts, restart, invoiceOf } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), A = await account('مرکز الف', [{ w: w1, p: 1000000 }]), B = await account('مرکز ب', [{ w: w1, p: 2000000 }]), C = await account('مرکز ج');
  const T4 = ['UR5', 'UR4', 'UR3', 'UR2'], S = [['UR5', 'UR4'], ['UR3']], sum = l => rows(l).reduce((s, x) => s + x.total, 0), edit = (who, lid, x) => as(who, 'lab5', { op: 'edit', lid, x }), events = l => h.sql(`select detail from lab_ev where lab='${l}' and act='mrow' and uname='خودکار'`);
  for (const [name, again] of [['divided anew', [['UR5'], ['UR4', 'UR3']]], ['whole', null]]) {
    const l = await orderInParts(A, 'جای دیگر', w1, S); await send(l); const R = rows(l); await M5('mset', { id: R[0].id, p: 800000 }); await M5('mset', { id: R[1].id, dpct: 10 }); if (sum(l) !== 2500000) throw new Error('setup ' + sum(l));
    await restart(l, w1, again); await send(l); ok(sum(l) === 2500000, name + ', sent again: the agreed price (1,600,000) and the discount (900,000) stay', rows(l).map(x => [x.part, x.total]));
    ok(events(l).some(e => /۲٬۵۰۰٬۰۰۰/.test(e.detail) && /تقسیم دیگری/.test(e.detail)), name + ': «نظارت» names the amount that stayed', events(l));
    const r = await edit('sup', l, { teeth: T4, pon: [] }); ok(sum(l) === 4000000 && /۱٬۶۰۰٬۰۰۰/.test(r.warn || '') && /۹۰۰٬۰۰۰/.test(r.warn || ''), name + ', then a 4th tooth: the list price in the present shape, and the person is told both amounts that went', [r.warn, sum(l)]);
  }
  { const l = await orderInParts(A, 'جای دیگر', w1, S); await send(l); await restart(l, w1); await send(l); ok(sum(l) === 3000000 && rows(l).length === 1 && !events(l).length, 'nothing agreed: one row of the whole order, no event', rows(l).map(x => x.total)); }
  // the parts were invoiced, the later tooth is on a row of its own, and the invoiced rows are returned from the invoice
  const back = async () => { const l = await orderInParts(A, 'جای دیگر', w1, S); await send(l); await invoiceOf(l); await restart(l, w1); await edit('sup', l, { teeth: T4 }); for (const x of rows(l).filter(x => x.fac)) await M5('facUnrow', { id: x.fac, row: x.id }); if (sum(l) !== 4000000) throw new Error('setup ' + sum(l)); return l; };
  let l = await back(); await send(l); ok(sum(l) === 4000000, 'returned from the invoice, then sent: 4 teeth = 4,000,000, not only the later tooth', rows(l).map(x => [x.part, x.total]));
  l = await back(); await edit('sup', l, { pon: ['UR4'] }); ok(sum(l) === 4000000, 'returned, then only a pontic set: 4,000,000', rows(l).map(x => [x.part, x.total]));
  l = await back(); await edit('recep', l, { acct: B }); ok(sum(l) === 4000000 && rows(l).every(x => x.acct === B), 'returned, then another account by reception (unit price kept): 4,000,000 on it', rows(l).map(x => [x.part, x.total]));
  l = await back(); let r = await edit('sup', l, { acct: C }); ok(sum(l) === 4000000 && rows(l).every(x => x.acct === C) && /قیمت ندارد/.test(r.warn || ''), 'returned, then an account without a price: 4,000,000 stays, on it, with a warning', [r.warn, rows(l).map(x => [x.part, x.total])]);
  r = await edit('sup', l, { acct: A }); ok(sum(l) === 4000000 && rows(l).length === 1 && r.priced === 1, 'then back: one row of 4,000,000', rows(l).map(x => [x.part, x.total]));
  l = await back(); await L5('inv', { lid: l, force: 1 }); ok(sum(l) === 4000000, 'returned, then priced again from the list: 4,000,000', rows(l).map(x => [x.part, x.total]));
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
