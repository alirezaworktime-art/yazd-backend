// five-year-month-tables.ui.test.mjs (server + page): the month table of a management report has every month of the period, also of the longest
// period the server takes (five years: 1830 days touch 61 or 62 Jalali months). Receipts 9,123,456 and an expense 1,500,000 are recorded today; in
// «درآمد و دریافتی ماهانه» and «هزینه در برابر درآمد» of a custom five-year period the last row is this month and the «جمع» row holds both amounts.
// Run: node scripts/run-test.mjs tests/reports/five-year-month-tables/five-year-month-tables.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(), td = h.today(), from = new Date(Date.parse(td) - 1829 * 864e5).toISOString().slice(0, 10); let br = null;
try {
  const name = 'بیمار ماه شصت‌ویکم', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  const pay = p => h.must('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', by: 'م', note: '', ...p }, sendId: uuid() });
  await pay({ amount: 7123456 }); await pay({ kind: 'card', amount: 2000000 });
  await h.must('accountant', 'expAdd', { e: { day: td, amount: '1500000', pay: 'cash', cat: 'rent', note: 'آزمون' }, by: 'ح', sendId: uuid() });
  const srv = await h.must('manager', 'mgrReport', { kind: 'rev', from, to: td });
  ok(srv.rows.reduce((a, r) => a + (r.cash || 0) + (r.card || 0), 0) === 9123456, 'the server takes the period of 1830 days and its rows hold the receipts of today');
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const c = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
  await p.goto(h.url); await p.click('[data-lrole="manager"]'); await p.fill('#lg_pw', A.PW.manager); await p.click('#lgGo'); await W(3300); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  await p.evaluate(() => openRoleTile('m1more')); await W(1200); await p.getByText('داشبورد و گزارش', { exact: false }).first().click(); await W(2500); await p.click('[data-ux6d="1"]'); await W(1500);
  const jFrom = await p.evaluate(d => toEnglishDigits(formatJalaliDay(d)), from), thisMonth = await p.evaluate(d => formatJalaliMonthLabel(getJalaliMonthDashKey(d)), td);
  /* the table of the open report: month labels, and the «جمع» row by column heading */
  const table = id => p.evaluate(id => { const en = s => { const t = String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)), n = Number(t.replace(/[^\d]/g, '')); return /^\(/.test(t.trim()) ? -n : n };
    const T = document.querySelector(`[data-ft="${id}"]`); if (!T) return null; const H = [...T.querySelectorAll('thead th')].map(x => x.textContent.trim()), F = [...T.querySelectorAll('tfoot td')].map(x => x.textContent.trim()), foot = {}; H.forEach((l, i) => { if (i) foot[l] = en(F[i]) });
    return { months: [...T.querySelectorAll('tbody tr')].map(tr => tr.children[0].textContent.trim()), foot } }, id);
  const open = async kind => { await p.click(`[data-mrrep="${kind}"]`); await W(800); await p.click('[data-mrpre="c"]'); await W(300); await p.fill('#mrFrom', jFrom); await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelectorAll('.fx2dp').forEach(x => x.remove())); await p.click('#mrGo'); await W(3000) };
  await open('rev'); const rev = await table('mrrev');
  ok(rev && (rev.months.length === 61 || rev.months.length === 62), '«درآمد و دریافتی ماهانه»: the five-year period has all its 61 or 62 months', rev && [rev.months.length, rev.months.slice(-2)]);
  ok(rev && rev.months[rev.months.length - 1] === thisMonth, 'its last row is this month', rev && [rev.months.slice(-2), thisMonth]);
  ok(rev && rev.foot['نقد'] === 7123456 && rev.foot['کارت'] === 2000000 && rev.foot['جمع دریافتی'] === 9123456, 'its «جمع» row holds the receipts of today', rev && rev.foot);
  await open('pl'); const pl = await p.evaluate(() => [...document.querySelectorAll('#mrOut [data-ft]')].map(x => x.dataset.ft));
  const plt = await table(pl[0]);
  ok(plt && (plt.months.length === 61 || plt.months.length === 62) && plt.months[plt.months.length - 1] === thisMonth, '«هزینه در برابر درآمد»: all the months, the last one this month', plt && [pl, plt.months.length, plt.months.slice(-2)]);
  ok(plt && Object.values(plt.foot).includes(9123456) && Object.values(plt.foot).includes(1500000), 'its «جمع» row holds the receipts and the expense of today', plt && plt.foot);
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR ' + (e && e.stack || e)); bad++ }
if (br) await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
