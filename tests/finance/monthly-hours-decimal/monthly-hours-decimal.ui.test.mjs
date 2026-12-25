// monthly-hours-decimal.ui.test.mjs (server + page): the monthly working hours of the accounting settings accept a decimal, also with Persian digits and «٫»,
// and overtime is counted from exactly that number. A whole number works as before; a text that is no number is refused and the setting stays.
// Run: WORKER=<bundle> node monthly-hours-decimal.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
import { start, PW } from '../../harness/audit/A.mjs';
let bad = 0; const PE = [], W = ms => new Promise(r => setTimeout(r, ms)), ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const h = await start(), set = v => h.call('accountant', 'finCatSave', { t: 'set', x: { stdHours: v } }), std = async () => (await h.must('accountant', 'finCatalog', {})).set.stdHours;
for (const [t, n] of [[176, 176], ['176', 176], ['176.5', 176.5], ['۱۷۶٫۵', 176.5], ['۱۷۶/۵', 176.5], [176.25, 176.25], ['۱۷۶٫۲۵', 176.25]]) { const r = await set(t), s = await std(); ok(r.ok && s === n, 'typed ' + JSON.stringify(t) + ' is ' + n, [r, s]) }
{ const r = await set('حدود ۱۸۰'); ok(r.ok === false && /ساعت کار/.test(r.error) && await std() === 176.25, 'a text is refused, the setting stays', [r, await std()]) }
/* 190 hours and 18 minutes in a month (19 days × 10 h, one short day): 500,000 per hour, factor 1.4 */
await h.must('accountant', 'finCatSave', { t: 'emp', x: { name: 'کارمند آزمایشی', uid: 'u-hours', base: 0, hourly: 500000, allow: 0, insured: false } });
for (let i = 1; i <= 20; i++) { const d = '2026-10-' + String(i).padStart(2, '0'), a = Date.parse(d + 'T05:00:00Z'), hr = i < 20 ? 10 : .3; h.sql(`insert into att (id,uid,name,role,day,inAt,outAt) values ('a${i}','u-hours','x','staff','${d}','${new Date(a).toISOString()}','${new Date(a + hr * 36e5).toISOString()}')`) }
const row = async () => (await h.must('accountant', 'finPayroll', { month: '2026-10', from: '2026-10-01', to: '2026-10-31' })).rows[0];
for (const [v, ot, pay] of [['۱۷۶', 14.3, 10010000], ['۱۷۶٫۵', 13.8, 9660000], ['۱۷۶٫۲۵', 14.05, 9835000]]) { await set(v); const r = await row(); ok(r.hours === 190.3 && r.otH === ot && r.ot === pay && r.gross === pay, 'over ' + v + ' hours: ' + ot + ' hours of overtime, ' + pay, r) }
/* 190 hours and 15 minutes: counted from the minutes, not from 190.3 hours */
h.sql("update att set outAt=strftime('%Y-%m-%dT%H:%M:%fZ', inAt, '+15 minutes') where id='a20'");
for (const [v, ot, pay] of [['176', 14.25, 9975000], ['۱۷۶٫۵', 13.75, 9625000], ['۱۷۶٫۲۵', 14, 9800000]]) { await set(v); const r = await row(); ok(r.hours === 190.25 && r.otH === ot && r.ot === pay, '190:15 over ' + v + ' hours: ' + ot + ' hours, ' + pay, r) }
await set(176);
/* the settings page, on a phone and on a computer */
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const vw of [390, 1366]) { const c = await br.newContext({ viewport: { width: vw, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="accountant"]'); await p.fill('#lg_pw', PW.accountant); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  const form = async () => { await p.evaluate(async () => { showView('fin'); await loadFinanceCatalog(true); financeState.sec = 'set'; financeState.stab = 'gen'; await renderFinancePanel() }); await W(1000) };
  await form(); await p.fill('#gs_stdHours', vw === 390 ? '۱۷۶٫۵' : '۱۸۰٫۲۵'); if (process.env.SHOT) { await p.evaluate(() => $('gs_stdHours').scrollIntoView({ block: 'center' })); await p.screenshot({ path: process.env.SHOT + '/hours-' + vw + '.png' }) } await p.evaluate(() => $('gsSave').click()); await W(1500);
  ok(await std() === (vw === 390 ? 176.5 : 180.25), vw + ' typed on the page and stored', await std()); await form(); const v = await p.evaluate(() => [$('gs_stdHours').value, $('gs_stdHours').inputMode, document.documentElement.scrollWidth <= innerWidth]); ok(v[0] === (vw === 390 ? '۱۷۶.۵' : '۱۸۰.۲۵') && v[1] === 'decimal' && v[2], vw + ' shown exactly, the number keypad with a decimal sign', v); await c.close() }
ok(!PE.length, 'no page errors', PE); await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
