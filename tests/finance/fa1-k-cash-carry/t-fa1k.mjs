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
  ok(r.ok === false && /تا حالا بسته نشده/.test(r.error || '') && /اول روزی را/.test(r.error || '') && !row(D1) && docs('cash').length === 0, 'first close below zero refused with what to do (close the earlier day first), no row, no voucher', r);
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
  ok(c.closed && c.closed.opening === 6500000 && c.closed.expected === 7500000 && c.closed.counted === 7400000 && c.closed.diff === -100000 && c.closed.cashIn === 1 * M && c.closed.xOut === 0 && c.closed.xIn === 0, 'stored close of D6: opening, expected, counted, diff', c.closed);
  ok(c.expected === 7300000, 'the live expected follows the records (the page shows the stored values and a note)', c.expected);
  await h.must('accountant', 'expDel', { eid: h.sql(`select id from exp where day='${D6}' and note='بعد از بستن'`)[0].id });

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

  // ---- 8) the page: labels and stored values, desktop / phone, light / dark
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await ctx.route(/googleapis|gstatic/, x => x.abort());
  const p = await ctx.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
  await p.goto(h.url); await p.click('[data-lrole="accountant"]'); await p.fill('#lg_pw', A.PW.accountant); await p.click('#lgGo'); await W(3000);
  await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); await p.evaluate(() => show('acc')); await W(1500);
  const view = async day => { await p.evaluate(d => { document.getElementById('ac_day').value = jDay(d) }, day); await p.click('#acGo'); await W(1200); return p.evaluate(() => document.querySelector('#acBox .diffbox').innerText) };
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
  // Screenshots (closed day, old-style closed row, never-closed day):
  for (const [w, ht] of [[1400, 900], [375, 812]]) for (const th of ['light', 'dark']) {
    await p.setViewportSize({ width: w, height: ht }); await p.evaluate(x => { document.documentElement.dataset.theme = x }, th);
    for (const d of [D8, D2, D0]) { await view(d);
      const o = await p.evaluate(() => { const b = document.querySelector('#acBox .diffbox'), R = b.getBoundingClientRect(); return { ov: document.documentElement.scrollWidth - window.innerWidth, box: [Math.round(R.left), Math.round(R.right)], inner: [...b.querySelectorAll('*')].filter(e => e.scrollWidth - e.clientWidth > 1 && getComputedStyle(e).overflowX === 'visible').length, bg: getComputedStyle(b).backgroundColor, fg: getComputedStyle(b.querySelector('td')).color } });
      await (await p.$('#acBox .diffbox')).screenshot({ path: join(SHOT, `cash-${d === D8 ? 'closed-new' : d === D2 ? 'old-row' : 'never-closed'}-${w}-${th}.png`) });
      ok(o.ov <= 0 && o.inner === 0 && o.box[0] >= 0 && o.box[1] <= w && o.bg !== o.fg, `cash summary ${w}px ${th}: no overflow`, o); } }
  ok(PE.length === 0, 'no page errors', PE);
  console.log('screenshots: ' + SHOT);
} catch (e) { console.log('ERR', e.stack || e.message); bad++ }
if (br) await br.close();
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); process.exit(bad ? 1 : 0);
