// partial-lists.ui.test.mjs (server + page): a very long list is sent in part (500 debtors, 3,000 receipts for «مالی»; 300 debtors for the accountant).
// The page then says how many rows came of how many, and its «جمع» row, in Excel and on paper too, is the figure of the whole list, the same as the card.
//   521 debtors (rows cloned straight into the test database) → «مالی ← بدهی بیماران»: «۵۰۰ ردیف از ۵۲۱», «جمع» of «مانده» = the card
//   3,121 receipts of one day → «مالی ← دریافتی‌ها»: «۳٬۰۰۰ ردیف از ۳٬۱۲۱», «جمع» of «دریافت‌شده» = «جمع دریافتی»; no «اکسل همه را دارد»
//   accountant «صندوق و هزینه»: the debtors list is not on this page (it is in «مالی»), and the line about its 300 of 521 does not stay behind alone. The line itself: page-table-totals.test.mjs
// Run: node scripts/run-test.mjs tests/reports/partial-lists/partial-lists.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms)), M = 1e6;
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(), td = h.today(); let br = null;
try {
  const name = 'بیمار بدهکار', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  await h.must('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 1 * M, by: 'م', note: '' }, sendId: uuid() });
  const T = Number(h.sql(`select total from plans where id='${id}'`)[0].total), pid = h.sql(`select id from pays where plan='${id}'`)[0].id;
  // 520 more debtors (clone i paid 1,000,000 + i × 10,000) and 2,600 more receipts of 1,000 toman, written straight into the test database
  const pc = h.sql(`pragma table_info(plans)`).map(c => c.name).filter(c => c !== 'id').join(','), yc = h.sql(`pragma table_info(pays)`).map(c => c.name).filter(c => !['id', 'plan', 'amount'].includes(c)).join(',');
  h.sql(`with recursive s(i) as (select 1 union all select i+1 from s where i<520) insert into plans (id,${pc}) select 'clone-'||i,${pc} from plans, s where plans.id='${id}'`);
  h.sql(`with recursive s(i) as (select 1 union all select i+1 from s where i<520) insert into pays (id,plan,amount,${yc}) select 'cp-'||i,'clone-'||i,1000000+i*10000,${yc} from pays, s where pays.id='${pid}'`);
  h.sql(`with recursive s(i) as (select 1 union all select i+1 from s where i<2600) insert into pays (id,plan,amount,${yc}) select 'small-'||i,'${id}',1000,${yc} from pays, s where pays.id='${pid}'`);
  const paid = i => 1 * M + i * 10000, owe = (T - 1 * M - 2600 * 1000) + [...Array(520).keys()].reduce((a, k) => a + T - paid(k + 1), 0), got = Number(h.sql(`select sum(amount) s from pays where st='ok'`)[0].s);
  // ---- the server
  const m1 = await h.must('manager', 'm1Rep', { from: td, to: td }), ac = await h.must('accountant', 'accReport', { from: td, to: td });
  ok(m1.debt.n === 521 && m1.debt.total === owe && m1.debt.rows.length === 500, '«مالی»: 521 debtors owe the expected sum, 500 rows are sent', [m1.debt.n, m1.debt.total, owe, m1.debt.rows.length]);
  ok(m1.debt.sum && m1.debt.sum.rest === owe && m1.debt.sum.paid === got && m1.debt.sum.total === 521 * T, '«مالی»: the sums of the whole debtors list come with it', m1.debt.sum);
  ok(m1.rcv.total === got && m1.rcv.rows.length === 3000 && m1.rcv.n === 3121, '«مالی»: 3,121 receipts, 3,000 rows are sent with the count of all', [m1.rcv.total, got, m1.rcv.rows.length, m1.rcv.n]);
  ok(ac.debtSum === owe && ac.debt.length === 300 && ac.debtN === 521, 'accountant: 300 debtors are sent with the count of all', [ac.debtSum, ac.debt.length, ac.debtN]);
  // ---- the page: «مالی»
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const open = async role => { const c = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
    await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); return p };
  const num = t => { const s = String(t || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[^\d]/g, ''); return s ? Number(s) : null };
  const read = (p, ft) => p.evaluate(ft => { const T = document.querySelector(`[data-ft="${ft}"]`), H = [...T.querySelectorAll('thead th')].map(x => x.innerText.trim()), F = [...T.querySelectorAll('tfoot td')].map(x => x.innerText.trim()), o = {}; H.forEach((k, i) => { o[k] = F[i] });
    const s = buildFinanceTableExcelSheet(ft), xf = {}; s.head.forEach((k, i) => { xf[k] = s.foot[i] }); const pr = new DOMParser().parseFromString(buildFinanceTablesPrintHtml([ft]), 'text/html');
    return { foot: o, count: T.querySelector('.ftn').innerText, text: T.innerText.slice(-400), shown: T.querySelectorAll('tbody tr').length, xl: { rows: s.rows.length, foot: xf, sub: s.sub }, print: { h2: pr.querySelector('h2').textContent, foot: [...pr.querySelectorAll('tfoot td')].map(x => x.textContent.trim()) } } }, ft);
  const p = await open('manager'); await p.evaluate(() => openRoleTile('m1')); await W(2000);
  await p.evaluate(td => { financeOverview.pk = 'c'; financeOverview.per = { from: td, to: td }; financeOverview.sec = 'debt'; return loadFinanceOverview() }, td); await p.waitForSelector('[data-ft="m1debt"] tfoot', { timeout: 30000 }); await W(500);
  let v = await read(p, 'm1debt');
  ok(/۵۰۰ ردیف از ۵۲۱/.test(v.count) && /۵۰۰ ردیف از ۵۲۱ ردیف این فهرست آمده است/.test(v.text), 'debtors: the heading and a line under the table say «۵۰۰ ردیف از ۵۲۱»', [v.count, v.text.slice(-160)]);
  ok(num(v.foot['مانده']) === owe && num(v.foot['پرداخت‌شده']) === got && num(v.foot['کل درمان']) === 521 * T, 'debtors: the «جمع» row is the figure of all 521, the same as the card', v.foot);
  ok(v.xl.rows === 500 && v.xl.foot['مانده'] === owe && /۵۰۰ ردیف از ۵۲۱/.test(v.xl.sub), 'debtors, Excel: 500 rows, the same «جمع» and the same line', [v.xl.rows, v.xl.foot['مانده'], v.xl.sub]);
  ok(/۵۰۰ ردیف از ۵۲۱/.test(v.print.h2) && v.print.foot.some(x => num(x) === owe), 'debtors, print: the same', [v.print.h2, v.print.foot]);
  await p.evaluate(() => { financeOverview.sec = 'rcv'; renderFinanceOverview() }); await p.waitForSelector('[data-ft="m1rcv"] tfoot', { timeout: 20000 }); v = await read(p, 'm1rcv');
  ok(/۳٬۰۰۰ ردیف از ۳٬۱۲۱/.test(v.count) && /۳٬۰۰۰ ردیف از ۳٬۱۲۱ ردیف این فهرست آمده است/.test(v.text) && v.shown === 500, 'receipts: «۳٬۰۰۰ ردیف از ۳٬۱۲۱», 500 on the screen', [v.count, v.text.slice(-200), v.shown]);
  ok(!/همه را دارد/.test(v.text) && /همین ۳٬۰۰۰ ردیف/.test(v.text), 'receipts: the line no longer says that Excel has every row', v.text.slice(-200));
  ok(num(v.foot['دریافت‌شده']) === got && v.xl.foot['دریافت‌شده'] === got && v.xl.rows === 3000 && v.print.foot.some(x => num(x) === got), 'receipts: «جمع» of «دریافت‌شده» = «جمع دریافتی» on the screen, in Excel and on paper', [v.foot, v.xl.foot, got]);
  // a list that comes whole is as before
  await p.evaluate(() => { financeOverview.sec = 'pl'; renderFinanceOverview() }); await W(500);
  const w = await p.evaluate(() => { const T = document.querySelector('[data-ft="m1expr"]'); return { count: T.querySelector('.ftn').innerText, note: T.querySelectorAll('p.note').length } });
  ok(!/از/.test(w.count) && w.note === 0, 'a list that came whole has no such line', w);
  // ---- the page: accountant «صندوق و هزینه»
  const q = await open('accountant'); await q.evaluate(() => loadAccRep()); await W(2500);
  const t = await q.evaluate(() => document.getElementById('arBox').textContent);
  ok(/درآمد وصول‌شده/.test(t) && !/بدهکاران \(پرداخت/.test(t) && !/نفرِ این فهرست آمده است/.test(t), 'accountant: the report is there, without the debtors list and without its line left alone', t.slice(0, 400));
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR ' + (e && e.stack || e)); bad++ }
if (br) await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
