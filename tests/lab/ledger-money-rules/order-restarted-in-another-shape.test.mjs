// lab ledger: an order comes back, is started again in another shape (parts, or whole) and is sent or edited. Its open rows of the earlier shape give way to rows of the new one, priced from
// the list; when the amount is another one, the answer says from what to what. At an account without a price for the work the earlier rows keep their amount, with a warning (owner, 2026-12-24),
// not a row of 0. Rows returned from an invoice stay beside the row that was made meanwhile for a later tooth; every tooth is billed once. Invented names only.
import { h, ok, finish, as, L5, M5, account, send, rows, order, workType, orderInParts, restart, invoiceOf } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), w2 = await workType('کار دو'), A = await account('مرکز الف', [{ w: w1, p: 1000000 }, { w: w2, p: 1500000 }]), B = await account('مرکز ب', [{ w: w1, p: 2000000 }]), C = await account('مرکز ج');
  const P = [['UR5', 'UR4'], ['UR3']], T3 = P.flat(), T4 = T3.concat('UR2'), sum = l => rows(l).reduce((s, x) => s + x.total, 0), at = l => rows(l).map(x => [x.part || 'whole', x.total, x.acct === A ? 'A' : x.acct === B ? 'B' : 'C', x.note]);
  const edit = (who, lid, x) => as(who, 'lab5', { op: 'edit', lid, x }), says = (r, ...a) => a.every(v => (r.warn || '').includes(v)), sent = async l => { await send(l); return L5('inv', { lid: l }); }, events = l => h.sql(`select detail from lab_ev where lab='${l}' and act='mrow' and uname='خودکار'`).map(e => e.detail);

  // an account without a price list: the amount typed by hand stays, whole to parts and parts to whole, when sent and after an edit
  let l = await order(C, 'جای دیگر', T3, w1); await send(l); await M5('inv', { lid: l }); await M5('mset', { id: rows(l)[0].id, p: 3000000, q: 1 }); ok(sum(l) === 3000000, 'setup: account without a list, 3,000,000 typed', at(l));
  await restart(l, w1, P); let r = await sent(l); ok(sum(l) === 3000000 && rows(l).length === 1 && says(r, 'قیمت ندارد', '۳٬۰۰۰٬۰۰۰'), 'started again in two parts and sent: 3,000,000 stays, with a warning, no rows of 0', [at(l), r]); ok(events(l).length === 1 && /قیمت ندارد/.test(events(l)[0]) && events(l)[0].includes('۳٬۰۰۰٬۰۰۰'), 'nobody reads the answer at sending: «نظارت» has it', events(l));
  r = await edit('sup', l, { teeth: T4 }); ok(sum(l) === 3000000 && says(r, 'قیمت ندارد', '۳٬۰۰۰٬۰۰۰') && !r.priced, 'then a tooth: 3,000,000 stays, with the warning', [at(l), r]);
  r = await L5('inv', { lid: l, force: 1 }); ok(sum(l) === 3000000 && says(r, 'قیمت ندارد'), 'then «محاسبه‌ی دوباره از لیست قیمت», which has none: the same', [at(l), r]);
  r = await edit('sup', l, { acct: A }); ok(sum(l) === 4000000 && rows(l).length === 2 && rows(l).every(x => x.acct === A) && says(r, '۳٬۰۰۰٬۰۰۰', '۴٬۰۰۰٬۰۰۰'), 'then an account with a price: two rows, 4 teeth = 4,000,000, and the answer names both amounts', [at(l), r]);
  l = await orderInParts(A, 'جای دیگر', w1, P); await send(l); await edit('sup', l, { acct: C }); await restart(l, w1); r = await sent(l);
  ok(sum(l) === 3000000 && rows(l).length === 2 && rows(l).every(x => x.acct === C) && says(r, 'قیمت ندارد', '۳٬۰۰۰٬۰۰۰'), 'two parts on an account without a price, started again whole and sent: 3,000,000 stays', [at(l), r]);
  l = await orderInParts(A, 'جای دیگر', w1, P); await send(l); await restart(l, w1); r = await edit('recep', l, { acct: C });
  ok(sum(l) === 3000000 && rows(l).every(x => x.acct === C && (x.note || '').split('قیمت ندارد').length === 2) && says(r, 'قیمت ندارد'), 'started again whole, then moved to the account without a price: 3,000,000 on it, with the note once', [at(l), r]);

  // with a price: the present shape, once; nothing is said when the amount is the same
  l = await orderInParts(A, 'جای دیگر', w1, P); await send(l); await restart(l, w1); r = await sent(l); ok(sum(l) === 3000000 && rows(l).length === 1 && !r.warn, 'nothing agreed, whole: one row of 3,000,000, no warning', [at(l), r]);
  l = await orderInParts(A, 'جای دیگر', w1, P); await send(l); await M5('mset', { id: rows(l)[0].id, p: 800000 }); await restart(l, w1); r = await L5('inv', { lid: l, force: 1 });
  ok(sum(l) === 3000000 && rows(l).length === 1 && says(r, '۲٬۶۰۰٬۰۰۰', '۳٬۰۰۰٬۰۰۰'), 'a unit price of 800,000 agreed on a part, whole and priced: 3,000,000, and the answer says it was 2,600,000', [at(l), r]);

  l = await orderInParts(A, 'جای دیگر', w1, P); await send(l); await M5('mset', { id: rows(l)[0].id, p: 800000 }); await restart(l, w2); await send(l); ok(sum(l) === 4500000 && events(l).length === 1 && says({ warn: events(l)[0] }, '۲٬۶۰۰٬۰۰۰', '۴٬۵۰۰٬۰۰۰'), 'the same with another work type, sent: 3 x 1,500,000, and «نظارت» names both amounts', [at(l), events(l)]);
  // the parts are in an invoice, a later tooth gets a row of its own, and the invoiced rows come back from the invoice
  const back = async () => { const l = await orderInParts(A, 'جای دیگر', w1, P); await send(l); await invoiceOf(l); await restart(l, w1); await edit('sup', l, { teeth: T4 }); for (const x of rows(l).filter(x => x.fac)) await M5('facUnrow', { id: x.fac, row: x.id }); if (sum(l) !== 4000000) throw new Error('setup ' + sum(l)); return l; };
  l = await back(); await send(l); r = await L5('inv', { lid: l }); ok(sum(l) === 4000000 && !r.warn, 'returned from the invoice, then sent: 4 teeth = 4,000,000, not only the later tooth', [at(l), r]);
  l = await back(); r = await edit('sup', l, { pon: ['UR4'] }); ok(sum(l) === 4000000 && rows(l).length === 1, 'returned, then only a pontic set: one row of 4,000,000', [at(l), r]);
  l = await back(); r = await edit('recep', l, { acct: B }); ok(sum(l) === 4000000 && rows(l).every(x => x.acct === B), 'returned, then another account by reception (unit price kept): 4,000,000 on it', [at(l), r]);
  l = await back(); r = await edit('sup', l, { acct: B }); ok(sum(l) === 8000000 && rows(l).every(x => x.acct === B) && says(r, '۴٬۰۰۰٬۰۰۰', '۸٬۰۰۰٬۰۰۰'), 'returned, then another account by the supervisor: 4 x 2,000,000', [at(l), r]);
  l = await back(); r = await L5('inv', { lid: l, force: 1 }); ok(sum(l) === 4000000 && rows(l).length === 1, 'returned, then priced again from the list: 4,000,000', [at(l), r]);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
