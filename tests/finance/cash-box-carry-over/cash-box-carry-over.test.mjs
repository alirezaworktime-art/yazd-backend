// fa1 K-cash-carry (owner 2026-12-01: «when the clerk takes cash from the box to the bank, «بستن صندوق» must not show a shortage»): the cash box carries over.
// expected(D) = opening (counted cash of the last close before D + net cash of the days between that were not closed; 0 with no earlier close)
//             + cash in − cash out − transfers out of the box + transfers into the box ± other accountant vouchers on 1101.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const M = 1e6;
const SHOT = process.env.SHOTS || join(tmpdir(), 'fa1k-shots'); try { mkdirSync(SHOT, { recursive: true }) } catch (e) {}
let br = null;
try {
  const name = 'بیمار صندوق انتقالی', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  const pay = amount => h.must('consultant', 'payAdd', { id, pid: uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'مشاور', note: '' }, sendId: uuid() });
  const mv = m => h.must('accountant', 'finMove', { sendId: uuid(), m });
  const cd = day => h.must('accountant', 'cashDay', { day });
  const close = (day, counted, role = 'accountant') => h.call(role, 'cashClose', { day, counted, note: '', by: role });
  const row = day => h.sql(`select * from cash where day='${day}'`)[0];
  const led = (where = '') => h.sql(`select coalesce(sum(l.dr-l.cr),0) s from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and l.acc='1101' and coalesce(d.src,'')<>'open' ${where}`)[0].s;
  const docs = src => h.sql(`select d.desc, l.acc, l.dr, l.cr, d.day from fin_doc d join fin_line l on l.doc=d.id where d.src='${src}' and d.st='ok' and l.live=1 order by d.no`);
  const sync = () => h.must('accountant', 'finSync', {});
  const cat = await h.must('accountant', 'finCatalog', {}), bank = ((cat.banks || []).find(b => b.kind === 'bank') || {}).acc;
  ok(!!bank, 'a bank account exists for the transfers', cat.banks);

  // ---- 1) history before the first close: 50M of cash received long ago, never closed
  await pay(50 * M); const D0 = h.today(); await h.travel(1);
  // first close ever: opening 0 (no sum of the whole history), no huge shortage / surplus
  await pay(2 * M); const D1 = h.today();
  let c = await cd(D1);
  ok(c.opening === 0 && c.openDay === '' && c.gap === null && c.cashIn === 2 * M && c.expected === 2 * M, 'first close ever with history: opening 0, expected = the day\'s own cash (2M), not 52M', c);
  // older cash (never closed) taken to the bank on the first close day: opening 0 would give −3M and a fake 5M surplus — refused, nothing stored or posted
  const vOld = await mv({ t: 'xfer', day: D1, amount: 5 * M, from: '1101', to: bank });
  c = await cd(D1); ok(c.opening === 0 && c.xOut === 5 * M && c.expected === -3 * M, 'first close day with 5M of older cash to the bank: expected −3M', c);
  let r = await close(D1, 2 * M); await sync();
  ok(r.ok === false && r.needOpening === true && /اولین بستن صندوق/.test(r.error || '') && /موجودی اول روز/.test(r.error || '') && /اول روزی را/.test(r.error || '') && !row(D1) && docs('cash').length === 0, 'first close with older cash to the bank refused with what to do (enter the opening or close the earlier day first), no row, no voucher', r);
  // the accountant closes the earlier day with its count first: then the first day opens from it and closes with no difference
  r = await close(D0, 50 * M); await sync(); ok(r.ok && r.diff === 0 && row(D0).opening === 0, 'the earlier day closed first with its own count (50M), no difference', r);
  c = await cd(D1); ok(c.openDay === D0 && c.opening === 50 * M && c.expected === 47 * M, 'then the first day opens with 50M: 50M + 2M − 5M = 47M', c);
  // back to the plain first-close case (the voucher and the earlier close are taken away again)
  await h.must('accountant', 'finDocVoid', { did: vOld.id, note: 'آزمون' });
  { const { DatabaseSync } = await import('node:sqlite'); const d = new DatabaseSync(h.sql(`pragma database_list`)[0].file); d.prepare(`delete from cash where day=?`).run(D0); d.close(); }
  c = await cd(D1); ok(c.opening === 0 && c.openDay === '' && c.xOut === 0 && c.expected === 2 * M, 'back to: no earlier close, expected 2M', c);
  r = await close(D1, 2 * M); await sync();
  ok(r.ok && r.diff === 0 && docs('cash').length === 0, 'first close with the 2M in the box: no difference, no «بستن صندوق» voucher', [r, docs('cash')]);
  ok(row(D1).opening === 0 && row(D1).expected === 2 * M && row(D1).xOut === 0, 'the close stores opening and expected', row(D1));

  // ---- 2) deposit yesterday's cash today (transfer dated today)
  await h.travel(1); const D2 = h.today(); await pay(3 * M);
  await mv({ t: 'xfer', day: D2, amount: 2 * M, from: '1101', to: bank });
  c = await cd(D2);
  ok(c.opening === 2 * M && c.openDay === D1 && c.openCounted === 2 * M && c.xOut === 2 * M && c.xIn === 0 && c.accIn === 0 && c.accOut === 0 && c.expected === 3 * M, 'yesterday\'s 2M to the bank today: opening 2M + 3M − 2M = 3M', c);
  r = await close(D2, 3 * M); await sync(); ok(r.ok && r.diff === 0 && docs('cash').length === 0, 'closes with the 3M in the box: no shortage', r);

  // ---- 3) deposit today's cash today (the owner's case: the old close showed a shortage of the deposit)
  await h.travel(1); const D3 = h.today(); await pay(4 * M);
  await mv({ t: 'xfer', day: D3, amount: 4 * M, from: '1101', to: bank });
  c = await cd(D3);
  ok(c.opening === 3 * M && c.xOut === 4 * M && c.accX === 4 * M && c.expected === 3 * M, 'today\'s 4M to the bank today: opening 3M + 4M − 4M = 3M', c);
  ok(c.accs.length === 1 && c.accs[0].x === 1, 'the transfer is listed as a transfer out of the box', c.accs);
  r = await close(D3, 3 * M); await sync(); ok(r.ok && r.diff === 0 && docs('cash').length === 0, 'closes with the 3M in the box: no shortage, no voucher', [r, docs('cash')]);
  ok(led(`and l.day>='${D1}'`) === 3 * M, 'ledger 1101 (from the first close on) = counted cash 3M', led(`and l.day>='${D1}'`));

  // ---- 4) two days without a close, then a close
  await h.travel(1); const D4 = h.today(); await pay(1 * M); await h.must('accountant', 'expAdd', { sendId: uuid(), e: { day: D4, cat: 'supply', amount: 500000, pay: 'cash', note: 'خرید نقدی' } });
  await h.travel(1); const D5 = h.today(); await pay(2 * M); await mv({ t: 'xfer', day: D5, amount: 1 * M, from: bank, to: '1101' });
  c = await cd(D5); ok(c.xIn === 1 * M && c.accIn === 0 && c.accs[0].x === 2 && c.opening === 3500000 && c.expected === 6500000, 'a transfer into the box is its own total; D5 opening 3M + D4 (1M − 0.5M)', c);
  await h.travel(1); const D6 = h.today(); await pay(1 * M);
  c = await cd(D6);
  ok(c.openDay === D3 && c.gap && c.gap.from === D4 && c.gap.to === D5 && c.gap.net === 3500000 && c.opening === 6500000 && c.expected === 7500000, 'D6 opening = D3 count 3M + the two open days (0.5M + 3M) = 6.5M, expected 7.5M', c);
  r = await close(D6, 7400000); await sync();
  ok(r.ok && r.diff === -100000, 'a real shortage of 100,000 is found', r);
  { const d = docs('cash'); ok(d.length === 2 && d.some(x => x.acc === '6110' && x.dr === 100000) && d.some(x => x.acc === '1101' && x.cr === 100000), 'the shortage voucher is the real difference only (6110 100,000)', d); }
  ok(led(`and l.day>='${D1}'`) === 7400000, 'ledger 1101 = counted cash 7.4M after the shortage voucher', led(`and l.day>='${D1}'`));
  ok(led() === 50 * M + 7400000, 'the whole ledger 1101 also holds the history before the first close (50M, not posted by any close)', led());

  // ---- 5) a closed day shows the values stored by its close
  await h.must('accountant', 'expAdd', { sendId: uuid(), e: { day: D6, cat: 'supply', amount: 200000, pay: 'cash', note: 'بعد از بستن' } });
  c = await cd(D6);
  ok(c.closed && c.closed.opening === 6500000 && c.closed.expected === 7300000 && c.closed.counted === 7400000 && c.closed.diff === 100000 && c.closed.cashIn === 1 * M && c.closed.xOut === 0 && c.closed.xIn === 0, 'stored close of D6: opening and count kept, expected and diff follow the late cash expense', c.closed);
  ok(c.expected === 7300000, 'the live expected is the same', c.expected);
  await h.must('accountant', 'expDel', { eid: h.sql(`select id from exp where day='${D6}' and note='بعد از بستن'`)[0].id }); ok(row(D6).expected === 7500000 && row(D6).diff === -100000, '... and go back when it is deleted', row(D6));

  // ---- 6) re-close of a past day: the next closed day's opening, expected and diff follow; its count stays; later days do not change
  ok((await close(D3, 3500000, 'staff')).ok === false, 'reception cannot close a closed day again (as before)');
  r = await close(D3, 3500000); await sync();
  ok(r.ok && r.diff === 500000 && r.next && r.next.day === D6 && r.next.opening === 7 * M && r.next.expected === 8 * M && r.next.diff === -600000, 're-close D3 with 0.5M more: D6 opening 7M, expected 8M, diff −0.6M', r);
  ok(row(D6).counted === 7400000 && row(D6).opening === 7 * M && row(D6).expected === 8 * M && row(D6).diff === -600000 && row(D6).cashIn === 1 * M, 'D6 row: counted kept, opening / expected / diff updated', row(D6));
  { const d = docs('cash'); ok(d.filter(x => x.acc === '4104').reduce((s, x) => s + x.cr, 0) === 500000 && d.filter(x => x.acc === '6110').reduce((s, x) => s + x.dr, 0) === 600000, 'vouchers: D3 surplus 0.5M, D6 shortage 0.6M (the old one is voided)', d); }
  ok(led(`and l.day>='${D1}'`) === 7400000, 'ledger 1101 still = counted cash of the last close (7.4M)', led(`and l.day>='${D1}'`));
  await h.travel(1); const D7 = h.today();
  c = await cd(D7); ok(c.opening === 7400000 && c.openDay === D6 && c.gap === null, 'the day after D6 starts from D6\'s count, not touched by the re-close', c);
  // closing an earlier day that was not closed (D4), with the count the records give: the next close (D6) does not change
  c = await cd(D4); ok(c.opening === 3500000 && c.expected === 4 * M, 'D4 now opens from the re-closed D3 (3.5M)', c);
  r = await close(D4, 4 * M); await sync();
  ok(r.ok && r.diff === 0 && r.next === null && row(D6).diff === -600000 && row(D6).opening === 7 * M, 'closing D4 with no difference changes nothing on D6', [r, row(D6)]);
  r = await close(D4, 4100000); await sync();
  ok(r.ok && r.diff === 100000 && r.next && r.next.day === D6 && row(D6).opening === 7100000 && row(D6).diff === -700000, 'a D4 surplus of 0.1M moves D6 by the same amount', [r, row(D6)]);
  ok(led(`and l.day>='${D1}'`) === 7400000, 'ledger 1101 = counted cash after every close', led(`and l.day>='${D1}'`));
  // a day closed before fa1 K (no stored expected) is not rewritten
  h.sql(`select 1`); { const { DatabaseSync } = await import('node:sqlite'); const dbPath = h.sql(`pragma database_list`)[0].file, d = new DatabaseSync(dbPath); d.prepare(`update cash set opening=null, xOut=null, xIn=null, accIn=null, accOut=null, expected=null where day=?`).run(D6); d.close(); }
  r = await close(D4, 4 * M); await sync();
  ok(r.ok && r.next === null && row(D6).diff === -700000 && row(D6).expected === null, 'an old-style close row is not rewritten', [r, row(D6)]);
  c = await cd(D6); ok(c.closed && c.closed.expected === null && c.closed.counted === 7400000, 'the old-style row is shown from its own columns', c.closed);
  // the accountant closes the old-style day again: it takes the carry-over (D4 4M + D5 3M = 7M, expected 8M)
  r = await close(D6, 7400000); await sync();
  ok(r.ok && r.diff === -600000 && row(D6).opening === 7 * M && row(D6).expected === 8 * M, 're-closing the old-style day stores the carry-over', [r, row(D6)]);
  ok(led(`and l.day>='${D1}'`) === 7400000, 'ledger 1101 = counted cash 7.4M again', led(`and l.day>='${D1}'`));

  // ---- 7) an impossible state is refused with a clear message, nothing stored
  await mv({ t: 'pay', day: D7, amount: 10 * M, from: '1101', acc: '6109', desc: 'بیش از موجودی' });
  c = await cd(D7); ok(c.expected === -2600000, 'a payment of 10M from a box with 7.4M: expected −2.6M', c.expected);
  r = await close(D7, 0); ok(r.ok === false && /بیشتر از موجودی/.test(r.error || '') && !row(D7), 'close refused with a clear message, no row', r);
  await mv({ t: 'rcv', day: D7, amount: 3 * M, to: '1101', acc: '4104', desc: 'برگشت به صندوق' });
  r = await close(D7, 400000); await sync(); ok(r.ok && r.diff === 0, 'once the records are fixed the day closes (0.4M)', r);
  ok(led(`and l.day>='${D1}'`) === 400000, 'ledger 1101 = counted cash 0.4M', led(`and l.day>='${D1}'`));

  // ---- 9) review (rev3): the owner's case on the FIRST close ever, and a late record on a day before a closed day
  const kit = async g => {
    const nm = 'بیمار صندوق بازبینی', pid0 = await g.add(nm); await g.plan(pid0, nm); await g.confirm(pid0, nm, 'book');
    const pay = amount => { const pid = uuid(); return g.must('consultant', 'payAdd', { id: pid0, pid, pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'مشاور', note: '' }, sendId: uuid() }).then(() => pid); };
    const cat = await g.must('accountant', 'finCatalog', {});
    return { pay, mv: m => g.must('accountant', 'finMove', { sendId: uuid(), m }), cd: day => g.must('accountant', 'cashDay', { day }),
      close: (day, counted, x = {}) => g.call('accountant', 'cashClose', { day, counted, note: '', by: 'acc', ...x }), row: day => g.sql(`select * from cash where day='${day}'`)[0],
      led: (w = '') => g.sql(`select coalesce(sum(l.dr-l.cr),0) s from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and l.acc='1101' and coalesce(d.src,'')<>'open' ${w}`)[0].s,
      docs: () => g.sql(`select d.desc, l.acc, l.dr, l.cr, d.day from fin_doc d join fin_line l on l.doc=d.id where d.src='cash' and d.st='ok' and l.live=1 order by d.no`),
      sync: () => g.must('accountant', 'finSync', {}), bank: ((cat.banks || []).find(b => b.kind === 'bank') || {}).acc };
  };
  { const g = await A.start(); try { const k = await kit(g);
    // P1: 3M received on day 0 (never closed); day 1: 5M in, yesterday's 3M to the bank. The box holds 5M.
    await k.pay(3 * M); await g.travel(1); const E1 = g.today(); await k.pay(5 * M); await k.mv({ t: 'xfer', day: E1, amount: 3 * M, from: '1101', to: k.bank });
    c = await k.cd(E1); ok(c.first === true && c.openSet === false && c.opening === 0 && c.xOut === 3 * M && c.expected === 2 * M, 'P1 first close day: no earlier close, opening not entered (0), expected 2M', c);
    r = await k.close(E1, 5 * M); await k.sync();
    ok(r.ok === false && r.needOpening === true && /موجودی اول روز/.test(r.error || '') && !k.row(E1) && k.docs().length === 0 && k.led() === 5 * M, 'P1 first close with a transfer out and no opening: refused (no fake «اضافه» to 4104), no row, ledger 1101 = 5M = box', [r, k.docs(), k.led()]);
    r = await k.close(E1, 5 * M, { opening: '۳٬۰۰۰٬۰۰۰' }); await k.sync();
    ok(r.ok && r.diff === 0 && r.opening === 3 * M && r.expected === 5 * M && k.docs().length === 0, 'P1 with the counted opening 3M: 3M + 5M − 3M = 5M, no difference, no voucher', [r, k.docs()]);
    ok(k.row(E1).opening === 3 * M && k.row(E1).expected === 5 * M && k.row(E1).diff === 0 && k.led() === 5 * M, 'P1 row stores the entered opening; ledger 1101 = counted 5M', [k.row(E1), k.led()]);
    c = await k.cd(E1); ok(c.first && c.openSet && c.opening === 3 * M && c.expected === 5 * M && c.closed.expected === 5 * M, 'P1 cashDay of the closed first day: the stored opening, live = stored', c);
    r = await k.close(E1, 5 * M); ok(r.ok && r.diff === 0 && k.row(E1).opening === 3 * M, 'P1 re-close without an opening keeps the stored one', [r, k.row(E1)]);
    await g.travel(1); const E2 = g.today(); c = await k.cd(E2); ok(c.first === false && c.openDay === E1 && c.opening === 5 * M, 'P1 next day opens from the count 5M', c);
  } finally { g.stop() } }
  { const g = await A.start(); try { const k = await kit(g);
    // P3: older cash in the box and no transfer: a count above the day's cash would be a fake surplus too
    await k.pay(3 * M); await g.travel(1); const E1 = g.today(); await k.pay(5 * M);
    r = await k.close(E1, 8 * M); await k.sync();
    ok(r.ok === false && r.needOpening === true && /نقد شمرده‌شده بیشتر/.test(r.error || '') && !k.row(E1) && k.docs().length === 0 && k.led() === 8 * M, 'P3 first close, older cash in the count, no opening: refused (no fake «اضافه»), ledger 1101 = 8M = box', [r, k.docs(), k.led()]);
    r = await k.close(E1, 8 * M, { opening: '3000000' }); await k.sync();
    ok(r.ok && r.diff === 0 && r.expected === 8 * M && k.docs().length === 0 && k.led() === 8 * M, 'P3 with the opening 3M: expected 8M, no difference, no voucher, ledger 1101 = counted', [r, k.docs(), k.led()]);
  } finally { g.stop() } }
  { const g = await A.start(); try { const k = await kit(g);
    // P4: the first close of a box with no older cash record needs no opening (0), and a real surplus is still posted
    const E0 = g.today(); await k.pay(5 * M); c = await k.cd(E0); ok(c.first && c.opening === 0 && c.expected === 5 * M, 'P4 first day, no older cash: opening 0', c);
    r = await k.close(E0, 6 * M); await k.sync();
    ok(r.ok && r.diff === M && k.docs().some(x => x.acc === '4104' && x.cr === M) && k.led() === 6 * M, 'P4 no older cash: closes with opening 0, a real 1M surplus to 4104, ledger 1101 = counted 6M', [r, k.docs(), k.led()]);
  } finally { g.stop() } }
  { const g = await A.start(); try { const k = await kit(g);
    // P2: F1 closed 1M; F2 1M in (a 100k cash expense paid but not recorded); F3 1M in; F3 counted 2.9M → a real 100k shortage at that time
    const F0 = g.today(); await g.travel(1); const F1 = g.today(); await k.pay(1 * M); r = await k.close(F1, 1 * M); ok(r.ok && r.diff === 0, 'P2 F1 closed 1M', r);
    await g.travel(1); const F2 = g.today(); const p2 = await k.pay(1 * M); await g.travel(1); const F3 = g.today(); await k.pay(1 * M);
    r = await k.close(F3, 2900000); await k.sync(); ok(r.ok && r.diff === -100000 && k.led() === 2900000, 'P2 F3 closed with a 100k shortage, ledger 2.9M', [r, k.led()]);
    for (const role of ['consultant', 'manager']) { const e = await g.call(role, 'expAdd', { sendId: uuid(), e: { day: F2, cat: 'supply', amount: 100000, pay: 'cash', note: 'دیر ثبت شد' } });
      ok(e.ok === false && /بسته شده و موجودی اول آن روز/.test(e.error || '') && /فقط با حسابدار/.test(e.error || ''), 'P2 ' + role + ': a late expense on F2 (before the closed F3) is refused with the reason', e); }
    { const e = await g.call('consultant', 'paySet', { pid: p2, st: 'del', note: 'آزمون' }); ok(e.ok === false && /بسته شده و موجودی اول آن روز/.test(e.error || ''), 'P2 consultant cannot delete the F2 cash payment either', e); }
    { const e = await g.call('consultant', 'expAdd', { sendId: uuid(), e: { day: F0, cat: 'supply', amount: 10000, pay: 'cash', note: 'پیش از اولین بستن' } }); ok(e.ok === true, 'P2 a day before the first close is not held (no close carries it)', e); }
    { const e = await g.call('consultant', 'expAdd', { sendId: uuid(), e: { day: g.today(), cat: 'supply', amount: 10000, pay: 'card', note: 'امروز' } }); ok(e.ok === false, 'P2 F3 itself is closed (as before)', e); }
    // the accountant records it: F3 follows (opening 1.9M, expected 2.9M, diff 0), the shortage voucher goes, ledger 1101 = counted
    let e = await g.must('accountant', 'expAdd', { sendId: uuid(), e: { day: F2, cat: 'supply', amount: 100000, pay: 'cash', note: 'دیر ثبت شد' } }); await k.sync();
    ok(e.carry && e.carry.day === F3 && e.carry.opening === 1900000 && e.carry.expected === 2900000 && e.carry.diff === 0 && e.carry.was === -100000, 'P2 accountant expAdd on F2 moves F3 (opening 1.9M, expected 2.9M, diff 0)', e);
    ok(k.row(F3).counted === 2900000 && k.row(F3).opening === 1900000 && k.row(F3).expected === 2900000 && k.row(F3).diff === 0, 'P2 F3 row: count kept, opening / expected / diff follow', k.row(F3));
    ok(k.docs().length === 0 && k.led(`and l.day>='${F1}'`) === 2900000, 'P2 no «کسری» left next to the expense; ledger 1101 = counted 2.9M', [k.docs(), k.led(`and l.day>='${F1}'`)]);
    c = await k.cd(F3); ok(c.closed.diff === 0 && c.closed.expected === c.expected, 'P2 F3 screen: stored = live (no stale note)', [c.closed, c.expected]);
    const eid = g.sql(`select id from exp where day='${F2}' and note='دیر ثبت شد'`)[0].id;
    { const x = await g.call('consultant', 'expDel', { eid }); ok(x.ok === false && /بسته شده و موجودی اول آن روز/.test(x.error || ''), 'P2 consultant cannot delete it either', x); }
    // an accountant's voucher on the gap day (another path): finSync brings F3 along
    const v = await k.mv({ t: 'pay', day: F2, amount: 50000, from: '1101', acc: '6109', desc: 'پرداخت از صندوق' }); await k.sync();
    ok(k.row(F3).opening === 1850000 && k.row(F3).diff === 50000 && k.led(`and l.day>='${F1}'`) === 2900000, 'P2 a voucher of 50k on F2: F3 opening 1.85M, diff +50k, ledger 1101 still 2.9M', [k.row(F3), k.led(`and l.day>='${F1}'`)]);
    await g.must('accountant', 'finDocVoid', { did: v.id, note: 'آزمون' }); await k.sync();
    ok(k.row(F3).opening === 1900000 && k.row(F3).diff === 0 && k.docs().length === 0 && k.led(`and l.day>='${F1}'`) === 2900000, 'P2 voucher voided: F3 back to diff 0', [k.row(F3), k.docs()]);
    // the accountant deletes the expense again: the shortage comes back
    e = await g.must('accountant', 'expDel', { eid }); await k.sync();
    ok(e.carry && e.carry.day === F3 && e.carry.diff === -100000 && k.row(F3).diff === -100000 && k.docs().some(x => x.acc === '6110' && x.dr === 100000) && k.led(`and l.day>='${F1}'`) === 2900000, 'P2 accountant expDel: F3 shortage 100k again, ledger 1101 = counted', [e, k.row(F3), k.docs()]);
    // a card expense on the gap day moves no cash
    e = await g.must('accountant', 'expAdd', { sendId: uuid(), e: { day: F2, cat: 'supply', amount: 70000, pay: 'card', note: 'کارتی' } }); ok(e.carry === null && k.row(F3).diff === -100000, 'P2 a card expense on F2 does not move F3', e);
    // the accountant deletes the F2 cash payment: F3 follows
    e = await g.must('accountant', 'paySet', { pid: p2, st: 'del', note: 'آزمون' }); await k.sync();
    ok(e.carry && e.carry.day === F3 && e.carry.opening === 1 * M && e.carry.expected === 2 * M && e.carry.diff === 900000 && k.led(`and l.day>='${F1}'`) === 2900000, 'P2 accountant deletes the F2 payment: F3 opening 1M, expected 2M, +0.9M; ledger 1101 = counted', [e, k.led(`and l.day>='${F1}'`)]);
  } finally { g.stop() } }

  // ---- 10) review (rev4)
  { const g = await A.start(); try { const k = await kit(g);
    // P5: 4M older cash in the box; day E 10M in, 4M taken to the bank (not yet recorded), count 10M: the first close is right with no opening.
    // The accountant records the 4M transfer dated E later; a re-close must not book a fake 4M surplus (opening 0 was never entered).
    await k.pay(4 * M); await g.travel(1); const E = g.today(); await k.pay(10 * M);
    r = await k.close(E, 10 * M); await k.sync(); ok(r.ok && r.diff === 0 && k.row(E).opening === 0 && k.row(E).openIn === 0, 'P5 first close, no transfer yet, no opening entered: closes, stores opening 0 as not entered (openIn 0)', [r, k.row(E)]);
    c = await k.cd(E); ok(c.first && c.openSet === false && c.opening === 0, 'P5 cashDay of the closed first day: the stored 0 is not an entered opening', c);
    await k.mv({ t: 'xfer', day: E, amount: 4 * M, from: '1101', to: k.bank }); await k.sync();
    r = await k.close(E, 10 * M); await k.sync();
    ok(r.ok === false && r.needOpening === true && /موجودی اول روز/.test(r.error || '') && k.row(E).diff === 0 && k.docs().length === 0, 'P5 re-close after the transfer, no opening entered: refused (needOpening), no fake 4M «اضافه» to 4104, row kept', [r, k.row(E), k.docs()]);
    r = await k.close(E, 10 * M, { opening: '4000000' }); await k.sync();
    ok(r.ok && r.diff === 0 && r.opening === 4 * M && k.row(E).openIn === 1 && k.docs().length === 0 && k.led() === 10 * M, 'P5 re-close with the counted opening 4M: 4M + 10M − 4M = 10M, no difference, ledger 1101 = counted 10M', [r, k.row(E), k.docs(), k.led()]);
    r = await k.close(E, 10 * M); ok(r.ok && r.diff === 0 && k.row(E).opening === 4 * M && k.row(E).openIn === 1, 'P5 a later re-close without an opening keeps the entered 4M', [r, k.row(E)]);
    c = await k.cd(E); ok(c.openSet === true && c.opening === 4 * M, 'P5 cashDay: the entered opening is shown as entered', c);
  } finally { g.stop() } }
  { const g = await A.start(); try { const k = await kit(g);
    // P6: a not-closed gap day F2 before a closed F3: card / cheque / bank records never touch the box, so reception / consultant are not held; cash still is
    const F1 = g.today(); await k.pay(1 * M); r = await k.close(F1, 1 * M); ok(r.ok, 'P6 F1 closed', r);
    await g.travel(1); const F2 = g.today(); await g.travel(1); const F3 = g.today(); await k.pay(1 * M); r = await k.close(F3, 2 * M); ok(r.ok && r.diff === 0, 'P6 F3 closed', r);
    await g.travel(1); const pid0 = g.sql(`select plan from pays limit 1`)[0].plan;
    const past = (role, kind, extra = {}) => g.call(role, 'payAdd', { id: pid0, pid: uuid(), pay: { kind, pos: '', acct: '', part: 's', amount: 500000, by: 'x', note: '', day: F2, ...extra }, sendId: uuid() });
    for (const role of ['consultant', 'staff']) {
      const a1 = await past(role, 'card'); ok(a1.ok === true, 'P6 ' + role + ': a card payment dated the gap day F2 is accepted', a1);
      const a2 = await past(role, 'chq', { due: F3, no: '123456', bank: 'ملی' }); ok(a2.ok === true, 'P6 ' + role + ': a cheque dated F2 is accepted', a2);
      const a3 = await past(role, 'cash'); ok(a3.ok === false && /بسته شده و موجودی اول آن روز/.test(a3.error || ''), 'P6 ' + role + ': a cash payment dated F2 is still held', a3); }
    for (const pay of ['card', 'bank']) { const e = await g.call('consultant', 'expAdd', { sendId: uuid(), e: { day: F2, cat: 'supply', amount: 1000, pay, note: 'x' } }); ok(e.ok === true && e.carry === null, 'P6 consultant: a ' + pay + ' expense on F2 is accepted', e);
      const eid = g.sql(`select id from exp where day='${F2}' and pay='${pay}' and del=0`)[0].id; const d = await g.call('consultant', 'expDel', { eid }); ok(d.ok === true, 'P6 consultant: deleting the ' + pay + ' expense on F2 is accepted', d); }
    { const e = await g.call('consultant', 'expAdd', { sendId: uuid(), e: { day: F2, cat: 'supply', amount: 1000, pay: 'cash', note: 'x' } }); ok(e.ok === false && /بسته شده و موجودی اول آن روز/.test(e.error || ''), 'P6 consultant: a cash expense on F2 is still held', e); }
    const cp = g.sql(`select id from pays where kind='card' and st<>'del' and at like '${F2}%' limit 1`)[0].id;
    { const d = await g.call('consultant', 'paySet', { pid: cp, st: 'del', note: 't' }); ok(d.ok === true && d.carry === null, 'P6 consultant: deleting a card payment of F2 is accepted', d); }
    // the closed day itself still holds every record, as before
    for (const pay of ['card', 'cash']) { const e = await g.call('consultant', 'expAdd', { sendId: uuid(), e: { day: F3, cat: 'supply', amount: 1000, pay, note: 'x' } }); ok(e.ok === false && /صندوق آن روز بسته شده است/.test(e.error || ''), 'P6 consultant: a ' + pay + ' expense on the closed F3 is refused as before', e); }
    { const e = await past('consultant', 'card', { day: F3 }); ok(e.ok === false, 'P6 consultant: a card payment dated the closed F3 is refused as before', e); }
    ok(k.row(F3).diff === 0 && k.docs().length === 0, 'P6 F3 not moved by the non-cash records', [k.row(F3), k.docs()]);
  } finally { g.stop() } }
  { const g = await A.start(); try { const k = await kit(g);
    // P7: the entered opening is digits only
    await k.pay(3 * M); await g.travel(1); const E = g.today(); await k.pay(5 * M);
    for (const op of ['-500000', '1e6', 'abc', '5.5', -500000, 1.5, '99999999999999999']) { r = await k.close(E, 8 * M, { opening: op });
      ok(r.ok === false && r.badOpening === true && /موجودی اول روز/.test(r.error || '') && /منفی/.test(r.error || '') && !k.row(E), 'P7 opening ' + JSON.stringify(op) + ' refused with a clear message, nothing stored', [r, k.row(E)]); }
    for (const op of ['-500000', '1e6']) { c = await k.cd(E); const c2 = await g.must('accountant', 'cashDay', { day: E, opening: op }); ok(c2.openSet === false && c2.opening === 0 && c2.expected === c.expected, 'P7 cashDay never reads ' + op + ' as an opening', c2); }
    r = await k.close(E, 8 * M, { opening: '۳٬۰۰۰٬۰۰۰' }); ok(r.ok && r.diff === 0 && r.opening === 3 * M, 'P7 a Persian number with separators is right', r);
  } finally { g.stop() } }

  // ---- 8) the page: labels and stored values, desktop / phone, light / dark
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await ctx.route(/googleapis|gstatic/, x => x.abort());
  const p = await ctx.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
  await p.goto(h.url); await p.click('[data-lrole="accountant"]'); await p.fill('#lg_pw', A.PW.accountant); await p.click('#lgGo'); await W(3000);
  await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); await p.evaluate(() => showView('acc')); await W(1500);
  const view = async day => { await p.evaluate(d => { document.getElementById('ac_day').value = formatJalaliDay(d) }, day); await p.click('#acGo'); await W(1200); return p.evaluate(() => document.querySelector('#acBox .diffbox').innerText) };
  // an open day after a close: the opening line, the transfers, the expected
  await h.travel(1); const D8 = h.today(); await pay(1 * M); await mv({ t: 'xfer', day: D8, amount: 1200000, from: '1101', to: bank });
  let t = await view(D8);
  for (const l of ['موجودی اول روز', 'دریافت نقدی', 'هزینه و استرداد نقدی', 'انتقال از صندوق به بانک یا حساب دیگر', 'انتقال به صندوق', 'نقد مورد انتظار در صندوق']) ok(t.includes(l), 'open day shows «' + l + '»', t);
  ok(/شمرده‌شده‌ی/.test(t) && t.includes('۲۰۰٬۰۰۰') && !t.includes('اختلاف'), 'open day: opening from the last count, expected 200,000, no difference line', t);
  // a closed day: the stored values with counted and difference
  t = await view(D3);
  ok(t.includes('طبق بستن صندوق این روز') && t.includes('نقد شمرده‌شده') && t.includes('اختلاف') && t.includes('۵۰۰٬۰۰۰ تومان بیشتر') && t.includes('۳٬۰۰۰٬۰۰۰') && !t.includes('تغییر کرده'), 'closed D3: stored opening 3M, counted, a 0.5M surplus', t);
  { const { DatabaseSync } = await import('node:sqlite'); const d = new DatabaseSync(h.sql(`pragma database_list`)[0].file); d.prepare(`update cash set opening=null, xOut=null, xIn=null, accIn=null, accOut=null, expected=null, diff=-250000 where day=?`).run(D2); d.close(); }
  t = await view(D2); ok(t.includes('پیش از حساب موجودی') && t.includes('۲۵۰٬۰۰۰ تومان کمتر') && t.includes('۳٬۲۵۰٬۰۰۰') && !t.includes('موجودی اول روز'), 'old-style close row: its own rows, expected = counted − diff, the stored difference', t);
  // the close from the page, with the next-day message
  await view(D8); await p.fill('#ac_cnt', '200000'); await p.click('#acClose'); await W(600);
  { const b = await p.$('#uxAskOk, #cfOk'); if (b) { await b.click(); await W(400) } } await W(1500);
  ok(row(D8) && row(D8).diff === 0, 'closing from the page stores the day with no difference', row(D8));
  // a day before any close (D0, never closed): opening 0 with the note on older cash
  t = await view(D0); ok(t.includes('صندوق قبلاً بسته نشده است') && t.includes('اول آن روز را با شمارش همان روز ببندید') && t.includes('۵۰٬۰۰۰٬۰۰۰') && !t.includes('اختلاف'), 'never-closed day: opening 0 note, expected 50M, no difference line', t);
  { const has = await p.$('#ac_open'); ok(!!has, 'never-closed day: the «موجودی اول روز» field of the first close is shown');
    if (has) { await p.fill('#ac_open', '1000000'); await p.dispatchEvent('#ac_open', 'input'); await W(200); const v = await p.evaluate(() => [document.getElementById('acOpenV').textContent, document.getElementById('acExpV').textContent, document.getElementById('ac_open').value]);
      ok(v[0].includes('۱٬۰۰۰٬۰۰۰') && v[1].includes('۵۱٬۰۰۰٬۰۰۰') && v[2] === '۱٬۰۰۰٬۰۰۰', 'typing the opening moves the opening and expected on screen (1M + 50M = 51M)', v); } }
  t = await view(D8); ok(!(await p.$('#ac_open')), 'a day after a close has no opening field (it comes from the last count)');
  // rev4: the re-close of a first close (D1) whose opening was never entered
  { const typ = async v => { await p.fill('#ac_open', v); await p.dispatchEvent('#ac_open', 'input'); await W(150); return p.evaluate(() => [document.getElementById('acOpenV').textContent, document.getElementById('acExpV').textContent, document.getElementById('ac_open').value, document.getElementById('acMsg').textContent]) };
    const fm = v => p.evaluate(x => formatToman(x), v);
    t = await view(D1); const c1 = await cd(D1); const v0 = await p.evaluate(() => { const i = document.getElementById('ac_open'); return i ? i.value : null });
    ok(c1.closed && c1.first && c1.openSet === false && v0 === '', 'rev4 re-close of D1 (opening never entered): the field is empty, not a «۰» shown as entered', [v0, c1.openSet]);
    let v = await typ('3000000'); ok(v[0] === await fm(3 * M) && v[1].includes((await fm(c1.expected - c1.opening + 3 * M)).replace(/ تومان$/, '')) && v[2] === '۳٬۰۰۰٬۰۰۰', 'rev4 typing the opening on a re-close moves the opening and expected on screen', [v, c1.expected]);
    v = await typ(''); ok(v[0] === await fm(c1.opening) && v[1].includes((await fm(c1.expected)).replace(/ تومان$/, '')), 'rev4 an emptied field shows what the server keeps', v);
    v = await typ('-500000'); ok(/فقط رقم/.test(v[3]) && /منفی/.test(v[3]), 'rev4 a minus in the opening is said in Persian (not silently a positive value)', v);
    v = await typ('1e6'); ok(/فقط رقم/.test(v[3]), 'rev4 a letter in the opening is said', v);
    v = await typ('0'); ok(v[2] === '۰' && v[0] === await fm(0), 'rev4 a typed 0 stays in the field (an empty box at the start of the day)', v);
    // an opening far above the box: the close asks with the opening, the expected cash and the shortage it makes; cancel stores nothing
    const before = JSON.stringify(row(D1)); await typ('900000000'); await p.fill('#ac_cnt', '2000000'); await p.click('#acClose'); await W(500);
    const q = await p.evaluate(() => { const s = document.getElementById('uxAskSh'); return s && !s.hidden ? s.innerText : '' });
    ok(/موجودی اول روز/.test(q) && q.includes('۹۰۰٬۰۰۰٬۰۰۰') && /کسری/.test(q) && /«نه، برگرد»/.test(q) && !/بیمار:/.test(q), 'rev4 a close with an opening far above the box asks first, with the opening and the shortage (no «بیمار:» line: the box has no patient)', q);
    { const b = await p.$('#uxAskSh .btn.ghost'); if (b) await b.click(); await W(400); } ok(JSON.stringify(row(D1)) === before, 'rev4 cancel stores nothing', [before, row(D1)]); }
  // Screenshots (closed day, old-style closed row, never-closed day):
  for (const [w, ht] of [[1400, 900], [375, 812]]) for (const th of ['light', 'dark']) {
    await p.setViewportSize({ width: w, height: ht }); await p.evaluate(x => { document.documentElement.dataset.theme = x }, th);
    for (const d of [D8, D2, D0, D1]) { await view(d);
      const o = await p.evaluate(() => { const b = document.querySelector('#acBox .diffbox'), R = b.getBoundingClientRect(); return { ov: document.documentElement.scrollWidth - window.innerWidth, box: [Math.round(R.left), Math.round(R.right)], inner: [...b.querySelectorAll('*')].filter(e => e.scrollWidth - e.clientWidth > 1 && getComputedStyle(e).overflowX === 'visible').length, bg: getComputedStyle(b).backgroundColor, fg: getComputedStyle(b.querySelector('td')).color } });
      await (await p.$('#acBox .diffbox')).screenshot({ path: join(SHOT, `cash-${d === D8 ? 'closed-new' : d === D2 ? 'old-row' : d === D1 ? 'reclose-first' : 'never-closed'}-${w}-${th}.png`) });
      ok(o.ov <= 0 && o.inner === 0 && o.box[0] >= 0 && o.box[1] <= w && o.bg !== o.fg, `cash summary ${w}px ${th}: no overflow`, o);
      if (d === D1) { // rev4: the re-close with the opening message and the confirmation, inside the page
        await p.fill('#ac_open', '-5'); await p.dispatchEvent('#ac_open', 'input'); await W(150);
        const mq = await p.evaluate(() => { const m = document.getElementById('acMsg'), R = m.getBoundingClientRect(); return { val: document.getElementById('ac_open').value, ov: document.documentElement.scrollWidth - window.innerWidth, l: Math.round(R.left), r: Math.round(R.right), sh: m.scrollHeight - m.clientHeight, fg: getComputedStyle(m).color, bg: getComputedStyle(document.body).backgroundColor } });
        await (await p.$('#acBox .fields')).screenshot({ path: join(SHOT, `cash-reclose-field-${w}-${th}.png`) }); await (await p.$('#acMsg')).screenshot({ path: join(SHOT, `cash-reclose-msg-${w}-${th}.png`) });
        ok(mq.ov <= 0 && mq.l >= 0 && mq.r <= w && mq.sh <= 1 && mq.fg !== mq.bg, `re-close opening message ${w}px ${th}: inside the page, whole text`, mq);
        ok(mq.val === '', `typed «-5» ${w}px ${th}: the opening box is emptied, not turned into +5`, mq.val);
        await p.fill('#ac_open', '900000000'); await p.dispatchEvent('#ac_open', 'input'); await p.fill('#ac_cnt', '2000000'); await p.click('#acClose'); await W(500);
        const sq = await p.evaluate(() => { const s = document.querySelector('#uxAskSh .in'); if (!s) return null; const R = s.getBoundingClientRect(); return { ov: document.documentElement.scrollWidth - window.innerWidth, l: Math.round(R.left), r: Math.round(R.right), inner: [...s.querySelectorAll('*')].filter(e => e.scrollWidth - e.clientWidth > 1 && getComputedStyle(e).overflowX === 'visible').length } });
        if (sq) await (await p.$('#uxAskSh .in')).screenshot({ path: join(SHOT, `cash-reclose-ask-${w}-${th}.png`) });
        ok(!!sq && sq.ov <= 0 && sq.l >= 0 && sq.r <= w && sq.inner === 0, `re-close confirmation ${w}px ${th}: inside the page`, sq);
        { const b = await p.$('#uxAskSh .btn.ghost'); if (b) await b.click(); await W(400); } }
      if (d === D0 || d === D1) { const fl = await p.$('#ac_open');
        const q = await p.evaluate(() => { const i = document.getElementById('ac_open'), b = i.closest('.fields'), R = b.getBoundingClientRect(), I = i.getBoundingClientRect(); return { ov: document.documentElement.scrollWidth - window.innerWidth, box: [Math.round(R.left), Math.round(R.right)], inp: [Math.round(I.left), Math.round(I.right)], fg: getComputedStyle(i.closest('label')).color, bg: getComputedStyle(i).backgroundColor, inner: [...b.querySelectorAll('*')].filter(e => e.scrollWidth - e.clientWidth > 1 && getComputedStyle(e).overflowX === 'visible').length } });
        await (await p.$('#acBox .fields')).screenshot({ path: join(SHOT, `cash-first-open-field-${w}-${th}.png`) });
        { const nt = await p.$('#acOpenNote'); const R = nt && await nt.boundingBox(); if (nt) await nt.screenshot({ path: join(SHOT, `cash-first-open-note-${w}-${th}.png`) });
          ok(!!nt && R.x >= 0 && R.x + R.width <= w + 0.5, `first-close note ${w}px ${th}: inside the page`, R); }
        ok(!!fl && q.ov <= 0 && q.inner === 0 && q.box[0] >= 0 && q.box[1] <= w && q.inp[0] >= 0 && q.inp[1] <= w && q.fg !== q.bg, `first-close opening field ${w}px ${th}: no overflow`, q); } } }
  ok(PE.length === 0, 'no page errors', PE);
  console.log('screenshots: ' + SHOT);
} catch (e) { console.log('ERR', e.stack || e.message); bad++ }
if (br) await br.close();
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); process.exit(bad ? 1 : 0);
