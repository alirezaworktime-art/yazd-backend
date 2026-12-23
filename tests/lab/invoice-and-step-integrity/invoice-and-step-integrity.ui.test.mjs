// the page: the lab invoice form keeps a typed discount and note when a line is added or removed; a lab payment sent again after a lost answer is recorded
// once, a payment with a wrong date is not recorded; the manual row button records once; the ledger by month shows Jalali months; «ادامه درمان» with a wrong
// date of the next step records nothing. Fake patients only.
import { h, A, W, chromium, mk } from '../../harness/browser/page-probe.mjs';
let bad = 0; const PE = [], ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
const M5 = (op, b = {}) => h.must('lab', 'lab5', Object.assign({ op }, b));
const lid = await mk('آزمایشی الف', true), pid = h.sql(`select plan from labs where id='${lid}'`)[0].plan;
const acct = (await M5('acctSave', { x: { name: 'مرکز آزمون', kind: 'clinic' } })).id;
await M5('edit', { lid, x: { acct } }); const inv = (await M5('inv', { lid })).id; await M5('invSet', { id: inv, lines: [{ t: 'رزین', q: 2, p: 1000000 }], disc: 0, note: '' });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await b.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const pays = () => h.sql('select day, amount from lab_pay where del=0'), closeAll = p => p.evaluate(() => document.querySelectorAll('.sheet').forEach(s => { s.hidden = true }));
try {
  const p = await login('lab');
  await p.evaluate(id => openLabInvoice(id), inv); await W(1000);
  await p.fill('#l5disc', '۲۰۰۰۰۰'); await p.fill('#l5inote', 'توافق آزمون'); await p.click('#l5lAdd'); await W(200);
  let v = await p.evaluate(() => [toEnglishDigits($('l5disc').value).replace(/\D/g, ''), $('l5inote').value]); ok(v[0] === '200000' && v[1] === 'توافق آزمون', 'a new line keeps the typed discount and note', v);
  await p.fill('[data-l5li="1"][data-f="t"]', 'اضافه'); await p.fill('[data-l5li="1"][data-f="p"]', '۵۰۰۰۰۰'); await p.click('#l5lAdd'); await W(150); await p.click('[data-l5lx="2"]'); await W(150); await p.click('#l5iSave'); await W(1200);
  const i = h.sql(`select sum, disc, total, note from lab_inv where id='${inv}'`)[0]; ok(i.disc === 200000 && i.note === 'توافق آزمون' && i.total === i.sum - 200000, 'saved with the discount and the note', i); await closeAll(p);

  const pay = async f => { await p.evaluate(a => { recordLabAccountPayment(a, '', () => {}) }, acct); await W(500); const L = await p.evaluate(() => [...document.querySelectorAll('#uxAskSh [data-ak]')].map(e => e.closest('label').childNodes[0].textContent));
    for (const [l, t] of Object.entries(f)) { const k = L.findIndex(x => x.startsWith(l)); await p.locator('#uxAskSh [data-ak]').nth(k).fill(t) } await p.click('#uxAskOk'); await W(1300); await closeAll(p) };
  await pay({ 'مبلغ': '۷۰۰۰۰۰', 'تاریخ پرداخت': '۱۴۰۵/۱۳/۴۰' }); ok(pays().length === 0, 'a payment with a wrong date is not recorded on another day', pays());
  let lost = 0; const eat = async r => { if (/"pay6"/.test(r.request().postData() || '')) { lost++; await r.fetch(); await r.abort(); return } await r.continue() };
  await p.route(h.url, eat); await pay({ 'مبلغ': '۷۰۰۰۰۰' }); for (let k = -1; k !== lost;) { k = lost; await W(4000) } await p.unroute(h.url, eat); await closeAll(p); await pay({ 'مبلغ': '۷۰۰۰۰۰' }); ok(lost && pays().length === 1, 'the answer was lost and the same payment entered again: one payment', pays());
  await pay({ 'مبلغ': '۷۰۰۰۰۰' }); ok(pays().length === 2, 'after a success the same amount is a new payment', pays());
  lost = 0; await p.route(h.url, eat); await pay({ 'مبلغ': '۹۰۰۰۰۰' }); for (let k = -1; k !== lost;) { k = lost; await W(4000) } await p.unroute(h.url, eat); await closeAll(p); const p9 = () => h.sql('select id, del from lab_pay where amount=900000 order by created');
  await p.evaluate(id => { const x = document.createElement('button'); x.dataset.l5pd = id; x.id = 'delT'; document.body.append(x); x.click(); x.click(); x.remove() }, p9()[0].id); await W(1500); await pay({ 'مبلغ': '۹۰۰۰۰۰' }); ok(p9().map(x => x.del).join() === '1,0', 'the answer was lost, the payment was deleted, then entered again: it is recorded', p9());

  await p.evaluate(a => { goToLabSection('a/ledger'); labTablesState.mo.acct = a; goToLabLedgerView('moein') }, acct); await W(1800); await p.fill('#l6ap', '۳۰۰۰۰'); await p.evaluate(() => { const x = $('l6aok'); x.click(); x.click() }); await W(1500);
  const man = h.sql(`select count(*) n from lab_inv where kind='manual' and st<>'void'`)[0].n; ok(man === 1, 'two quick clicks on the manual row button: one row', man);
  h.sql(`update lab_inv set day='2026-11-25' where kind='manual'`); h.sql(`update lab_inv set day='2026-11-10' where id='${inv}'`); await p.evaluate(a => showLabAccountBreakdown(a, 'month'), acct); await W(900);
  const ms = await p.evaluate(() => [...document.querySelectorAll('#l6AggSh tbody tr')].map(r => r.cells[0].textContent)); ok(ms.join() === '۱۴۰۵/۰۹,۱۴۰۵/۰۸', 'the ledger by month shows Jalali months', ms);

  const q = await login('surgery'), pros = () => h.sql(`select pros from plans where id='${pid}'`)[0].pros, p0 = pros();
  await q.evaluate(id => openProsthesisActionSheet(id, 'آزمایشی الف'), pid); await W(1500); await q.click('#m61Sheet [data-m61g="nx"][data-v="tryin"]'); await W(200);
  await q.fill('#m61day', '۱۴۰۵/۱۳/۴۰'); await q.click('#m61Sheet [data-m61g="asst"]'); await W(200); ok(await q.inputValue('#m61day') === '۱۴۰۵/۱۳/۴۰', 'the wrong date stays in the box', await q.inputValue('#m61day'));
  await q.click('#m61Save'); await W(1500); let s = await q.evaluate(() => ({ open: !$('m61Sheet').hidden, msg: $('m61Msg').textContent })); ok(s.open && /تاریخ/.test(s.msg) && pros() === p0, 'a wrong date stops the save, nothing recorded', s);
  await q.click('#m61Sheet [data-m61g="days"][data-v="21"]'); await W(200); await q.click('#m61Save'); await W(2500); s = JSON.parse(pros()).nxt; ok(s && s.day === new Date(Date.parse(h.today() + 'T12:00:00Z') + 21 * 864e5).toISOString().slice(0, 10), 'a chosen period then works', s);
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e.stack).slice(0, 700)) }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
