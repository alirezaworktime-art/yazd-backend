// purchase-budget-months.test.mjs (server): the stock report «بودجه‌ی خرید در برابر خرید واقعی» counts the purchases of every month of its period,
// also of the longest period the server takes (1830 days, 61 or 62 Jalali months): a purchase of 5,000,000 recorded today is in the row of the last month.
// Run: node scripts/run-test.mjs tests/reports/five-year-month-tables/purchase-budget-months.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), td = h.today(), add = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), from = add(td, -1829);
/* the Jalali months from … to, as the page sends them: key, first and last day inside the period */
const jal = d => { const p = new Intl.DateTimeFormat('en-US-u-ca-persian', { timeZone: 'UTC', year: 'numeric', month: '2-digit' }).formatToParts(new Date(d + 'T12:00:00Z')); return p.find(x => x.type === 'year').value + '-' + p.find(x => x.type === 'month').value };
const months = []; for (let d = from; d <= td; d = add(d, 1)) { const k = jal(d), m = months[months.length - 1]; if (m && m.k === k) m.to = d; else months.push({ k, from: d, to: d }) }
try {
  await h.must('inventory', 'invMove', { type: 'in', spec: { kind: 'fix', b: 'IZA', sys: 'S', d: '4', l: '10' }, n: 5, price: 1000000, sendId: uuid() });
  ok(months.length === 61 || months.length === 62, 'a period of 1830 days touches 61 or 62 Jalali months', months.length);
  const j = await h.must('manager', 'invReport', { kind: 'bud', from, to: td, f: {}, p: { months } }), last = months[months.length - 1].k;
  ok(j.rows.some(r => r.month === last && r.act === 5000000), 'the purchase of today is in the row of the last month', [last, j.rows]);
  ok(j.rows.reduce((a, r) => a + r.act, 0) === 5000000, 'the purchases of the report add up to 5,000,000', j.rows);
} catch (e) { console.log('ERR ' + (e && e.stack || e)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
