// dashboard-period-months.ui.test.mjs (server + page): each money figure at the top of the manager dashboard is the sum of its own month rows.
// A cheque of 25,000,000 with a due day after this month is marked received today, next to 4,000,000 cash: «دریافتی» of «این ماه» is the
// receipts of this month's row in «ماه به ماه» and of the management report «درآمد و دریافتی ماهانه» for this month, and «۳ ماه», «۱۲ ماه» and
// «همه» are the sums of their rows — the cheque is in the figure only where it is in a month. The same for «ارزش طرح‌های تأییدشده».
// Run: node scripts/run-test.mjs tests/reports/dashboard-period-months/dashboard-period-months.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(), td = h.today(), dd = n => new Date(Date.parse(td) + n * 864e5).toISOString().slice(0, 10); let br = null;
try {
  const name = 'بیمار چک ماه بعد', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  const T = Number(h.sql(`select total from plans where id='${id}'`)[0].total);
  const pay = async p => { const pid = 'p-' + uuid(); await h.must('staff', 'payAdd', { id, pid, pay: { kind: 'cash', pos: '', acct: '', part: 's', by: 'م', note: '', ...p }, sendId: uuid() }); return pid };
  await pay({ amount: 4000000 });
  /* 31 days from today is always after this Jalali month */
  await pay({ kind: 'chq', amount: 25000000, due: dd(31), no: '1000000000004321', bank: 'ملی', ctype: 'sayad', payee: 'نگارین' });
  const cq = h.sql(`select id from pays where plan='${id}' and kind='chq'`)[0].id;
  await h.must('accountant', 'paySet', { pid: cq, st: 'ok', by: 'ح' });
  ok(h.sql(`select st from pays where id='${cq}'`)[0].st === 'ok', 'the cheque due after this month is marked received today');
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const c = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
  await p.goto(h.url); await p.click('[data-lrole="manager"]'); await p.fill('#lg_pw', A.PW.manager); await p.click('#lgGo'); await W(3300); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  await p.evaluate(() => openRoleTile('m1more')); await W(1200); await p.getByText('داشبورد و گزارش', { exact: false }).first().click(); await p.waitForSelector('#dBody .kpi', { timeout: 20000 }); await W(500);
  const read = () => p.evaluate(() => { const en = s => Number(String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[^\d-]/g, ''));
    const kpi = l => { const k = [...document.querySelectorAll('#dBody .kpi')].find(x => x.querySelector('span').textContent.startsWith(l)); return k ? en(k.querySelector('b').textContent) : null };
    return { recv: kpi('دریافتی'), val: kpi('ارزش طرح'), rows: [...document.querySelectorAll('#dBody .dtable tr')].slice(1).map(tr => [...tr.children].map((x, i) => i ? en(x.textContent) : x.textContent)) } });
  const per = async k => { await p.click(`#dPer [data-dper="${k}"]`); await W(400); return read() };
  const sum = (R, i, n) => R.slice(-n).reduce((a, r) => a + r[i], 0);
  const m1 = await per('m1'), cur = m1.rows[m1.rows.length - 1];
  ok(m1.rows.length === 6 && cur[2] >= 4000000, '«این ماه»: the month table has 6 rows and this month holds the cash', m1);
  ok(m1.recv === cur[2], '«این ماه»: «دریافتی» = the receipts of this month\'s row', [m1.recv, cur]);
  ok(m1.val === cur[1] && m1.val === T, '«این ماه»: «ارزش طرح‌های تأییدشده» = this month\'s row = the plan', [m1.val, cur, T]);
  const m3 = await per('m3'); ok(m3.recv === sum(m3.rows, 2, 3) && m3.val === sum(m3.rows, 1, 3), '«۳ ماه»: both figures = the sum of the last three rows', m3);
  const m12 = await per('m12'); ok(m12.rows.length === 12 && m12.recv === sum(m12.rows, 2, 12) && m12.val === sum(m12.rows, 1, 12), '«۱۲ ماه»: both figures = the sum of the twelve rows', m12);
  const all = await per('all'); ok(all.recv === sum(all.rows, 2, 12) && all.val === sum(all.rows, 1, 12), '«همه»: both figures = the sum of the rows (all the records are of this month)', all);
  /* the management report of this month, whole month */
  const mon = await p.evaluate(() => getJalaliMonthRange(...getCurrentJalaliYearMonth()));
  const rev = await h.must('manager', 'mgrReport', { kind: 'rev', from: mon.from, to: mon.to }), got = rev.rows.reduce((a, r) => a + (r.cash || 0) + (r.card || 0) + (r.chq || 0) + (r.arc || 0), 0);
  ok(m1.recv === got, '«این ماه»: «دریافتی» = «درآمد و دریافتی ماهانه» of this month', [m1.recv, got, mon]);
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR ' + (e && e.stack || e)); bad++ }
if (br) await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
