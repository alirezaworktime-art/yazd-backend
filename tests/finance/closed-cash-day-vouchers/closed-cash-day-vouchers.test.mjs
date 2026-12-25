// closed-cash-day-vouchers.test.mjs (server): an accountant's own voucher on the cash account (transfer to the bank, payment from the box, receipt into
// the box, manual voucher, a cheque issued for the box) dated on a day whose cash box is already closed — and the voiding of such a voucher, also
// of one the close had counted — moves that day's stored expected cash and difference by the same amount, like a payment or an expense of a closed
// day; the counted cash never changes and ledger 1101 of that day keeps = the counted cash. A voucher that does not touch the cash account, an
// opening-balance voucher and a repeated request move nothing. A first close whose opening was never entered follows a transfer out of the box too
// when no cash was recorded before that day (ledger cash = the box after the next close); with cash recorded before it the day is left for a close
// with the opening (the page then says to close it again), or until the day before it is closed. A void takes back what the voucher did. The closed day is given to the cash screen with rows that add up to its expected cash
// (cashDay), also after a cash expense dated on it. Fails on the code that left the closed day as it was (ledger ≠ counted by the amount).
import * as A from '../../harness/audit/A.mjs';
const { uuid } = A; let h = await A.start(); const M = 1e6; let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const pay = (id, amount) => h.call('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'آزمون', note: '' }, sendId: uuid() });
const row = d => h.sql(`select * from cash where day='${d}'`)[0];
const led = async d => { await h.must('accountant', 'finSync', {}); return Number(h.sql(`select coalesce(sum(l.dr)-sum(l.cr),0) b from fin_line l where l.live=1 and l.acc='1101' and l.day<='${d}'`)[0].b) };
/* the closed day as the cash screen gets it: its rows add up to its expected cash */
const rowsAddUp = async d => { const c = (await h.must('accountant', 'cashDay', { day: d })).closed || {}, n = v => Number(v) || 0; return [n(c.opening) + n(c.cashIn) - n(c.cashOut) - n(c.xOut) + n(c.xIn) + n(c.accIn) - n(c.accOut) === n(c.expected), { opening: c.opening, cashIn: c.cashIn, cashOut: c.cashOut, xOut: c.xOut, xIn: c.xIn, accIn: c.accIn, accOut: c.accOut, expected: c.expected }] };
const move = (m, sendId = uuid()) => h.call('accountant', 'finMove', { sendId, m, by: 'ح' }), voidDoc = did => h.call('accountant', 'finDocVoid', { did, note: 'آزمون' });
try {
  const a = await file('صندوق سند'), D0 = h.today(), C = 8 * M; await pay(a, 10 * M);
  const cat = await h.must('accountant', 'finCatalog', {}), bank = cat.banks.find(b => b.kind === 'bank').acc, bankId = cat.banks.find(b => b.kind === 'bank').id;
  /* a transfer recorded before the close: the close counts it */
  const pre = await move({ t: 'xfer', day: D0, amount: 2 * M, from: '1101', to: bank, desc: 'پیش از بستن' }); ok(pre.ok, 'a transfer of 2M to the bank before the close', pre);
  let r = await h.must('accountant', 'cashClose', { day: D0, counted: String(C), opening: '0', by: 'ح' }); ok(r.diff === 0, 'the day is closed: 8M expected, 8M counted', r);
  let exp = C;
  const same = async (mv, t, x) => { exp += mv; const c = row(D0), l = await led(D0); ok(c.counted === C && c.expected === exp && c.diff === C - exp && l === C, t, { want: exp, row: [c.expected, c.counted, c.diff], ledger: l, x });
    if (c.expected !== exp) exp = c.expected;
    const [sum, rows] = await rowsAddUp(D0); ok(sum, '   … and the rows of the closed day on the cash screen add up to its expected cash', rows) };
  /* each kind of voucher on the closed day, then voided */
  const sid = uuid(); r = await move({ t: 'xfer', day: D0, amount: 3 * M, from: '1101', to: bank, desc: 'واریز به بانک' }, sid); await same(-3 * M, 'a transfer of 3M out of the box on the closed day', r); const x1 = r.id;
  r = await move({ t: 'xfer', day: D0, amount: 3 * M, from: '1101', to: bank, desc: 'واریز به بانک' }, sid); await same(0, 'the same transfer sent again moves nothing', r);
  r = await voidDoc(x1); await same(3 * M, 'the transfer is voided', r); r = await voidDoc(x1); await same(0, 'voiding it again moves nothing', r);
  r = await move({ t: 'xfer', day: D0, amount: 1 * M, from: bank, to: '1101', fee: 0, desc: 'برداشت از بانک' }); await same(1 * M, 'a transfer of 1M into the box', r);
  r = await move({ t: 'pay', day: D0, amount: 1500000, acc: '6109', from: '1101', desc: 'پرداخت از صندوق' }); await same(-1500000, 'a payment of 1.5M from the box', r); const p1 = r.id;
  r = await move({ t: 'rcv', day: D0, amount: 700000, acc: '4104', from: '1101', desc: 'دریافت در صندوق' }); await same(700000, 'a receipt of 0.7M into the box', r);
  r = await move({ t: 'voucher', day: D0, desc: 'سند دستی', lines: [{ acc: bank, dr: 900000 }, { acc: '1101', cr: 900000 }] }); await same(-900000, 'a manual voucher: 0.9M credit of the cash account', r);
  r = await move({ t: 'voucher', day: D0, desc: 'سند دستی دو سطر', lines: [{ acc: '1101', dr: 400000 }, { acc: '1101', cr: 100000 }, { acc: bank, cr: 300000 }] }); await same(300000, 'a manual voucher with two cash lines: their net (0.3M in)', r);
  r = await voidDoc(p1); await same(1500000, 'the payment from the box is voided', r);
  /* a cash expense dated on the closed day: the day follows (as before) and its rows still add up */
  r = await h.call('accountant', 'expAdd', { sendId: uuid(), e: { day: D0, cat: 'supply', amount: 500000, pay: 'cash', note: 'آزمون' } }); await same(-500000, 'a cash expense of 0.5M dated on the closed day', r);
  /* vouchers that are not cash of the box */
  r = await move({ t: 'xfer', day: D0, amount: 2 * M, from: bank, to: '6109', desc: 'بدون صندوق' }); await same(0, 'a voucher that does not touch the cash account moves nothing', r);
  r = await move({ t: 'voucher', day: D0, open: 1, desc: 'افتتاحیه', lines: [{ acc: '1101', dr: 5 * M }, { acc: '3101', cr: 5 * M }] });
  { const c = row(D0); ok(c.expected === exp && c.diff === C - exp, 'an opening-balance voucher moves nothing (it is not cash of a day)', { r, row: [c.expected, c.diff] }); if (r.ok) await voidDoc(r.id); const c2 = row(D0); ok(c2.expected === exp, 'voiding it moves nothing', [c2.expected, exp]); }
  /* a cheque issued to fill the box (debit of the cash account), then voided */
  r = await h.call('accountant', 'finChqo', { sendId: uuid(), op: 'new', c: { no: '700123', bank: bankId, amount: 2 * M, day: D0, due: D0, acc: '1101', party: '', pname: 'صندوق', note: '' }, by: 'ح' }); await same(2 * M, 'a cheque issued for the box (2M debit of the cash account)', r);
  if (r.ok) { r = await h.call('accountant', 'finChqo', { op: 'void', id: r.id, by: 'ح' }); await same(-2 * M, 'the cheque is voided', r); }
  /* voiding the transfer the close had counted */
  r = await voidDoc(pre.id); await same(2 * M, 'the transfer the close had counted is voided: the day expects 2M more, the count stays', r);
  /* the next day opens with the counted cash */
  await h.travel(1); const D1 = h.today(); await pay(a, 3 * M); r = await h.must('accountant', 'cashDay', { day: D1 }); ok(r.opening === C && r.expected === C + 3 * M, 'the next day opens with the counted 8M', { opening: r.opening, expected: r.expected });
  /* the cash taken to the bank before the count and typed in afterwards with its true date: the shortage of that close goes away */
  r = await h.must('accountant', 'cashClose', { day: D1, counted: String(5 * M), by: 'ح' }); ok(r.diff === -6 * M, 'day two: 11M expected, 5M counted (6M went to the bank, not typed in yet): closed with a shortage of 6M', r);
  const short = async () => { await h.must('accountant', 'finSync', {}); return Number(h.sql("select coalesce(sum(l.dr)-sum(l.cr),0) b from fin_line l where l.live=1 and l.acc='6110' and l.day='" + D1 + "'")[0].b) };
  ok(await short() === 6 * M, 'the shortage of 6M of that day is in the books', await short());
  r = await move({ t: 'xfer', day: D1, amount: 6 * M, from: '1101', to: bank, desc: 'واریز به بانک' });
  { const c = row(D1), l = await led(D1), s = await short(); ok(r.ok && c.counted === 5 * M && c.expected === 5 * M && c.diff === 0 && l === 5 * M && s === 0, 'the transfer of 6M dated on that closed day: expected 5M, no difference, no shortage in the books, ledger cash = counted 5M', { r, row: [c.expected, c.counted, c.diff], ledger: l, shortage: s }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop();
/* the first close ever, closed without an entered opening (stored 0, not entered); no cash was recorded before that day */
h = await A.start();
try {
  const a = await file('صندوق اول'), D1 = h.today(), bank = (await h.must('accountant', 'finCatalog', {})).banks.find(b => b.kind === 'bank').acc, bal = acc => Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='${acc}'`)[0].b);
  await pay(a, 10 * M);
  let r = await h.must('accountant', 'cashClose', { day: D1, counted: String(10 * M), by: 'ح' }); ok(r.diff === 0 && row(D1).openIn === 0 && row(D1).opening === 0, 'first close ever, no opening entered: 10M expected, 10M counted', [r, row(D1)]);
  await h.travel(1); const D2 = h.today();
  r = await move({ t: 'xfer', day: D1, amount: 10 * M, from: '1101', to: bank, desc: 'واریز به بانک' });
  { const c = row(D1), l = await led(D1), [sum, rows] = await rowsAddUp(D1); ok(r.ok && c.counted === 10 * M && c.expected === 0 && c.diff === 10 * M && l === 10 * M && sum, 'a transfer of 10M out of the box dated on that day: the day follows (expected 0, 10M more), ledger cash of the day = the counted 10M, rows add up', { r, row: [c.expected, c.counted, c.diff], ledger: l, rows }); }
  await pay(a, 3 * M); r = await h.must('accountant', 'cashClose', { day: D2, counted: String(3 * M), by: 'ح' }); await h.must('accountant', 'finSync', {});
  ok(r.opening === 10 * M && bal('1101') === 3 * M && bal('6110') + bal('4104') === 0, 'the next day, closed with the 3M in the box: ledger cash = the box (3M); the two differences of the transfer typed on the earlier day cancel', { r, cash: bal('1101'), shortage: bal('6110'), surplus: -bal('4104') });
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop();
/* the same first close with cash recorded before that day: the opening 0 nobody entered may have held it, so a transfer out of the box moves nothing;
   the cash screen shows the rows of the close and a stored expected cash that differs from today's (it says to close the day again) */
h = await A.start();
try {
  const a = await file('صندوق قبلی'), bank = (await h.must('accountant', 'finCatalog', {})).banks.find(b => b.kind === 'bank').acc; await pay(a, 4 * M); await h.travel(1); const E = h.today(); await pay(a, 10 * M);
  let r = await h.must('accountant', 'cashClose', { day: E, counted: String(10 * M), by: 'ح' }); ok(r.diff === 0 && row(E).openIn === 0, 'first close with 4M of an earlier day in the books, no opening entered: 10M expected, 10M counted', [r, row(E)]);
  r = await move({ t: 'xfer', day: E, amount: 4 * M, from: '1101', to: bank, desc: 'واریز پول روز قبل' });
  { const c = row(E), l = await led(E), d = await h.must('accountant', 'cashDay', { day: E }); ok(r.ok && c.expected === 10 * M && c.diff === 0 && l === 10 * M, 'the 4M taken to the bank typed afterwards: the day is left as it is, ledger cash = the counted 10M', { r, row: [c.expected, c.diff], ledger: l });
    ok(d.expected === 6 * M && d.closed.expected === 10 * M && Number(d.closed.xOut) === 0, 'the cash screen: the rows of the close, and an expected cash that differs from today\'s', { live: d.expected, closed: [d.closed.expected, d.closed.xOut] }); }
  r = await voidDoc(r.id); { const c = row(E); ok(r.ok && c.expected === 10 * M && c.diff === 0, 'that transfer voided: the day is left as it is again', { r, row: [c.expected, c.diff] }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop();
/* a transfer that moved the first closed day is voided after cash of an earlier day was typed in: the void takes back exactly what the transfer did */
h = await A.start();
try {
  const a = await file('صندوق برگشت'), bank = (await h.must('accountant', 'finCatalog', {})).banks.find(b => b.kind === 'bank').acc, D0 = h.today(); await h.travel(1); const D1 = h.today(); await pay(a, 10 * M);
  await h.must('accountant', 'cashClose', { day: D1, counted: String(10 * M), by: 'ح' }); await h.travel(1);
  const x = await move({ t: 'xfer', day: D1, amount: 10 * M, from: '1101', to: bank, desc: 'اشتباه' }); ok(x.ok && row(D1).expected === 0 && row(D1).diff === 10 * M, 'a transfer of 10M by mistake: the first closed day follows', { x, row: row(D1) });
  let r = await h.call('accountant', 'expAdd', { sendId: uuid(), e: { day: D0, cat: 'supply', amount: 200000, pay: 'cash', note: 'آزمون' } }); ok(r.ok, 'a cash expense dated before the first close is typed in', r);
  r = await voidDoc(x.id); ok(r.ok && row(D1).expected === 10 * M && row(D1).diff === 0, 'the transfer is voided: expected 10M again, no difference', { r, row: row(D1) });
  r = await voidDoc(x.id); ok(row(D1).expected === 10 * M, 'voiding it again moves nothing', row(D1));
  /* the day closed again counts a transfer itself; the void of that one moves the new close once */
  const y = await move({ t: 'xfer', day: D1, amount: 3 * M, from: '1101', to: bank, desc: 'واریز' }); r = await h.must('accountant', 'cashClose', { day: D1, counted: String(7 * M), opening: '0', by: 'ح' }); ok(r.diff === 0 && row(D1).expected === 7 * M, 'closed again with the opening: the 3M transfer is counted by the close', { y, r, row: row(D1) });
  r = await voidDoc(y.id); ok(r.ok && row(D1).expected === 10 * M && row(D1).diff === -3 * M, 'that transfer voided: 10M expected, 3M short', row(D1));
  /* a transfer the earlier version recorded after the close never moved the day: neither does its void */
  const z = await move({ t: 'xfer', day: D1, amount: 2 * M, from: '1101', to: bank, desc: 'قدیمی' }); h.sql(`update cash set expected=${10 * M}, diff=${-3 * M}, laterVouchers=null where day='${D1}'`);
  r = await voidDoc(z.id); ok(r.ok && row(D1).expected === 10 * M && row(D1).diff === -3 * M, 'a transfer recorded by the earlier version after the close, voided now: the day it never moved stays', row(D1));
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop();
/* the day before the first close is closed afterwards: the first close then has a counted opening, so a transfer out of the box dated on it moves it —
   one typed after that close, and one typed before it (left out until then) */
for (const typedFirst of [false, true]) { h = await A.start();
  try {
    const a = await file('صندوق دو روز'), bank = (await h.must('accountant', 'finCatalog', {})).banks.find(b => b.kind === 'bank').acc, D0 = h.today(), bal = acc => Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='${acc}'`)[0].b), tag = typedFirst ? 'typed before the earlier day is closed: ' : 'typed after the earlier day is closed: ';
    await pay(a, 4 * M); await h.travel(1); const D1 = h.today(); await pay(a, 10 * M); await h.must('accountant', 'cashClose', { day: D1, counted: String(10 * M), by: 'ح' }); await h.travel(1);
    let x; const xfer = async () => { x = await move({ t: 'xfer', day: D1, amount: 4 * M, from: '1101', to: bank, desc: 'واریز پول روز قبل' }); };
    if (typedFirst) { await xfer(); ok(x.ok && row(D1).expected === 10 * M, tag + 'the 4M transfer is left out (no counted opening yet)', row(D1)); }
    await h.must('accountant', 'cashClose', { day: D0, counted: String(4 * M), by: 'ح' }); if (!typedFirst) await xfer();
    const c = row(D1), l = await led(D1); ok(x.ok && c.opening === 4 * M && c.expected === 10 * M && c.diff === 0 && l === 10 * M, tag + 'opening 4M (counted), 4M to the bank: expected 10M, no difference, ledger cash = counted', { row: c, l });
    await h.must('accountant', 'finSync', {}); ok(row(D1).expected === 10 * M, tag + 'the sync leaves it so', row(D1));
    await pay(a, 1 * M); await h.must('accountant', 'cashClose', { day: h.today(), counted: String(11 * M), by: 'ح' }); await h.must('accountant', 'finSync', {}); ok(bal('1101') === 11 * M && bal('6110') === 0 && bal('4104') === 0, tag + 'after the next close ledger cash = the 11M in the box, no shortage, no surplus', [bal('1101'), bal('6110'), bal('4104')]);
    const v = await voidDoc(x.id); ok(v.ok && row(D1).expected === 14 * M && row(D1).diff === -4 * M, tag + 'the transfer voided: 14M expected', { v, row: row(D1) });
  } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
  h.stop(); }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
