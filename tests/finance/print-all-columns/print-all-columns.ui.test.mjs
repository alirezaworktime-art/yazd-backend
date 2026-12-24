// print-all-columns.ui.test.mjs (page): the printed sheets «۲ · پرونده‌ها» and «محاسبات پزشکان» hold every column of the table on the paper (A4 landscape), the parts of
// a wide table repeat what names the row, every cell and sum is printed once and unchanged; a table that fits is printed as before.
// Run: node scripts/run-test.mjs tests/finance/print-all-columns/print-all-columns.ui.test.mjs   (PDFDIR=<folder> also writes the PDFs)
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href);
let bad = 0; const PE = []; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(), td = h.today(); let br = null;
const svcs = ['ایمپلنت کره‌ای', 'ایمپلنت ایتالیایی', 'جراحی نسج سخت 1', 'GBR', 'سینوس لیفت باز', 'آلوئولوپلاستی', 'آنکاوری', 'هیلینگ امانی'];
const S2 = Array.from({ length: 40 }, (_, i) => ({ day: td, no: i + 1, inv: 'v' + i, plan: '', file: String(80800 + i), nid: '1234567890', name: 'بیمار آزمایشی شماره ' + (i + 1), phone: '09120000000', doc: i % 2 ? 'دکتر نمونه‌ی یکم' : 'دکتر نمونه‌ی دوم',
  c: Object.fromEntries(svcs.map((s, k) => [s, (i + k) % 5 + 1])), by: '', total: 385000000 + i, discC: 12500000 + i, discD: 3500000, remC: 0, parts: 4200000, prevD: 125000000, prevC: 0, cash: 210000000 + i, chq: 175000000 + i, rem: 88000000 - i }));
const XD = Array.from({ length: 40 }, (_, i) => ({ day: td, no: i + 1, inv: 'v' + i, name: 'بیمار آزمایشی شماره ' + (i + 1), file: String(80800 + i), nid: '1234567890', doc: 'دکتر نمونه‌ی یکم', svc: svcs[i % 8], qty: i % 4 + 1, tariff: 21000000, fee: 84000000 + i, init: 'دکتر نمونه‌ی دوم', discD: 1500000, final: 82500000 + i, bill: 385000000 + i,
  note: i % 3 ? '' : i % 2 ? 'دندان ۳۶ · فیکسچر با پیوند همزمان' : 'شماره‌ی_پیگیری_بلند_بدون_فاصله_که_در_یک_سطر_جا_نمی‌شود_و_باید_شکسته_شود_1234567890', phone: '09120000000' }));
try {
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const c = await br.newContext({ viewport: { width: 1366, height: 768 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
  await c.route(h.url, async r => { let q = {}; try { q = JSON.parse(r.request().postData() || '{}') } catch (e) { } if (q.action !== 'finXlSheet') return r.continue(); await r.fulfill({ json: { ok: true, from: td, to: td, svcs, rows: q.kind === 's2' ? S2 : XD } }) });
  const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="accountant"]'); await p.fill('#lg_pw', A.PW.accountant); await p.click('#lgGo'); await W(3000); await p.evaluate(() => { showView('fin') }); await W(1200);
  const paper = await (await br.newContext({ viewport: { width: 1047, height: 718 }, locale: 'fa-IR' })).newPage(); await paper.route(/googleapis|gstatic/, r => r.abort());
  // what is on the paper: A4 landscape less the 10mm margins = 1047 px
  const print = async id => { const html = await p.evaluate(id => buildFinanceTablesPrintHtml([id]), id); await paper.setViewportSize({ width: /size:A4 portrait/.test(html) ? 718 : 1047, height: 718 }); await paper.setContent(html); await paper.addStyleTag({ content: 'body{margin:0}' }); await paper.emulateMedia({ media: 'print' });
    if (process.env.PDFDIR) await paper.pdf({ path: process.env.PDFDIR + '/' + id + '.pdf', preferCSSPageSize: true });
    return paper.evaluate(() => ({ w: innerWidth, sw: document.documentElement.scrollWidth, T: [...document.querySelectorAll('table')].map(t => { const r = t.getBoundingClientRect(); return { l: r.left, r: r.right, wrap: [...t.querySelectorAll('td.num')].some(x => x.scrollWidth > x.clientWidth + 1), rows: t.tBodies[0].rows.length, H: [...t.tHead.rows[0].cells].map(x => x.textContent), B: [...t.tBodies[0].rows].map(x => [...x.cells].map(y => y.textContent)), F: t.tFoot ? [...t.tFoot.rows[0].cells].map(x => x.textContent) : [], h2: (t.previousElementSibling || {}).textContent } }) })) };
  for (const [sec, id, n] of [['xs2', 'xs2T', 40], ['xdocs', 'xdT', 40]]) {
    await p.evaluate(async k => { financeState.sec = k; await renderFinancePanel() }, sec); await W(800);
    const S = await p.evaluate(id => { const x = buildFinanceTableExcelSheet(id), d = financeTables[id]; return { head: x.head, cells: d.rows.map(r => d.cols.map(c => String(formatFinanceCellText(c, r)))), foot: x.foot.map((v, i) => i === 0 ? 'جمع' : v === '' ? '' : formatAccountingNumber(v)), key: d.cols.map(c => /^(day|file|name)$/.test(c.k)) } }, id), v = await print(id);
    ok(v.sw <= v.w && v.T.every(t => t.l >= -0.5 && t.r <= v.w + 0.5 && !t.wrap), id + ': no table is wider than the paper', { w: v.w, sw: v.sw, T: v.T.map(t => [t.l, t.r]) });
    const seen = v.T.flatMap(t => t.H); ok(S.head.every(x => seen.includes(x)), id + ': every column is printed', S.head.filter(x => !seen.includes(x)));
    ok(v.T.every(t => t.rows === n), id + ': every row in every part', v.T.map(t => t.rows));
    const wrong = []; v.T.forEach(t => t.H.forEach((l, j) => { const i = S.head.indexOf(l); if (i < 0) return; t.B.forEach((r, k) => { if (r[j] !== S.cells[k][i]) wrong.push([l, k, r[j], S.cells[k][i]]) }); if (t.F.length ? t.F[j] !== S.foot[i] : i && S.foot[i]) wrong.push([l, 'sum', t.F[j], S.foot[i]]) })); ok(wrong.length === 0, id + ': every cell and every sum as in the table (and in the Excel file)', wrong.slice(0, 4));
    ok(v.T.length === 1 || v.T.every(t => t.H[0] === 'ردیف' && S.head.every((l, i) => !S.key[i] || t.H.includes(l)) && /بخش/.test(t.h2)), id + ': each part names its rows (row number, date, file number, name)', v.T.map(t => t.H));
    const once = S.head.filter((l, i) => !S.key[i] && seen.filter(x => x === l).length !== 1); ok(once.length === 0, id + ': the other columns once', once);
  }
  // a narrow table stays one plain table
  await p.evaluate(() => { buildAndStoreFinanceTable('tsmall', 'جدول کوچک', [{ k: 'a', l: 'شرح' }, { k: 'b', l: 'مبلغ', t: 'm' }], [{ a: 'یک', b: 1000 }, { a: 'دو', b: 2000 }], { sum: ['b'] }) }); const s = await print('tsmall');
  ok(s.T.length === 1 && J(s.T[0].H) === J(['شرح', 'مبلغ']) && s.T[0].F[1] === '۳٬۰۰۰' && !/بخش/.test(s.T[0].h2), 'a table that fits is printed as before', s.T);
  ok(PE.length === 0, 'no page error', PE);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
if (br) await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
