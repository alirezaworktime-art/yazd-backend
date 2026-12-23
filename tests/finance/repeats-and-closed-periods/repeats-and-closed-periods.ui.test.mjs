// repeats-and-closed-periods.ui.test.mjs (page): a double click, or pressing again after a lost answer, sends the same form once — «کار امروز», an issued
// cheque, a refund; a payment whose amount was changed after a lost answer is not announced as recorded. Run: WORKER=<bundle> node repeats-and-closed-periods.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
/* LOSE = an action whose answers are lost: the server does the work, the page gets an error */
let LOSE = ''; const lost = [];
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.route(u => u.href.startsWith(h.url), async r => { const b = r.request().postData() || ''; if (LOSE && b.includes('"action":"' + LOSE + '"')) { lost.push(LOSE); await r.fetch(); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'پاسخ نرسید' }) }) } return r.continue() });
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); return p };
const until = async f => { for (let i = 0; i < 40; i++) { if (await f()) return true; await W(250) } return false };
try {
  const id = await h.add('نمونه صفحه تکرار'); await h.plan(id, 'نمونه صفحه تکرار'); await h.confirm(id, 'نمونه صفحه تکرار', 'book');
  const p = await login('accountant');
  // ---- «کار امروز»
  const works = () => h.sql(`select count(*) n from xl_work where plan='${id}' and del=0`)[0].n;
  await p.evaluate(id => openTodayWorkSheet(id, 'نمونه'), id); await p.selectOption('#xw_svc', { label: 'معاینه' });
  await p.evaluate(() => { $('xwAdd').click(); $('xwAdd').click() }); await until(() => p.evaluate(() => !$('xwAdd').disabled && !!document.querySelector('#xwList table'))); await W(500);
  ok(works() === 1, 'a double click on «افزودن» adds one work', works());
  LOSE = 'finXlWork'; await p.fill('#xw_qty', '2'); await p.click('#xwAdd'); await until(() => p.evaluate(() => $('xwMsg').textContent.includes('نرسید'))); LOSE = '';
  await p.click('#xwAdd'); await until(() => p.evaluate(() => $('xwMsg').textContent === '' && !$('xwAdd').disabled)); await W(300);
  ok(lost.length === 1 && works() === 2, 'pressed again after a lost answer: still one more work', { lost, n: works() });
  await p.fill('#xw_qty', '2'); await p.click('#xwAdd'); await until(() => works() === 3); ok(works() === 3, 'the same work typed again on purpose is added', works());
  LOSE = 'finXlWork'; await p.fill('#xw_qty', '4'); await p.click('#xwAdd'); await until(() => p.evaluate(() => $('xwMsg').textContent.includes('نرسید'))); LOSE = ''; const w4 = h.sql(`select id from xl_work where plan='${id}' and del=0 and qty=4`)[0].id;
  await p.evaluate(id => openTodayWorkSheet(id, 'نمونه'), id); await p.waitForSelector(`[data-xwdel="${w4}"]`); await p.click(`[data-xwdel="${w4}"]`); await until(() => works() === 3); await W(500);
  await p.selectOption('#xw_svc', { label: 'معاینه' }); await p.fill('#xw_qty', '4'); await p.click('#xwAdd'); await until(() => works() === 4); ok(works() === 4, 'a work deleted after the lost answer and typed again is recorded', works());
  await p.click('#xwClose');
  // ---- an issued cheque
  const chq = () => h.sql(`select count(*) n from fin_chqo`)[0].n;
  await p.evaluate(async () => { showView('fin'); financeState.sec = 'pay'; financeState.pay.t = 'expense'; await renderFinancePanel() }); await p.waitForSelector('#pyGo');
  await p.selectOption('#py_how', 'chq'); await p.fill('#py_amt', '1000000'); await p.fill('#py_due', await p.evaluate(() => formatJalaliDay(getTehranDayIso()))); await p.selectOption('#py_from', { index: 1 }).catch(() => { });
  LOSE = 'finChqo'; await p.click('#pyGo'); await until(() => lost.includes('finChqo')); await until(() => p.evaluate(() => !$('pyGo').disabled)); LOSE = ''; const n1 = chq();
  await p.click('#pyGo'); await W(2500); ok(n1 === 1 && chq() === 1, 'the cheque form pressed again after a lost answer issues one cheque', { n1, n: chq() });
  const cid = h.sql('select id from fin_chqo')[0].id, D = h.today(); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: D } }); await h.travel(1); await h.must('accountant', 'finChqo', { op: 'void', id: cid });
  const LR = await p.evaluate(async a => { financeState.per.pay = { from: a[0], to: a[1] }; await renderFinancePanel(); return [...document.querySelectorAll('#viewFin tr')].map(r => r.textContent).filter(x => x.includes('چک')) }, [D, h.today()]);
  ok(LR.some(x => x.includes('برگشت چک صادره') && x.includes('(۱٬۰۰۰٬۰۰۰)')), 'a cheque reversed after closing is taken out of the list of payments', LR); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } });
  // ---- a payment changed after a lost answer
  const pays = () => h.sql(`select amount from pays where plan='${id}' and st<>'del'`).map(x => x.amount);
  await p.evaluate(id => openFile(id, 'x', 'pay'), id); await W(2500); await p.evaluate(() => { const b = document.querySelector('#pfSheet [data-pft="pay"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click() }); await W(800);
  await p.evaluate(() => { paymentFormState.kind = 'cash' }); await p.waitForSelector('#py_amount'); const btn = await p.evaluate(() => { const b = [...document.querySelectorAll('#pfSheet button')].find(x => x.id === 'pyAdd' || x.dataset.pyadd !== undefined); return b ? '#' + b.id : '' });
  await p.fill('#py_amount', '1000000'); LOSE = 'payAdd'; await p.click(btn); await until(() => lost.includes('payAdd')); await until(() => p.evaluate(() => $('pyMsg').textContent.includes('نرسید'))); LOSE = '';
  await p.fill('#py_amount', '5000000'); await p.click(btn); await W(2500);
  const m = await p.evaluate(() => $('pyMsg').textContent); ok(J(pays()) === '[1000000]' && /۱٬۰۰۰٬۰۰۰/.test(m) && /ثبت نشد/.test(m), 'the changed amount is not recorded and the page says which one is', { m, P: pays() });
  // ---- a refund
  await h.must('accountant', 'payAdd', { id, pay: { kind: 'cash', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total) + 9000000, by: 'م', note: '' }, sendId: uuid() });
  const rf = () => h.sql(`select count(*) n from refunds where plan='${id}'`)[0].n;
  await p.evaluate(id => { const b = document.createElement('button'); b.dataset.fx4rf = id; b.dataset.fx4max = '9000000'; openRefundSheet(b) }, id); await p.fill('#fx4_rfa', '2000000'); await p.fill('#fx4_rfn', 'اضافه پرداخت');
  LOSE = 'fx4Refund'; await p.click('#fx4RfGo'); await until(() => p.evaluate(() => $('fx4RfM').textContent.includes('نرسید'))); LOSE = ''; await p.click('#fx4RfGo'); await W(1500);
  ok(lost.includes('fx4Refund') && rf() === 1, 'a refund pressed again after a lost answer is one refund', rf());
  ok(PE.length === 0, 'no page error', PE);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
await br.close(); h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
