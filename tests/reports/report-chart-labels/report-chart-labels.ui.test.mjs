// report-chart-labels.ui.test.mjs (page), work item fa1 P-chart-labels — the shared report chart (buildBarChartHtml, used by the manager's reports MRS.chart and the
// inventory reports stockReportState.chart) had a fixed 36px value column: a long value (246,913,578 in «دریافتی خالص ماهانه» of «درآمد و دریافتی ماهانه»)
// ran out of the chart box at the left edge and was cut («۹۱۳,۵۷۸»). Every value label must be fully inside the chart box, not clipped, and not
// over its bar — desktop 1400px and phone 375px, light and dark theme; no horizontal page scroll, no page errors.
// Checks: the real report «rev» with paper-file payments of 123,456,789 (two in one month = 246,913,578), plus charts drawn by buildBarChartHtml itself
// with very long, negative and tiny values and a long label.
// Run: WORKER=<bundle> node report-chart-labels.ui.test.mjs   (node scripts/run-test.mjs tests/reports/report-chart-labels/report-chart-labels.ui.test.mjs)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start();
const D0 = h.today(), dd = n => new Date(Date.parse(D0) + n * 864e5).toISOString().slice(0, 10);
const imp = (day, tooth, price) => ({ id: 'l' + uuid().slice(0, 10), k: 'imp', day, doc: 'دکتر نمونه', teeth: [tooth], n: 1, price, imp: { [tooth]: { b: 'Root', d: '4', l: '10' } } });
const paper = (i, days) => h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: { v6: 1, name: 'کاغذی ' + i, phone: '0913111230' + i, nid: '', age: '40', city: 'یزد', doc: 'دکتر نمونه', pfile: '779' + i,
  lines: [imp(dd(days[0] - 5), 'UR6', 400000000)], pays: days.map(n => ({ id: 'p' + uuid().slice(0, 12), amount: 123456789, day: dd(n), meth: 'cash', note: '' })), disc: {}, settled: false, rem: '', open: false } });
await paper(1, [-40, -41]); await paper(2, [-70]); await paper(3, [-100, -101]);
const SHOT = process.env.SHOTS || join(tmpdir(), 'fa1p-shots'); try { mkdirSync(SHOT, { recursive: true }) } catch (e) {}
// every .i2chart on the page: each value text (Range box, not the element box) inside the chart box and the .usage padding box, not clipped
// inside its element, not over its bar; labels inside the chart box (span text may end with an ellipsis only when asked)
const measure = (spanFull) => [...document.querySelectorAll('.i2chart')].map(S => {
  const R = S.getBoundingClientRect(), U = S.querySelector('.usage'), UR = U.getBoundingClientRect(), cs = getComputedStyle(U);
  const uin = { l: UR.left + parseFloat(cs.paddingLeft) - 0.5, r: UR.right - parseFloat(cs.paddingRight) + 0.5 }, out = [];
  const tb = e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect() };
  S.querySelectorAll('.ubar').forEach((u, k) => { const [sp, bar, b] = u.children, t = tb(b), br = bar.getBoundingClientRect(), st = tb(sp), sr = sp.getBoundingClientRect();
    if (t.left < R.left - 0.5 || t.right > R.right + 0.5) out.push([k, 'value out of chart', b.textContent, Math.round(t.left - R.left), Math.round(R.right - t.right)]);
    if (t.left < uin.l || t.right > uin.r) out.push([k, 'value out of padding', b.textContent]);
    if (b.scrollWidth > b.clientWidth + 1) out.push([k, 'value clipped', b.textContent, b.scrollWidth, b.clientWidth]);
    if (t.width < 4) out.push([k, 'value empty', b.textContent]);
    if (t.right > br.left + 0.5 && t.left < br.right - 0.5 && br.width > 0) out.push([k, 'value over bar', b.textContent]);
    if (sr.left < R.left - 0.5 || sr.right > R.right + 0.5) out.push([k, 'label out of chart', sp.textContent]);
    if (Math.min(st.right, sr.right) > br.left + 0.5 && Math.max(st.left, sr.left) < br.right - 0.5 && br.width > 0) out.push([k, 'label over bar', sp.textContent]);
    if (spanFull && sp.scrollWidth > sp.clientWidth + 1) out.push([k, 'label clipped', sp.textContent]);
    if (br.left < R.left - 0.5 || br.right > R.right + 0.5) out.push([k, 'bar out of chart']) });
  return { title: S.querySelector('.sys-h b').textContent, n: S.querySelectorAll('.ubar').length, vals: [...S.querySelectorAll('.ubar b')].map(b => b.textContent), out } });
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const dark of [false, true]) for (const vw of [1400, 375]) {
  const tag = (dark ? 'dark ' : 'light ') + vw, PE = [];
  const c = await br.newContext({ viewport: { width: vw, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await c.route(/googleapis|gstatic/, r => r.abort());
  const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
  await p.goto(h.url); await p.click('[data-lrole="manager"]'); await p.fill('#lg_pw', A.PW.manager); await p.click('#lgGo'); await W(3300); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  await p.evaluate(() => openRoleTile('m1more')); await W(1200); await p.getByText('داشبورد و گزارش', { exact: false }).first().click(); await W(2500); await p.click('[data-ux6d="1"]'); await W(1500);
  if (vw > 500) await p.click('[data-mrrep="rev"]'); else await p.selectOption('#mrSel', 'rev'); await W(800);
  await p.fill('#mrFrom', '1404/01/01'); await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelectorAll('.fx2dp').forEach(x => x.remove())); await p.click('#mrGo'); await W(3000);
  const m1 = await p.evaluate(measure, true);
  ok(m1.length === 1 && m1[0].n >= 3, tag + ' rev: chart «دریافتی خالص ماهانه» drawn', m1.map(x => [x.title, x.n]));
  const big = m1.flatMap(x => x.vals).filter(v => v.replace(/[^\d۰-۹]/g, '').length >= 9);
  ok(big.length >= 2, tag + ' rev: the long values (246,913,578) are in the chart', m1.flatMap(x => x.vals));
  ok(m1.every(x => !x.out.length), tag + ' rev: every value and label fully inside the chart box', m1.map(x => x.out));
  await p.locator('.i2chart').first().scrollIntoViewIfNeeded(); await p.locator('.i2chart').first().screenshot({ path: join(SHOT, 'fa1p-rev-' + tag.replace(' ', '-') + '.png') });
  // the shared function itself: very long, negative and tiny values and a long label, in the same report box
  await p.evaluate(() => { const O = document.getElementById('mrOut'); O.innerHTML += buildBarChartHtml({ title: 'نمونه', bars: [{ l: 'فروردین ۱۴۰۴', v: 98765432109876 }, { l: 'یک نام بسیار بسیار طولانی برای یک قلم انبار که جا نمی‌شود', v: -246913578 }, { l: 'آبان', v: 5 }, { l: 'آذر', v: 0 }] }) });
  const m2 = await p.evaluate(measure, false);
  ok(m2.length === 2 && m2[1].n === 4, tag + ' buildBarChartHtml: sample chart drawn', m2.map(x => [x.title, x.n]));
  ok(m2.every(x => !x.out.length), tag + ' buildBarChartHtml: very long / negative values fully inside the chart box', m2.map(x => x.out));
  await p.locator('.i2chart').nth(1).scrollIntoViewIfNeeded(); await p.locator('.i2chart').nth(1).screenshot({ path: join(SHOT, 'fa1p-sample-' + tag.replace(' ', '-') + '.png') });
  const sw = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  ok(sw[0] <= sw[1], tag + ' no horizontal page scroll', sw);
  ok(!PE.length, tag + ' no page errors', PE);
  await c.close() }
await br.close(); h.stop(); console.log('shots: ' + SHOT); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
