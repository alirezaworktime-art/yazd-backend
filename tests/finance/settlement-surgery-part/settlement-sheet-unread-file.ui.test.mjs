// settlement-sheet-unread-file.ui.test.mjs (page + server): «تعیین تکلیف مالی» shows exactly what it records while the file is still being read (slow or failed request): nothing is recorded before that, a failed read can be tried again;
//  also the instalment calculator with a cheque in hand, the closing line and the button of the joint payment, and the cost column of the debt list.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/settlement-surgery-part/settlement-sheet-unread-file.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A; const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [], M = 1e6, S = 275 * M, P = 138 * M;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 1500))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const p = await login('staff');
const plan = async (name, pay = {}) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.parts = { S, P }; Object.assign(d.pay, { opt: '1', cs: '50', cp: '50', n1: '3', n3: '2', disc: '0', cash: '', exact: 1 }, pay); if (d.s.ext) d.s.ext.sel = []; d.s.imp.bp[d.brand] = '137,000,000'; d.s.crw.price = '69,000,000'; d.fx6b = 1; h.sql(`update plans set total=${S + P}, data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); return id };
const day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10);
const pay = (id, amount, part = 's', x = {}) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', part, amount, by: 'منشی', note: '', ...x }, sendId: uuid() });
const pays = id => h.sql(`select part, kind, amount from pays where plan='${id}' and st<>'del' order by amount`);
const fa = n => n.toLocaleString('fa-IR');
let mode = 'ok'; await p.route('**/*', async r => { const q = r.request(); let a = ''; if (q.method() === 'POST') try { a = JSON.parse(q.postData()).action } catch (e) { } if (a === 'get' && mode === 'fail') return r.abort(); if (a === 'get' && mode === 'slow') await W(3000); return r.continue().catch(() => { }) });
/* the sheet of a file that is not in the page cache */
const open = async (id, m) => { mode = 'ok'; await p.evaluate(async id => { window.__j = await api('get', { id }); delete fetchedPlansById[id] }, id); mode = m; await p.evaluate(id => openPostConfirm(fromDoc(id, __j.data || {})), id); await W(900) };
const look = () => p.evaluate(() => paymentSheet && ({ box: parseNumber($('pc_cash').value), rcash: paymentSheet.rcash, chq: listSheetCheques().map(x => [x.part, x.amount]), rows: document.querySelectorAll('#pcList tbody tr').length, save: $('pcSave').disabled, cash: $('pc_cash').disabled, note: $('pcRead').hidden ? '' : $('pcRead').innerText }));
const cashAndSave = async () => { await p.evaluate(() => { document.querySelector('#pcPos [data-pcpos="cash"]').click(); $('pcSave').click() }); await W(300) };
const step = async (name, f) => { try { await f() } catch (e) { bad++; console.log('ERR ' + name, String(e && e.stack || e).slice(0, 800)) } mode = 'ok' };
const shows = v => v.box === v.rcash && v.chq.every(x => x[0] === 's') && v.rows === v.chq.length;
await step('slow', async () => {
  const a = await plan('بیمار نمونه الف', { cs: '100', cp: '100', n1: '', n3: '' }); await open(a, 'slow'); let v = await look();
  ok(shows(v) && v.box === S && v.save && v.cash && /در حال خواندن/.test(v.note), 'slow: the sheet holds what it shows, the surgery part, and waits', v);
  await cashAndSave(); ok(!pays(a).length, 'slow: nothing is recorded before the file is read', pays(a));
  await W(4500); v = await look(); ok(shows(v) && v.box === S && !v.save && !v.cash && !v.note, 'slow: then the sheet is ready', v);
  mode = 'ok'; await cashAndSave(); await W(2500); const L = pays(a); ok(L.length === 1 && L[0].part === 's' && L[0].amount === S, 'one payment of the surgery part, the amount shown', L);
});
await step('failed', async () => {
  const b = await plan('بیمار نمونه ب'); await pay(b, 5 * M); await open(b, 'fail'); let v = await look(); ok(shows(v) && v.box === 137.5 * M && v.chq.length === 3 && v.save && /خوانده نشد/.test(v.note), 'failed read: surgery cash and cheques only, closed, said in words', v);
  await cashAndSave(); ok(pays(b).length === 1, 'failed read: nothing is recorded', pays(b));
  if (process.env.OUT) for (const w of [390, 1366]) { await p.setViewportSize({ width: w, height: 900 }); await W(300); await p.evaluate(() => $('pcRead').scrollIntoView({ block: 'center' })); await p.screenshot({ path: `${process.env.OUT}/unread-${w}.png` }) }
  mode = 'ok'; await p.click('#pcReadAgain'); await W(2500); v = await look(); ok(shows(v) && v.box === 132.5 * M && !v.save && !v.note && await p.evaluate(() => !!$('rcmTop')), 'tried again: ready, less the deposit', v);
});
await step('more cash than agreed', async () => {
  const c = await plan('بیمار نمونه ج'); await pay(c, 200 * M); await open(c, 'ok'); await W(1500); const v = await look(); ok(shows(v) && v.box === 0 && v.chq.reduce((t, x) => t + x[1], 0) === 75 * M, 'cash above the agreed cash comes off the surgery cheques: 75,000,000 left', v);
});
await step('impression day', async () => {
  const d = await plan('بیمار نمونه د'); await h.appt(d, 'بیمار نمونه د', 'impr', h.today()); await open(d, 'ok'); await W(1500); await p.evaluate(() => document.querySelector('#pl11Pt [data-pl11pt="b"]').click()); await W(300); const v = await p.evaluate(() => ({ box: parseNumber($('pc_cash').value), rcash: paymentSheet.rcash, chq: listSheetCheques().reduce((t, x) => t + x.amount, 0) }));
  ok(v.box === v.rcash && v.box + v.chq === S + P && v.box === 206.5 * M, 'the impression day: both parts are there as before', v); await p.evaluate(() => $('pcClose').click());
});
await step('instalments', async () => {
  const e = await plan('بیمار نمونه ه'); await pay(e, 83 * M); await pay(e, 56400000, 's', { kind: 'chq', due: day(30), no: '4411', bank: 'ملت', ctype: 'sayad', payee: 'گیرنده نمونه' });
  const v = await p.evaluate(async id => { const j = await api('get', { id }); installmentCalculator = createInstallmentForm('s'); expandedSectionState.pay[id] = { open: true, m: 'multi' }; const x = document.createElement('div'); x.innerHTML = buildPaymentsTabHtml(j, fromDoc(id, j.data)); return { rest: j.bal.split.sRest, total: parseNumber((x.querySelector('#ic_total') || {}).value), rows: calcInstallments().rows.reduce((t, r) => t + r.amount, 0) } }, e);
  ok(v.rest === 135600000 && v.total === v.rest && v.rows === v.rest, 'the instalments cover the whole rest: the cheque in hand comes off once', v);
});
await step('joint', async () => {
  const f = await plan('بیمار نمونه و'), g = await plan('بیمار نمونه ز'); await open(f, 'ok'); await W(1500); await p.click('#rcmJoin'); await W(600); await p.evaluate(async id => { jointPayment.b = { id, name: 'بیمار نمونه ز' }; await loadJointPaymentBalances(); document.querySelector('[data-rjadd]').click() }, g); await W(500);
  for (const w of [390, 1366]) { await p.setViewportSize({ width: w, height: 900 }); await W(250); const gap = await p.evaluate(() => $('rjProsOn').getBoundingClientRect().top - Math.max(...[...document.querySelectorAll('[data-rjpe]')].map(e => e.getBoundingClientRect().bottom))); ok(gap >= 8, `joint at ${w}px: space above «علی‌الحساب پارت پروتز»`, gap) }
  const type = (q, v) => p.evaluate(([q, v]) => { const e = document.querySelector(q); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) }, [q, String(v)]), line = () => p.evaluate(() => $('rjTot').textContent);
  await type('[data-rjam="0"]', 100 * M); let t = await line(); ok(t.startsWith(`جمع امروز ${fa(100 * M)}`) && !/جمع کل/.test(t), 'joint: only surgery money, one total', t);
  await p.click('#rjProsOn'); await W(300); await type('[data-rjpros="0"]', 20 * M); t = await line(); ok(t.includes(`جمع پارت جراحی امروز ${fa(100 * M)}`) && t.includes(`جمع کل دریافتی امروز ${fa(120 * M)}`), 'joint: with prosthesis money the last total is all that is received', t); await p.evaluate(() => $('rjClose').click());
});
await step('debt list', async () => {
  for (const role of ['manager', 'accountant']) { const q = await login(role); await q.evaluate(() => { financeOverview.sec = 'debt'; openFinanceOverviewTile({ keep: 1 }) }); await W(2500); const t = await q.evaluate(() => $('m1Root').innerText); ok(/هزینه \(تا امروز\)/.test(t) && !/کل درمان/.test(t), role + ': «بدهی بیماران» names the cost of what is due', t.slice(0, 600)); await q.close() }
});
ok(!PE.length, 'no page errors', PE);
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
