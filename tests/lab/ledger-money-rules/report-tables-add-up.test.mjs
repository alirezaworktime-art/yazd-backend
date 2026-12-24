// lab summary report: «مبلغ فاکتور» of the tables by work type and by account is every ledger row dated in the range, so each table adds up to the total
// «فاکتور صادرشده» — also for an order that was received before the range and sent inside it, for a manual row billed to another account, and for the
// general discount of an issued invoice. The counts of orders stay the orders received in the range. Invented names only.
import { h, ok, finish, L5, M5, account, order, send, rows, uuid, workType } from '../../harness/lab-ledger-setup.mjs';
try {
  const w1 = await workType('کار یک'), w2 = await workType('کار دو');
  const A = await account('مرکز الف', [{ w: w1, p: 1000000 }, { w: w2, p: 500000 }]), B = await account('مرکز ب', [{ w: w1, p: 1000000 }]);
  const rep = async (from, to) => { const j = await M5('report', { from, to }), pick = T => Object.fromEntries(T.map(x => [x.k, [x.n, x.amt]])), sum = T => T.reduce((s, x) => s + x.amt, 0);
    return { n: j.n, invN: j.invN, invSum: j.invSum, wt: pick(j.byWt), ac: pick(j.byAc), wtSum: sum(j.byWt), acSum: sum(j.byAc) }; };
  const d0 = h.today();
  // day 0: an order of 3 teeth is received; 3 days later it is sent (its ledger row is dated day 3) and a second order is received and sent
  const o1 = await order(A, 'مرکز الف', ['UR5', 'UR4', 'UR3'], w1); await h.travel(3); const d3 = h.today(); await send(o1);
  const o2 = await order(A, 'مرکز الف', ['UL5', 'UL4'], w2); await send(o2);
  ok(rows(o1)[0].day === d3 && rows(o1)[0].total === 3000000 && rows(o2)[0].total === 1000000, 'setup: rows of 3,000,000 and 1,000,000, both dated the day they were sent', [rows(o1)[0].day, rows(o1)[0].total, rows(o2)[0].total]);
  let r = await rep(d3, d3);
  ok(r.invSum === 4000000 && r.n === 1, 'the day of sending: 1 order received, 4,000,000 invoiced', [r.n, r.invSum]);
  ok(r.acSum === r.invSum && r.ac['مرکز الف'][1] === 4000000 && r.ac['مرکز الف'][0] === 1, 'by account: adds up to the total; the account has 1 order of the range and 4,000,000', r.ac);
  ok(r.wtSum === r.invSum && r.wt['کار یک'][1] === 3000000 && r.wt['کار یک'][0] === 0 && r.wt['کار دو'][1] === 1000000 && r.wt['کار دو'][0] === 1, 'by work type: adds up; the earlier order is a line with 0 orders and 3,000,000', r.wt);
  r = await rep(d0, d0); ok(r.invSum === 0 && r.acSum === 0 && r.wtSum === 0 && r.n === 1 && r.wt['کار یک'][0] === 1, 'the day of receiving: 1 order, no amount', [r.wt, r.invSum]);
  r = await rep(d0, d3); ok(r.invSum === 4000000 && r.acSum === 4000000 && r.wtSum === 4000000 && r.n === 2 && r.wt['کار یک'][0] === 1 && r.wt['کار یک'][1] === 3000000, 'both days: 2 orders, each amount once', [r.wt, r.ac]);
  // a manual row of the first order billed to another account counts for that account
  await M5('madd', { lid: o1, acct: B, p: 200000, q: 1, note: 'سهم مرکز دیگر', sendId: uuid() }); r = await rep(d3, d3);
  ok(r.invSum === 4200000 && r.acSum === r.invSum && r.wtSum === r.invSum && r.ac['مرکز ب'][1] === 200000 && r.ac['مرکز ب'][0] === 0 && r.ac['مرکز الف'][1] === 4000000, 'a manual row billed to another account counts for that account (200,000)', r.ac);
  // an issued invoice with a general discount: the discount row is in the total and in both tables
  const f = await L5('facMake', { acct: A, ids: [rows(o1)[0].id, rows(o2)[0].id], disc: 300000, title: 'فاکتور آزمون', sendId: uuid() }); r = await rep(d3, d3);
  ok(f.ok !== false && r.invSum === 3900000, 'an issued invoice with a discount of 300,000: 3,900,000 invoiced', [f, r.invSum]);
  ok(r.acSum === r.invSum && r.ac['مرکز الف'][1] === 3700000, 'by account: the discount is taken from its account (3,700,000)', r.ac);
  ok(r.wtSum === r.invSum && r.wt['تخفیف کلی فاکتور'] && r.wt['تخفیف کلی فاکتور'][1] === -300000, 'by work type: the discount has its own line (-300,000) and the table adds up', r.wt);
} catch (e) { console.log('ERR', e.stack); ok(false, 'no error'); }
finish();
