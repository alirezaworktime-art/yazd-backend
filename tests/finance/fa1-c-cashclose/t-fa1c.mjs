// fa1 C-cashclose (audit ledger/1): the cash-box close counts accountant vouchers on the cash account, so no shortage / surplus is posted for money the ledger already has
import { DatabaseSync } from 'node:sqlite';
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
  c = await cd(); ok(c.accIn === 500000 && c.xIn === 300000 && c.expected === 7800000, 'transfer bank → cash box: expected 7.8M (fa1 K: its own total, transfers into the box)', [c.accIn, c.xIn, c.expected]);
  ok(c.accOut === 2 * M && c.accX === 0 && c.accs.length === 3 && c.accs.filter(m => m.x === 1).length === 0 && c.accs.filter(m => m.x === 2).length === 1, 'one line per voucher, no transfer out of the box yet', [c.accOut, c.accX, c.accs]);

  // ---- neighbours that must not count
  await mv({ t: 'pay', day: D, amount: 700000, from: bank, acc: '6109', desc: 'از بانک' });
  await mv({ t: 'pay', day: Y, amount: 900000, from: '1101', acc: '6109', desc: 'دیروز' });
  await mv({ t: 'voucher', day: D, open: 1, desc: 'افتتاحیه', lines: [{ acc: '1101', dr: 5 * M }, { acc: '3101', cr: 5 * M }] });
  const v = await mv({ t: 'pay', day: D, amount: 400000, from: '1101', acc: '6109', desc: 'اشتباه' });
  c = await cd(); ok(c.accOut === 2400000 && c.expected === 7400000, 'before voiding, the fifth voucher counts', [c.accOut, c.expected]);
  await h.must('accountant', 'finDocVoid', { did: v.id, note: 'اشتباه ثبت شد' });
  c = await cd();
  ok(c.accIn === 500000 && c.xIn === 300000 && c.accOut === 2000000 && c.expected === 7800000 && c.accs.length === 3, 'a bank payment, another day, the opening balance and a voided voucher do not count', [c.accIn, c.xIn, c.accOut, c.expected, c.accs.length]);
  const cy = await cd(Y); ok(cy.accOut === 900000 && cy.expected === -900000 && cy.cashIn === 0, 'the other day shows its own movement only', [cy.accOut, cy.expected]);

  // ---- closing with the true counted amount: no difference, no shortage / surplus voucher (the audit scenario)
  const cl = await h.must('accountant', 'cashClose', { day: D, counted: 7800000, note: '' });
  ok(cl.diff === 0, 'closing with the money really in the box gives diff 0', cl);
  await h.must('accountant', 'finSync', {});
  const row = h.sql(`select * from cash where day='${D}'`)[0];
  ok(row && row.diff === 0 && row.counted === 7800000 && row.cashIn === 10 * M && row.cashOut === 1 * M && row.cardIn === 3 * M, 'stored close row: diff 0, receipt / expense columns as before', row);
  ok(h.sql(`select count(*) n from fin_doc where src='cash' and st='ok'`)[0].n === 0, 'no «بستن صندوق» voucher is posted', 0);
  ok(led(D, '6110') === 0 && led(D, '4104') === -500000, 'no shortage (6110); 4104 holds only the misc receipt', [led(D, '6110'), led(D, '4104')]);
  ok(led(D, '1101') - 5 * M === 7800000, 'ledger cash movement of the day (without the opening balance) = money in the box', led(D, '1101'));
  ok(led(D, '6109') === 2 * M + 700000, 'the expense is booked once', led(D, '6109'));

  // ---- a real shortage still works as before, and its own voucher is not counted as a movement
  const cl2 = await h.must('accountant', 'cashClose', { day: D, counted: 7700000, note: 'کم' });
  ok(cl2.diff === -100000, 'a real shortage of 100,000 is still found', cl2);
  await h.must('accountant', 'finSync', {});
  ok(led(D, '6110') === 100000 && h.sql(`select count(*) n from fin_doc where src='cash' and st='ok'`)[0].n === 1, 'the shortage voucher is posted once (6110 = 100,000)', led(D, '6110'));
  c = await cd();
  ok(c.expected === 7800000 && c.accs.length === 3 && c.closed && c.closed.diff === -100000 && c.closed.counted === 7700000, 'after the close voucher, expected and the list stay the same', [c.expected, c.accs.length, c.closed]);
  // fa1 K rev4: D is the first close and its opening was never entered; a count above the expected with older cash (Y) asks for the opening first
  { const r = await h.call('accountant', 'cashClose', { day: D, counted: 8000000, note: '' }); ok(r.ok === false && r.needOpening === true && h.sql(`select counted from cash where day='${D}'`)[0].counted === 7700000, 'rev4: a re-close above the expected with no entered opening is refused (needOpening), row kept', r); }
  const cl3 = await h.must('accountant', 'cashClose', { day: D, counted: 8000000, note: '', opening: '0' });
  await h.must('accountant', 'finSync', {});
  ok(cl3.diff === 200000 && led(D, '6110') === 0 && led(D, '4104') === -700000, 'a real surplus of 200,000 replaces it (4104), the shortage voucher is voided', [cl3, led(D, '6110'), led(D, '4104')]);
  ok(led(D, '1101') - 5 * M === 8000000, 'ledger cash = counted cash after the surplus voucher', led(D, '1101'));

  // ---- review 1+2, fa1 K (carry-over): yesterday's cash goes to the bank today (transfer dated today) — taken off the carried-over opening, no fake shortage / surplus
  const docsCash = () => h.sql(`select count(*) n from fin_doc where src='cash' and st='ok'`)[0].n, inc0 = h.sql(`select coalesce(sum(dr-cr),0) s from fin_line where live=1 and acc='4104'`)[0].s, nCash0 = docsCash();
  await h.travel(1); await pay('cash', 3 * M); const D2 = (await cd()).day; ok(D2 !== D, 'the clock moved to the next day', [D, D2]);
  await mv({ t: 'xfer', day: D2, amount: 8 * M, from: '1101', to: bank, fee: 10000 });
  c = await cd(D2);
  ok(c.cashIn === 3 * M && c.accIn === 0 && c.accOut === 0 && c.accX === 8010000 && c.xOut === 8010000 && c.opening === 8 * M && c.expected === 2990000, 'transfer cash box → bank (with fee): opening 8M (the count of the day before) + 3M − 8.01M = 2.99M', [c.cashIn, c.accIn, c.accOut, c.accX, c.opening, c.expected]);
  ok(c.accs.length === 1 && c.accs[0].x === 1 && c.accs[0].cr === 8010000 && c.accs[0].dr === 0, 'the transfer is listed and marked', c.accs);
  const k2 = await h.must('accountant', 'cashClose', { day: D2, counted: 2990000, note: '' }); await h.must('accountant', 'finSync', {});
  ok(k2.diff === 0 && docsCash() === nCash0, 'closing with the 2.99M really in the box: diff 0, no «بستن صندوق» voucher', [k2, docsCash(), nCash0]);
  ok(h.sql(`select coalesce(sum(dr-cr),0) s from fin_line where live=1 and acc='4104'`)[0].s === inc0, 'no fake «اضافه‌ی صندوق» income (4104 unchanged)', inc0);
  ok(led(D2, '1101') === 3 * M - 8010000 && led(D2, '6110') === 0, 'ledger cash of the day = receipt − transfer, no shortage', [led(D2, '1101'), led(D2, '6110')]);

  // ---- review 1+2, fa1 K: vouchers take more out of the box than it holds (opening known) — the close is refused, nothing is stored or posted
  await h.travel(1); await pay('cash', 1 * M); const D3 = (await cd()).day;
  await mv({ t: 'pay', day: D3, amount: 4 * M, from: '1101', acc: '6109', desc: 'از نقد روزهای قبل' });
  c = await cd(D3); ok(c.accOut === 4 * M && c.opening === 2990000 && c.expected === -10000, 'payment larger than the box holds: 2.99M + 1M − 4M = −10,000', [c.accOut, c.opening, c.expected]);
  for (const [role, counted] of [['accountant', 1 * M], ['accountant', 0]]) { const r = await h.call(role, 'cashClose', { day: D3, counted, note: '' }); ok(r.ok === false && /بیشتر از موجودی/.test(r.error || ''), 'close refused (' + role + ', counted ' + counted + ')', r); }
  await h.must('accountant', 'finSync', {});
  ok(h.sql(`select count(*) n from cash where day='${D3}'`)[0].n === 0 && docsCash() === nCash0, 'no close row and no close voucher for that day', docsCash());
  await mv({ t: 'rcv', day: D3, amount: 3 * M, to: '1101', acc: '4104', desc: 'برگشت به صندوق' });
  const k3 = await h.must('accountant', 'cashClose', { day: D3, counted: 2990000, note: '' }); ok(k3.diff === 0, 'once expected is back at 2.99M the day closes with diff 0', k3);

  // ---- a cash expense of the simple form with no receipt is paid from the carried-over cash
  await h.travel(1); const D4 = (await cd()).day;
  await h.must('accountant', 'expAdd', { sendId: uuid(), e: { day: D4, cat: 'supply', amount: 1 * M, pay: 'cash', note: 'خرید' } });
  c = await cd(D4); const k4 = await h.call('accountant', 'cashClose', { day: D4, counted: 1990000, note: '' });
  ok(c.expected === 1990000 && c.accOut === 0 && k4.ok === true && k4.diff === 0, 'no accountant voucher: 2.99M − 1M = 1.99M, closes with no difference', [c.expected, k4]);

  // ---- an old voucher with empty «by» / «src» is not dropped silently
  await h.travel(1); await pay('cash', 2 * M); const D5 = (await cd()).day; await h.must('accountant', 'finSync', {});
  const dbPath = h.sql(`pragma database_list`)[0].file, exec = (q, ...a) => { const d = new DatabaseSync(dbPath); try { d.prepare(q).run(...a) } finally { d.close() } };
  for (const [src, cr] of [['pay', 300000], [null, 200000]]) { const did = uuid(); exec(`INSERT INTO fin_doc (id,no,day,desc,src,ref,sig,by,at,st) VALUES (?,(SELECT COALESCE(MAX(no),0)+1 FROM fin_doc),?,?,?,?,?,?,?,?)`, did, D5, 'قدیمی', src, '', '', null, new Date().toISOString(), 'ok');
    exec(`INSERT INTO fin_line (id,doc,day,acc,party,pname,dr,cr,note,live,rec) VALUES (?,?,?,?,?,?,?,?,?,?,0)`, uuid(), did, D5, '1101', '', '', 0, cr, '', 1); exec(`INSERT INTO fin_line (id,doc,day,acc,party,pname,dr,cr,note,live,rec) VALUES (?,?,?,?,?,?,?,?,?,?,0)`, uuid(), did, D5, '6109', '', '', cr, 0, '', 1); }
  c = await cd(D5); ok(c.accOut === 500000 && c.expected === 3490000 && c.accs.length === 2, 'vouchers with empty by / src count', [c.accOut, c.expected, c.accs.length]);
} catch (e) { console.log('ERR', e.message); bad++ }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); process.exit(bad ? 1 : 0);
