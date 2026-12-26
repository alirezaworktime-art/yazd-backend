// receipts-detail-total.ui.test.mjs (page): «مالی ← دریافتی‌ها». The «جمع» row of «ریز دریافتی‌ها» is the money received, the same figure as «جمع دریافتی» of
// the card above it; a cheque that is waiting or bounced is listed in a column of its own and is not added to the received money.
// One day: cash 10,000,000; cheques due that day: 5,000,000 received, 6,000,000 bounced, 7,000,000 waiting
//   → «دریافت‌شده» 15,000,000, «چک در انتظار / برگشتی» 13,000,000 on the screen, in Excel and on paper
// Run: node scripts/run-test.mjs tests/reports/receipts-detail-total/receipts-detail-total.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms)), M = 1e6;
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(), td = h.today(); let br = null;
try {
  const name = 'بیمار چهار دریافت', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  const pay = async p => { const pid = 'p-' + uuid(); await h.must('staff', 'payAdd', { id, pid, pay: { kind: 'cash', pos: '', acct: '', part: 's', by: 'م', note: '', ...p }, sendId: uuid() }); return pid };
  const chq = async (amount, no, st) => { await pay({ kind: 'chq', amount, due: td, no, bank: 'ملی', ctype: 'sayad', payee: 'نگارین' }); const pid = h.sql(`select id from pays where plan='${id}' and kind='chq' and amount=${amount}`)[0].id; if (st) await h.must('accountant', 'paySet', { pid, st, by: 'ح' }); return pid };
  await pay({ amount: 10 * M }); await chq(5 * M, '1000000000004321', 'ok'); await chq(6 * M, '1000000000004322', 'bounce'); await chq(7 * M, '1000000000004323', '');
  ok(J(h.sql(`select st, amount from pays where plan='${id}' and kind='chq' order by amount`).map(x => x.st)) === J(['ok', 'bounce', 'wait']), 'three cheques: received, bounced, waiting', h.sql(`select st, amount from pays where plan='${id}' and kind='chq' order by amount`));
  const rep = await h.must('manager', 'm1Rep', { from: td, to: td });
  ok(rep.rcv.total === 15 * M && rep.rcv.wait === 7 * M && rep.rcv.bounce === 6 * M && rep.rcv.rows.length === 4, 'the server: received 15,000,000, waiting 7,000,000, bounced 6,000,000, four rows', [rep.rcv.total, rep.rcv.wait, rep.rcv.bounce, rep.rcv.rows.length]);
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const c = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="manager"]'); await p.fill('#lg_pw', A.PW.manager); await p.click('#lgGo'); await W(3000);
  await p.evaluate(() => openRoleTile('m1')); await W(2000);
  await p.evaluate(td => { financeOverview.pk = 'c'; financeOverview.per = { from: td, to: td }; financeOverview.sec = 'rcv'; return loadFinanceOverview() }, td); await p.waitForSelector('[data-ft="m1rcv"] tfoot', { timeout: 20000 }); await W(500);
  const num = t => { const s = String(t || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[^\d]/g, ''); return s ? Number(s) : null };
  const scr = await p.evaluate(() => { const T = document.querySelector('[data-ft="m1rcv"]'), H = [...T.querySelectorAll('thead th')].map(x => x.innerText.trim()), F = [...T.querySelectorAll('tfoot td')].map(x => x.innerText.trim()), o = {}; H.forEach((k, i) => { o[k] = F[i] });
    const kv = [...document.querySelectorAll('#m1Root .card .kv span')].map(x => x.innerText.trim()), i = kv.indexOf('جمع دریافتی'); return { o, F, rows: T.querySelectorAll('tbody tr').length, card: i >= 0 ? kv[i + 1] : '' } });
  ok(scr.rows === 4 && num(scr.card) === 15 * M, 'the card «جمع دریافتی» 15,000,000 above four rows', [scr.rows, scr.card]);
  ok(num(scr.o['دریافت‌شده']) === 15 * M, 'screen: «جمع» of «دریافت‌شده» = «جمع دریافتی» of the card', scr.o);
  ok(num(scr.o['چک در انتظار / برگشتی']) === 13 * M, 'screen: the waiting and the bounced cheque are totalled apart, 13,000,000', scr.o);
  ok(!scr.F.some(x => num(x) === 28 * M), 'screen: no total adds the cheques that were not received to the money received', scr.F);
  const xl = await p.evaluate(() => { const s = buildFinanceTableExcelSheet('m1rcv'); return { head: s.head, foot: s.foot, rows: s.rows } }), xi = k => xl.head.indexOf(k);
  ok(xl.foot[xi('دریافت‌شده')] === 15 * M && xl.foot[xi('چک در انتظار / برگشتی')] === 13 * M && !xl.foot.includes(28 * M), 'Excel: the same «جمع» row', xl.foot);
  ok(xl.rows.length === 4 && xl.rows.reduce((a, r) => a + (Number(r[xi('دریافت‌شده')]) || 0), 0) === 15 * M && xl.rows.filter(r => r[xi('دریافت‌شده')] !== '' && r[xi('چک در انتظار / برگشتی')] !== '').length === 0, 'Excel: each row has its amount in one of the two columns', xl.rows);
  const pr = await p.evaluate(() => { const d = new DOMParser().parseFromString(buildFinanceTablesPrintHtml(['m1rcv']), 'text/html'); return [...d.querySelectorAll('tfoot td')].map(x => x.textContent.trim()) });
  ok(pr.some(x => num(x) === 15 * M) && pr.some(x => num(x) === 13 * M) && !pr.some(x => num(x) === 28 * M), 'print: the same «جمع» row', pr);
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR ' + (e && e.stack || e)); bad++ }
if (br) await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
