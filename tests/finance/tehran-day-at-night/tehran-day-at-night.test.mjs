// tehran-day-at-night.test.mjs (night clock): pays.at / doneAt are UTC; every day of the clinic is the Tehran day. The test server and this test run at a fixed
// 01:30 Tehran on the first day of a Jalali month (1405/11/01 = 2027-01-21; UTC is still 2027-01-20 22:00): a payment, a confirmed plan and
// depEdit's extra deposit row are on 2027-01-21 in the cash day, the management report, the dashboard data (stats.okd) and the dashboard
// page (this month), never on the UTC day before (the previous Jalali month).
// Run: node scripts/run-test.mjs tests/finance/tehran-day-at-night/tehran-day-at-night.test.mjs
import { createRequire } from 'node:module'; import url from 'node:url';
const T = '2027-01-20T22:00:00.000Z', DAY = '2027-01-21', UTCDAY = '2027-01-20';
const shim = new URL('../../harness/night-clock.mjs', import.meta.url).href;
process.env.NIGHT_OFF = String(Date.parse(T) - Date.now()); process.env.NODE_OPTIONS = ((process.env.NODE_OPTIONS || '') + ' --import=' + shim).trim();
await import(shim);
const { start, uuid } = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href);
const req = createRequire(process.env.NODE_TOOLS || url.fileURLToPath(new URL('../../../package.json', import.meta.url))); const { chromium } = req('playwright-core');
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
const W = ms => new Promise(r => setTimeout(r, ms));
const h = await start().catch(async () => { await W(3000); return start() });
const TEH = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' });
ok(h.today() === DAY && new Date().toISOString().slice(0, 10) === UTCDAY, 'the clock is 01:30 Tehran on ' + DAY + ' (UTC still ' + UTCDAY + ')', [h.today(), new Date().toISOString()]);

const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id };
const a = await mk('بیمار شب');
const pre = 'dep-' + a.slice(0, 36) + '-';
await h.must('staff', 'payAdd', { id: a, pid: uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 7000000, by: 'پذیرش', note: '' }, sendId: uuid() });
await h.must('consultant', 'payAdd', { id: a, pid: pre + 'f', pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 5000000, by: 'مشاور', note: 'بیعانه' }, sendId: uuid() });
const q = await h.call('consultant', 'depEdit', { id: a, amount: 8000000, prev: 5000000, pay: { kind: 'cash', pos: '', acct: '', by: 'مشاور' }, sendId: uuid() });
ok(q.ok && q.added === 3000000, 'depEdit 5M → 8M at 01:30 adds 3M', q);
const rows = h.sql(`select id, amount, at from pays where plan='${a}' and st<>'del' order by at`);
ok(rows.length === 3 && rows.every(r => TEH.format(new Date(r.at)) === DAY && r.at.slice(0, 10) === UTCDAY), 'the rows are stored in UTC as always (no stored format changes); their Tehran day is ' + DAY, rows);
const x = rows.find(r => /-x/.test(r.id)) || {};
const cd = await h.must('accountant', 'cashDay', {});
ok(cd.day === DAY && cd.cashIn === 15000000 && cd.pays.some(p => p.at === x.at), 'cash day ' + DAY + ': 7M + 5M + the extra 3M of depEdit', { day: cd.day, cashIn: cd.cashIn });
const cy = await h.must('accountant', 'cashDay', { day: UTCDAY });
ok(cy.cashIn === 0, 'the day before (' + UTCDAY + ') has none of it', cy.cashIn);
const rv = await h.must('manager', 'mgrReport', { kind: 'rev', from: DAY, to: DAY }), rsum = rv.rows.reduce((s, r) => s + (Number(r.cash) || 0), 0);
ok(rsum === 15000000, 'management report «rev» of ' + DAY + ': 15M cash', rv.rows);

const st = await h.must('manager', 'stats', {});
ok(st.today === DAY, 'stats.today is the Tehran day', st.today);
ok(JSON.stringify(st.okd) === JSON.stringify([[0, DAY, 15000000]]), 'stats.okd: the received 15M is on ' + DAY + ' (one row per kind and day), not on ' + UTCDAY, st.okd);
const S = st.S, pr = st.plans.find(r => S[r[0]] === 'confirmed' || S[r[0]] === 'modified') || [];
ok(String(S[pr[2]] || '').slice(0, 10) === UTCDAY && TEH.format(new Date(S[pr[2]])) === DAY, 'the plan was confirmed at 01:30 Tehran: doneAt is UTC ' + UTCDAY + ', its Tehran day ' + DAY, S[pr[2]]);

/* the page: a Tehran browser at the same moment, «این ماه» = from 1405/11/01 */
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  const cx = await br.newContext({ timezoneId: 'Asia/Tehran' }); await cx.route(/googleapis|gstatic/, r => r.abort());
  const p = await cx.newPage(); const PE = []; p.on('pageerror', e => PE.push(String(e)));
  await p.clock.install({ time: Date.now() });
  await p.goto(h.url); await W(1500);
  const en = s => String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٬,]/g, '');
  const k = await p.evaluate(j => { dashboardState.per = 'm1'; dashboardState.data = unpackDashboardStats(j); renderDash(); const t = [...document.querySelectorAll('#dBody .dtable tr')].map(r => [...r.children].map(c => c.textContent));
    return { from: getDashboardPeriodStart('m1'), kpi: [...document.querySelectorAll('#dBody .kpi')].map(x => [x.querySelector('span').textContent, x.querySelector('b').textContent]), last: t[t.length - 1] } }, st);
  const K = l => (k.kpi.find(x => x[0].startsWith(l)) || [])[1];
  ok(k.from === DAY, 'the page: this month starts on ' + DAY, k.from);
  ok(en(K('بیمار پذیرش‌شده')) === '1' && en(K('طرح تأییدشده')) === '1' && en(K('ارزش طرح‌های تأییدشده')) === String(pr[3]), 'dashboard of this month: the patient received and the plan confirmed at 01:30 are in this month', k.kpi);
  ok(en(K('دریافتی')) === '15000000', 'dashboard receipts of this month: 15M', k.kpi);
  ok(k.last && /بهمن/.test(k.last[0]) && en(k.last[1]) === String(pr[3]) && en(k.last[2]) === '15000000', 'month by month: the plan and the 15M are in بهمن, not دی', k.last);
  ok(!PE.length, 'no page errors', PE);
} finally { await br.close(); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
