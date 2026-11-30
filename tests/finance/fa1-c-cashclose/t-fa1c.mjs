// fa1 C-cashclose (audit ledger/1): the cash-box close counts accountant vouchers on the cash account, so no shortage / surplus is posted for money the ledger already has
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
const h = await A.start(); let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
const M = 1000000;
try {
  const name = 'بیمار صندوق', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  const pay = (kind, amount) => h.must('consultant', 'payAdd', { id, pid: uuid(), pay: { kind, pos: '', acct: '', part: 's', amount, by: 'مشاور', note: '' }, sendId: uuid() });
  const mv = m => h.must('accountant', 'finMove', { sendId: uuid(), m });
  const led = (D, acc) => h.sql(`select coalesce(sum(dr-cr),0) s from fin_line where live=1 and day='${D}' and acc='${acc}'`)[0].s;
  const cd = async (day) => h.call('accountant', 'cashDay', day ? { day } : {});

  // ---- the normal day (must not change): cash and card receipts, a cash expense and a bank expense from the simple form
  await pay('cash', 10 * M); await pay('card', 3 * M);
  const c0 = await cd(), D = c0.day, Y = new Date(Date.parse(D) - 864e5).toISOString().slice(0, 10);
  await h.must('accountant', 'expAdd', { sendId: uuid(), e: { day: D, cat: 'supply', amount: 1 * M, pay: 'cash', note: 'خرید نقدی' } });
  await h.must('accountant', 'expAdd', { sendId: uuid(), e: { day: D, cat: 'rent', amount: 4 * M, pay: 'bank', note: 'اجاره' } });
  const c1 = await cd();
  ok(c1.cashIn === 10 * M && c1.cardIn === 3 * M && c1.cashOut === 1 * M && c1.expected === 9 * M, 'normal day: cashIn 10M, cardIn 3M, cashOut 1M, expected 9M', c1);
  ok(c1.accIn === 0 && c1.accOut === 0 && Array.isArray(c1.accs) && c1.accs.length === 0, 'normal day: no accounting movement on the cash box', [c1.accIn, c1.accOut, c1.accs]);
  await h.must('accountant', 'finSync', {});
  const c2 = await cd();
  ok(c2.expected === 9 * M && c2.accIn === 0 && c2.accOut === 0 && c2.accs.length === 0, 'after finSync the automatic vouchers (pay, exp) are not counted a second time', [c2.expected, c2.accs]);
  ok(led(D, '1101') === 9 * M, 'ledger cash movement of the day = expected (9M)', led(D, '1101'));

  // ---- accountant-panel movements with the cash box as money account
  const cat = await h.must('accountant', 'finCatalog', {}), bank = ((cat.banks || []).find(b => b.kind === 'bank') || {}).acc;
  ok(!!bank && (cat.banks || []).some(b => b.acc === '1101' && b.kind === 'cash'), 'the accounting panel offers the cash box (1101) and a bank account', cat.banks);
  await mv({ t: 'pay', day: D, amount: 2 * M, from: '1101', acc: '6109', desc: 'هزینه از صندوق' });
  let c = await cd();
  ok(c.accOut === 2 * M && c.accIn === 0 && c.expected === 7 * M, 'payment from the cash box: expected 9M → 7M', [c.accIn, c.accOut, c.expected]);
  ok(c.cashIn === 10 * M && c.cashOut === 1 * M, 'receipts and cash expenses keep their own totals', [c.cashIn, c.cashOut]);
  ok(c.accs.length === 1 && c.accs[0].cr === 2 * M && c.accs[0].dr === 0 && c.accs[0].desc === 'هزینه از صندوق' && c.accs[0].no > 0, 'the movement is listed with its voucher number, description and amount', c.accs);
  await mv({ t: 'rcv', day: D, amount: 500000, to: '1101', acc: '4104', desc: 'دریافت متفرقه' });
  c = await cd(); ok(c.accIn === 500000 && c.expected === 7500000, 'misc receipt into the cash box: expected 7.5M', [c.accIn, c.expected]);
  await mv({ t: 'xfer', day: D, amount: 300000, from: bank, to: '1101' });
  c = await cd(); ok(c.accIn === 800000 && c.expected === 7800000, 'transfer bank → cash box: expected 7.8M', [c.accIn, c.expected]);
  await mv({ t: 'xfer', day: D, amount: 1 * M, from: '1101', to: bank, fee: 10000 });
  c = await cd(); ok(c.accOut === 3010000 && c.expected === 6790000 && c.accs.length === 4, 'transfer cash box → bank with fee: expected 6.79M, one line per voucher', [c.accOut, c.expected, c.accs.length]);

  // ---- neighbours that must not count
  await mv({ t: 'pay', day: D, amount: 700000, from: bank, acc: '6109', desc: 'از بانک' });
  await mv({ t: 'pay', day: Y, amount: 900000, from: '1101', acc: '6109', desc: 'دیروز' });
  await mv({ t: 'voucher', day: D, open: 1, desc: 'افتتاحیه', lines: [{ acc: '1101', dr: 5 * M }, { acc: '3101', cr: 5 * M }] });
  const v = await mv({ t: 'pay', day: D, amount: 400000, from: '1101', acc: '6109', desc: 'اشتباه' });
  c = await cd(); ok(c.accOut === 3410000 && c.expected === 6390000, 'before voiding, the fifth voucher counts', [c.accOut, c.expected]);
  await h.must('accountant', 'finDocVoid', { did: v.id, note: 'اشتباه ثبت شد' });
  c = await cd();
  ok(c.accIn === 800000 && c.accOut === 3010000 && c.expected === 6790000 && c.accs.length === 4, 'a bank payment, another day, the opening balance and a voided voucher do not count', [c.accIn, c.accOut, c.expected, c.accs.length]);
  const cy = await cd(Y); ok(cy.accOut === 900000 && cy.expected === -900000 && cy.cashIn === 0, 'the other day shows its own movement only', [cy.accOut, cy.expected]);

  // ---- closing with the true counted amount: no difference, no shortage / surplus voucher (the audit scenario)
  const cl = await h.must('accountant', 'cashClose', { day: D, counted: 6790000, note: '' });
  ok(cl.diff === 0, 'closing with the money really in the box gives diff 0', cl);
  await h.must('accountant', 'finSync', {});
  const row = h.sql(`select * from cash where day='${D}'`)[0];
  ok(row && row.diff === 0 && row.counted === 6790000 && row.cashIn === 10 * M && row.cashOut === 1 * M && row.cardIn === 3 * M, 'stored close row: diff 0, receipt / expense columns as before', row);
  ok(h.sql(`select count(*) n from fin_doc where src='cash' and st='ok'`)[0].n === 0, 'no «بستن صندوق» voucher is posted', 0);
  ok(led(D, '6110') === 0 && led(D, '4104') === -500000, 'no shortage (6110); 4104 holds only the misc receipt', [led(D, '6110'), led(D, '4104')]);
  ok(led(D, '1101') - 5 * M === 6790000, 'ledger cash movement of the day (without the opening balance) = money in the box', led(D, '1101'));
  ok(led(D, '6109') === 2 * M + 700000, 'the expense is booked once', led(D, '6109'));

  // ---- a real shortage still works as before, and its own voucher is not counted as a movement
  const cl2 = await h.must('accountant', 'cashClose', { day: D, counted: 6690000, note: 'کم' });
  ok(cl2.diff === -100000, 'a real shortage of 100,000 is still found', cl2);
  await h.must('accountant', 'finSync', {});
  ok(led(D, '6110') === 100000 && h.sql(`select count(*) n from fin_doc where src='cash' and st='ok'`)[0].n === 1, 'the shortage voucher is posted once (6110 = 100,000)', led(D, '6110'));
  c = await cd();
  ok(c.expected === 6790000 && c.accs.length === 4 && c.closed && c.closed.diff === -100000 && c.closed.counted === 6690000, 'after the close voucher, expected and the list stay the same', [c.expected, c.accs.length, c.closed]);
  const cl3 = await h.must('accountant', 'cashClose', { day: D, counted: 6990000, note: '' });
  await h.must('accountant', 'finSync', {});
  ok(cl3.diff === 200000 && led(D, '6110') === 0 && led(D, '4104') === -700000, 'a real surplus of 200,000 replaces it (4104), the shortage voucher is voided', [cl3, led(D, '6110'), led(D, '4104')]);
  ok(led(D, '1101') - 5 * M === 6990000, 'ledger cash = counted cash after the surplus voucher', led(D, '1101'));
} catch (e) { console.log('ERR', e.message); bad++ }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); process.exit(bad ? 1 : 0);
