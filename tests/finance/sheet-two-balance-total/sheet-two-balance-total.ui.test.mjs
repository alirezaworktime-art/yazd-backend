// sheet-two-balance-total.ui.test.mjs (page): accounting sheet «۲ · پرونده‌ها». «مانده نسیه» of a row is the patient's balance at the end of that day, so
// its «جمع» is what the patients of the sheet owe at the end of the period, not the same balance once for every day:
//   patient A: day 1 form 20,000,000, cash 4,200,000 → 15,800,000; day 2 form 1,000,000, cash 2,000,000 → 14,800,000
//   patient B: day 1 form 1,000,000, cash 233,334 → 766,666
//   patient C: day 1 form 30,000,000, cash 10,000,000 → 20,000,000; day 2 cash 5,000,000 without a form (an instalment): no row that day, he owes 15,000,000
//   «جمع» of «مانده نسیه» for the two days = 14,800,000 + 766,666 + 15,000,000 = 30,566,666 on the screen, in Excel and on paper (the server's remEnd,
//   the ledger of these patients at the end of the period); the other totals add their rows
// Run: node scripts/run-test.mjs tests/finance/sheet-two-balance-total/sheet-two-balance-total.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms)), M = 1e6;
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(), d0 = h.today(); let br = null;
const file = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id };
const form = x => h.must('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: '', sendId: uuid(), day: h.today(), plan: '', lines: [], discC: 0, discD: 0, parts: 0, note: '', pays: [], ...x } });
const cash = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const owed = (id, day) => Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}' and day<='${day}'`)[0].b);
try {
  await h.must('accountant', 'finCatalog', {});
  const S = h.sql(`select f.svc, f.payee from fin_fee f join fin_payee p on p.id=f.payee join fin_svc s on s.id=f.svc where p.kind<>'clinic' and s.rule<>'clinic' and f.amount>0 order by f.svc, f.payee limit 1`)[0];
  const a = await file('بیمار دو روز'), b = await file('بیمار یک روز'), c3 = await file('بیمار قسطی');
  await form({ plan: a, lines: [{ svc: S.svc, payee: S.payee, qty: 1, price: 20 * M }] }); await cash(a, 4200000);
  await form({ plan: b, lines: [{ svc: S.svc, payee: S.payee, qty: 1, price: 1 * M }] }); await cash(b, 233334);
  await form({ plan: c3, lines: [{ svc: S.svc, payee: S.payee, qty: 1, price: 30 * M }] }); await cash(c3, 10 * M);
  await h.travel(1); const d1 = h.today();
  await form({ plan: a, lines: [{ svc: S.svc, payee: S.payee, qty: 1, price: 1 * M }] }); await cash(a, 2 * M);
  await cash(c3, 5 * M); // day 2, no form
  await h.must('accountant', 'finSync', {});
  const s2 = await h.must('accountant', 'finXlSheet', { kind: 's2', from: d0, to: d1 }), R = s2.rows.filter(r => r.rem !== undefined), rem = (id, day) => (R.find(r => r.plan === id && r.day === day) || {}).rem;
  ok(R.length === 4 && rem(a, d0) === 15800000 && rem(a, d1) === 14800000 && rem(b, d0) === 766666 && rem(c3, d0) === 20 * M, 'the rows: A 15,800,000 then 14,800,000, B 766,666, C 20,000,000 (one row)', R.map(r => [r.day, r.name, r.rem]));
  ok(rem(a, d0) === owed(a, d0) && rem(a, d1) === owed(a, d1) && rem(b, d0) === owed(b, d1), 'each row is the patient\'s ledger balance at the end of its day', [owed(a, d0), owed(a, d1), owed(b, d1)]);
  const end = owed(a, d1) + owed(b, d1) + owed(c3, d1); ok(end === 30566666 && owed(c3, d1) === 15 * M, 'the three patients owe 30,566,666 at the end of the period, C 15,000,000 of it', [end, owed(c3, d1)]);
  ok(s2.remEnd === end, 'the server sends that figure for the «جمع» row', s2.remEnd);
  // ---- the page
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const c = await br.newContext({ viewport: { width: 1500, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="accountant"]'); await p.fill('#lg_pw', A.PW.accountant); await p.click('#lgGo'); await W(3000);
  await p.evaluate(() => { showView('fin') }); await W(1500);
  await p.evaluate(async PP => { financeState.per.xs2 = Object.assign({}, PP); financeState.sec = 'xs2'; await renderFinancePanel() }, { from: d0, to: d1 }); await p.waitForSelector('[data-ft="xs2T"] tfoot', { timeout: 20000 });
  const num = t => { const s = String(t || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[^\d()\-]/g, ''); return s ? (/^\(/.test(s) ? -1 : 1) * Number(s.replace(/\D/g, '')) : null };
  const scr = await p.evaluate(() => { const T = document.querySelector('[data-ft="xs2T"]'), H = [...T.querySelectorAll('thead th')].map(x => x.innerText.trim()), F = [...T.querySelectorAll('tfoot td')].map(x => x.innerText.trim()), o = {}; H.forEach((k, i) => { o[k] = F[i] }); return { o, rows: T.querySelectorAll('tbody tr').length, note: T.parentElement.parentElement.innerText } });
  ok(scr.rows === 4, 'the screen shows the four rows', scr.rows);
  ok(num(scr.o['مانده نسیه']) === end, 'screen: «جمع» of «مانده نسیه» = owed at the end of the period, 30,566,666', scr.o['مانده نسیه']);
  ok(num(scr.o['کل هزینه درمان']) === 52 * M && num(scr.o['پرداخت نقدی']) === 16433334, 'screen: the amount columns still add their rows', [scr.o['کل هزینه درمان'], scr.o['پرداخت نقدی']]);
  const xl = await p.evaluate(() => { const s = buildFinanceTableExcelSheet('xs2T'); return { head: s.head, foot: s.foot, n: s.rows.length } }), xi = k => xl.foot[xl.head.indexOf(k)];
  ok(xl.n === 4 && xi('مانده نسیه') === end && xi('کل هزینه درمان') === 52 * M && xi('پرداخت نقدی') === 16433334 && xl.foot[0] === 'جمع', 'Excel: the same «جمع» row', [xi('مانده نسیه'), xi('کل هزینه درمان'), xi('پرداخت نقدی')]);
  const pr = await p.evaluate(() => { const d = new DOMParser().parseFromString(buildFinanceTablesPrintHtml(['xs2T']), 'text/html'), o = []; d.querySelectorAll('table').forEach(t => { const H = [...t.querySelectorAll('thead th')].map(x => x.textContent.trim()), F = [...t.querySelectorAll('tfoot td')].map(x => x.textContent.trim()); H.forEach((k, i) => { if (k === 'مانده نسیه') o.push(F[i]) }) }); return o });
  ok(pr.length >= 1 && pr.every(x => num(x) === end), 'print: the same «جمع» of «مانده نسیه»', pr);
  ok(/در پایان دوره، از دفتر بیمار/.test(await p.evaluate(() => document.querySelector('#finBody, .fin, body').innerText)), 'the note above the sheet says what the total of «مانده نسیه» is');
  // ---- one day alone: the total is the balance of that day, as before
  await p.evaluate(async PP => { financeState.per.xs2 = Object.assign({}, PP); await renderFinancePanel() }, { from: d0, to: d0 }); await W(800);
  const one = await p.evaluate(() => { const s = buildFinanceTableExcelSheet('xs2T'); return s.foot[s.head.indexOf('مانده نسیه')] });
  ok(one === 15800000 + 766666 + 20 * M, 'the first day alone: 15,800,000 + 766,666 + 20,000,000', one);
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR ' + (e && e.stack || e)); bad++ }
if (br) await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
