// payments-list-total.ui.test.mjs (page): the accounting list «پرداخت‌ها، هزینه‌ها و خریدها» lists what was bought and what was paid, each once.
// A patient's receipt is not in it, and a cheque given to a supplier counts once (when it is issued; cashing it moves the same money at the bank
// and adds no row), so «جمع» is the purchase plus its payment, not three or nine times the purchase.
// Run: node scripts/run-test.mjs tests/finance/payments-list-total/payments-list-total.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A; const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const acc = (a, b) => h.must('accountant', a, { by: 'حسابدار', sendId: uuid(), ...b }), day = h.today(), pname = 'شرکت الف', party = 'v:' + pname.replace(/[\s‌.]/g, '');
const num = s => Number(String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[^0-9]/g, ''));
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), PE = [];
try {
  await acc('finSync', {});
  // a patient pays 60,000,000 cash at the reception
  const name = 'بیمار فهرست پرداخت', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() });
  // a credit purchase of 10,000,000, a cheque of 10,000,000 given for it, the cheque cashed
  await acc('finMove', { m: { t: 'buy', day, amount: 10000000, acc: '1108', pname, desc: 'فاکتور ۱۲' } });
  const bank = h.sql('select id from fin_bank limit 1')[0]; await acc('finChqo', { op: 'new', c: { no: '777', bank: bank.id, amount: 10000000, day, due: day, acc: '2101', party, pname } });
  await acc('finChqo', { op: 'paid', id: h.sql("select id from fin_chqo where no='777'")[0].id, day }); await acc('finSync', {});
  const v = (await h.must('accountant', 'finParties', { acc: '2101', all: 1 })).rows[0]; ok(v.cr === 10000000 && v.dr === 10000000 && v.bal === 0, '0.1 the supplier account: bought 10,000,000, paid 10,000,000, balance 0', v);
  const c = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="accountant"]'); await p.fill('#lg_pw', A.PW.accountant); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  const list = async () => { await p.evaluate(async d => { showView('fin'); financeState.sec = 'pay'; financeState.per.pay = { from: d, to: d }; const B = document.getElementById('finB'); if (B) B.innerHTML = ''; await renderFinancePanel() }, day); await p.waitForSelector('[data-ft="fpD"]', { timeout: 30000 });
    return p.evaluate(() => { const t = document.querySelector('[data-ft="fpD"]'); return { rows: financeTables.fpD.rows.map(r => [r.src, r.amount]), shown: [...t.querySelectorAll('tbody tr')].map(r => r.children[3] ? r.children[3].textContent : ''), foot: t.querySelector('tfoot') ? t.querySelector('tfoot').textContent : '' } }) };
  let L = await list();
  ok(!L.rows.some(r => r[0] === 'دریافت از بیمار') && !L.shown.includes('دریافت از بیمار'), '1.1 the patient\'s receipt of 60,000,000 is not in the list', L);
  ok(JSON.stringify(L.rows.map(r => r[0]).sort()) === JSON.stringify(['خرید', 'صدور چک'].sort()) && L.rows.every(r => r[1] === 10000000) && L.shown.length === 2, '1.2 two rows: the purchase and the cheque given for it, 10,000,000 each; cashing the cheque adds no row', L);
  ok(num(L.foot) === 20000000, '1.3 «جمع» 20,000,000: bought 10,000,000 and paid 10,000,000', L.foot);
  // a cost paid in cash is listed once
  await acc('finMove', { m: { t: 'pay', day, amount: 2000000, acc: '6107', from: '1101', desc: 'کارمزد' } }); await acc('finSync', {}); L = await list();
  const e = L.rows.filter(r => r[1] === 2000000); ok(e.length === 1 && e[0][0] === 'پرداخت' && L.rows.length === 3 && num(L.foot) === 22000000, '2.1 a cost of 2,000,000 paid in cash: one more row, «جمع» 22,000,000', L);
} catch (e) { console.log('ERR', e.message.slice(0, 500)); bad++ }
ok(!PE.length, 'no page errors', PE.slice(0, 3)); await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
