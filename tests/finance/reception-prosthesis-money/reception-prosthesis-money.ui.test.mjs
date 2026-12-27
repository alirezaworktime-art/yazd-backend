// reception-prosthesis-money.ui.test.mjs (page + server): after the consultation reception sees the surgery money only; «علی‌الحساب پارت پروتز» shows the prosthesis money, and from the impression on it is
//  always shown, apart (owner, 2026-12-27). Header, payments, receipts, cheques, difference, closing a file, prints; the other roles keep both parts; money that is there already is told in one line.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A; const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [], M = 1e6;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 1800))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ' ' + e.message.slice(0, 200))); p.on('dialog', d => d.dismiss().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => { document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()); window.PRINTED = []; printHTML = x => { PRINTED.push(x) } }); return p };
const p = await login('staff');
/* 275,000,000 surgery and 138,000,000 prosthesis; no amount of the prosthesis money below is like an amount of the surgery money */
const S = 275 * M, P = 138 * M, plan = async (name, parts = 1) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); if (parts) d.parts = { S, P }; else delete d.parts; Object.assign(d.pay, { opt: '1', cs: '50', cp: '50', n1: '3', n3: '2', disc: '', cash: '', exact: 1 }); d.fx6b = 1; h.sql(`update plans set total=${S + P}, data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); return id };
const day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10);
const pay = (id, amount, part = 's', x = {}) => h.must('staff', 'payAdd', { id, pid: uuid(), pay: { kind: 'cash', part, amount, by: 'منشی', note: '', ...x }, sendId: uuid() });
const chq = (id, amount, part, no) => pay(id, amount, part, { kind: 'chq', due: day(40), no, bank: 'ملی', ctype: 'sayad', payee: 'کلینیک' });
const file = async (q, id, tab = 'tl') => { await q.evaluate(([id, tab]) => { document.querySelectorAll('.sheet').forEach(x => { x.hidden = true }); return openFile(id, 'بیمار نمونه', tab) }, [id, tab]); await W(1500) };
const text = (q, s) => q.evaluate(s => { const e = document.querySelector(s); return e && !e.hidden ? e.innerText.replace(/\s+/g, ' ') : '' }, s);
const fa = n => n.toLocaleString('fa-IR'), has = (t, ...n) => n.every(x => t.includes(typeof x === 'number' ? fa(x) : x)), none = (t, ...n) => n.every(x => !t.includes(typeof x === 'number' ? fa(x) : x));
const NAME = 'علی‌الحساب پارت پروتز', press = async (q, s) => { await q.click(s + ' [data-prosmoney]'); await W(400) };
/* no text or number cut and nothing wider than the screen, at both widths; OUT = a folder for pictures */
const fits = async (q, name, s) => { for (const w of [390, 1366]) { await q.setViewportSize({ width: w, height: 900 }); await W(250); const r = await q.evaluate(s => { const R = document.querySelector(s), L = []; R.querySelectorAll('*').forEach(e => { if (!e.offsetWidth || (e.closest('.tblw') && !e.classList.contains('tblw'))) return; const b = e.getBoundingClientRect(), v = getComputedStyle(e); if (b.left < -1 || b.right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 3 && e.clientWidth && v.display !== 'inline' && !/auto|scroll/.test(v.overflowX) && !['SELECT', 'INPUT'].includes(e.tagName))) L.push(e.tagName + '#' + e.id + '.' + e.className + ' ' + e.scrollWidth + '>' + e.clientWidth) }); return L.slice(0, 6) }, s); ok(!r.length, `${name} at ${w}px: nothing cut`, r); if (process.env.OUT) { const el = await q.$(s); if (el) await el.screenshot({ path: `${process.env.OUT}/${name}-${w}.png` }).catch(() => { }) } } };
const step = async (name, f) => { try { await f() } catch (e) { bad++; console.log('ERR ' + name, String(e && e.stack || e).slice(0, 800)) } };
const HEAD = '#pfBody .pf-head', TAB = '#pfTab';
let a;
await step('file', async () => {
  a = await plan('بیمار نمونه الف'); await pay(a, 5 * M); await pay(a, 21 * M, 'p'); await chq(a, 13 * M, 'p', '701'); await chq(a, 31 * M, 's', '702');
  await file(p, a); let t = await text(p, HEAD); ok(has(t, 239 * M, NAME, 'دریافتی برای پروتز ثبت شده') && none(t, P, 21 * M, 104 * M, 34 * M, S + P), 'header: what is left of the surgery part; one line says prosthesis money is there', t); await fits(p, 'header-closed', HEAD);
  t = await text(p, TAB); ok(has(t, S) && none(t, S + P, P), 'the agreed plan in the course: the surgery part', t);
  await press(p, HEAD); t = await text(p, HEAD); ok(has(t, P, 34 * M, 104 * M, 239 * M), 'pressed: the prosthesis price, received and left, apart', t); await fits(p, 'header-open', HEAD); t = await text(p, TAB); ok(has(t, S, P), 'the course names both parts', t);
  await file(p, a); ok(none(await text(p, HEAD), P, 34 * M), 'a file opened again starts closed');
});
await step('payments', async () => {
  await file(p, a, 'pay'); let t = await text(p, TAB); ok(has(t, S, 36 * M, 239 * M, 5 * M, 31 * M, NAME) && none(t, P, 21 * M, 13 * M, 34 * M, S + P), 'payments: cost, received and left of the surgery part, its receipts only', t);
  { const L = await p.evaluate(s => [...document.querySelectorAll(`${s} [data-pyp="p"],${s} [data-icp="p"],#pyProsSum`)].map(e => e.outerHTML.slice(0, 200)), TAB); ok(!L.length, 'no prosthesis choice in the form', L) } t = await text(p, '#pfBody'); ok(t.split('دریافتی برای پروتز ثبت شده').length === 2, 'the line on the prosthesis money stands once on the page', t); await fits(p, 'payments-closed', TAB);
  const amount = async v => { await p.evaluate(v => { const e = $('py_amount'); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) }, String(v)); await W(200); return text(p, TAB) };
  t = await amount(250 * M); ok(has(t, 11 * M, 'به حساب پروتز می‌رود'), 'money above the surgery part is said while typing', t); await amount(7 * M);
  await press(p, TAB); t = await text(p, TAB); const box = await text(p, '#payProsBox'); ok(has(box, P, 34 * M, 104 * M, 21 * M, 13 * M) && none(box, 5 * M, 31 * M) && await p.evaluate(() => parseNumber($('py_amount').value)) === 7 * M, 'pressed: a block of its own, the typed amount stays', box);
  ok(await p.evaluate(() => document.querySelectorAll('#payProsBox [data-pyst="del"]').length === 2 && document.querySelectorAll('#payProsBox [data-pcxed]').length === 2), 'the prosthesis receipts keep «اصلاح» and «باطل»', box); await fits(p, 'payments-open', TAB);
  await p.click(TAB + ' [data-pyp="p"]'); await W(300); await press(p, TAB); ok(await p.evaluate(() => paymentFormState.part) === 's' && !await p.$('#payProsBox'), 'closed again: the form is for the surgery part');
  /* the calculator takes the rest once: cheques in hand are off already */
  await p.evaluate(() => { expandedSectionState.pay[currentPatientFile.id] = { open: true, m: 'multi' }; installmentCalculator = createInstallmentForm('s'); installmentCalculator.open = true; renderFile() }); await W(300); ok(await p.evaluate(() => { const e = $('ic_total'); return parseNumber(e.value) || parseNumber(e.placeholder) }) === 239 * M, 'monthly cheques: 239,000,000 left, the cheque in hand taken off once', await text(p, TAB));
});
await step('receipts', async () => {
  await p.evaluate(id => { document.querySelectorAll('.sheet').forEach(x => { x.hidden = true }); openedProsthesisMoney.delete(id); return openSurgeryReceipts(id, 'بیمار نمونه') }, a); await W(1500); let t = await text(p, '#srcSheet'); ok(has(t, S, 5 * M, 31 * M, 239 * M, NAME) && none(t, P, 21 * M, 13 * M, 34 * M), 'receipts: the surgery part and its sum', t); await fits(p, 'receipts-closed', '#srcSheet > *');
  await press(p, '#srcSheet'); t = await text(p, '#srcPros'); ok(has(t, P, 34 * M, 104 * M, 21 * M, 13 * M) && await p.evaluate(() => document.querySelectorAll('#srcPros [data-pcxed]').length === 2), 'pressed: the prosthesis receipts apart, with their correction', t); await fits(p, 'receipts-open', '#srcSheet > *');
});
await step('cheques', async () => {
  await file(p, a, 'pay'); await p.evaluate(() => openChqPlan()); await W(400); let t = await text(p, '#cqSheet'); ok(has(t, 31 * M) && none(t, 13 * M, 44 * M), 'cheques: those of the surgery part and their sum', t); await fits(p, 'cheques-closed', '#cqSheet > *');
  await press(p, '#cqSheet'); t = await text(p, '#cqPros'); ok(has(t, 13 * M) && none(await text(p, '#cqSheet'), 44 * M), 'pressed: the prosthesis cheques with a sum of their own', t); await fits(p, 'cheques-open', '#cqSheet > *');
  const print = () => p.evaluate(() => { printChqReceipt(); return PRINTED.pop() }); t = await print(); ok(has(t, 31 * M, 13 * M, 'پارت پروتز') && none(t, 44 * M), 'the printed receipt: two tables, no common sum', t); await press(p, '#cqSheet'); t = await print(); ok(has(t, 31 * M) && none(t, 13 * M, 44 * M), 'closed: the surgery cheques only', t); await p.evaluate(() => { $('cqSheet').hidden = true });
});
await step('full PDF', async () => {
  const pdf = open => p.evaluate(([id, open]) => (open ? openedProsthesisMoney.add(id) : openedProsthesisMoney.delete(id), api('pdfFull', { id })).then(j => JSON.stringify(buildFinancePdfBlocks(j, fromDoc(j.id, j.data || {}), j.surg || {}).map(b => b.rows || (b.parts || []).length)) + ' ' + (window.PDFT = '')), [a, open]);
  let t = await pdf(0); ok(has(t, 5 * M, 31 * M) && none(t, 21 * M, 13 * M), 'the money of the full PDF, closed: the surgery receipts', t); t = await pdf(1); ok(has(t, 5 * M, 31 * M, 21 * M, 13 * M), 'open: both, in two tables', t);
});
await step('money above the surgery part, a bounced prosthesis cheque', async () => {
  const b = await plan('بیمار نمونه ب'); await pay(b, 290 * M); const c = await chq(b, 17 * M, 'p', '703'); await h.must('staff', 'paySet', { pid: c.id, st: 'bounce' });
  await file(p, b, 'pay'); let t = await text(p, TAB); ok(has(t, 15 * M, 'بیشتر از پارت جراحی', 'چک برگشتی پارت پروتز', 17 * M), 'the money above it and the bounced cheque are told while closed', t); { const x = await text(p, '#cl15CqB'); ok(has(x, 'چک برگشتی', 17 * M, 'بابت پروتز'), 'the alarm stays and names the prosthesis part', x) } ok(none(await text(p, HEAD), P), 'the header stays calm', await text(p, HEAD)); await fits(p, 'over-closed', TAB);
  await p.evaluate(() => document.querySelector('#m54CloseB').click()); await W(1500); t = await text(p, '#m54ClW'); ok(has(t, 'پارت پروتز هم مانده دارد', NAME, 15 * M) && none(t, 123 * M), 'closing the file: the prosthesis part without its amount', t); await fits(p, 'close-closed', '#m54ClSh > *'); await press(p, '#m54ClSh'); t = await text(p, '#m54ClW'); ok(has(t, 123 * M), 'pressed: its amount', t); await p.evaluate(() => { $('m54ClSh').hidden = true });
});
await step('brand asked at reception', async () => {
  const r = await p.evaluate(async id => { const j = await api('get', { id }), d = Object.assign({}, j.data, { brand: 'ref', pay: Object.assign({}, j.data.pay, { blater: 1 }) }), snap = fromDoc(id, d); openPatientBrandSheet(snap); const b = document.querySelector('#pl10BrSh [data-pl10br]'), x = calcPlanTotals(getPlanView(Object.assign({}, snap, { brand: b.dataset.pl10br }), 1)); return { S: x.surg[b.dataset.pl10br], P: x.pros } }, a); let t = await text(p, '#pl10BrSh [data-pl10br]');
  ok(r.P > 0 && has(t, r.S, 'پروتز جدا') && none(t, r.P, r.S + r.P), 'the brands: the surgery amount', { r, t }); await fits(p, 'brand-closed', '#pl10BrSh > *'); await p.click('#pl10Pros'); t = await text(p, '#pl10BrSh [data-pl10br]'); ok(has(t, r.S, r.P) && none(t, r.S + r.P), 'pressed: the prosthesis amount too, apart', { r, t }); await fits(p, 'brand-open', '#pl10BrSh > *'); await p.evaluate(() => { $('pl10BrSh').hidden = true });
});
await step('settlement and joint sheets', async () => {
  const b = await plan('بیمار نمونه و'); await p.evaluate(() => document.querySelectorAll('.sheet').forEach(x => { x.hidden = true })); await p.evaluate(id => reopenPaymentSheet(id), a); await W(2000); await p.evaluate(() => { document.querySelector('#pcSheet details.rcmh').open = true }); let t = await text(p, '#pcSheet'); ok(has(t, S, NAME, 'دریافتی برای پروتز ثبت شده') && none(t, P, 21 * M, 34 * M, 104 * M, S + P), 'the settlement sheet closed: nothing of the prosthesis part but its line', t); await fits(p, 'settlement-closed', '#pcSheet > *');
  ok(await p.evaluate(() => { const c = $('pc_cash'); return parseNumber(c.value) > 0 && c.nextElementSibling.textContent === tomanAmountInWords(parseNumber(c.value)) }), 'the amount in words is the amount in the box', t);
  await p.click('#pcProsOn'); await W(400); t = await text(p, '#pcSheet'); ok(has(t, P, 34 * M, 104 * M, 21 * M), 'pressed: its price, received and left, and its receipts', t); await fits(p, 'settlement-open', '#pcSheet > *');
  await p.evaluate(() => { $('pcSheet').hidden = true }); t = await p.evaluate(async ids => { jointPayment = { prosOpen: false, pros: [0, 0], a: { id: ids[0], name: 'الف' }, b: { id: ids[1], name: 'ب' }, files: await Promise.all(ids.map(async (id, i) => { const j = await api('get', { id }); return { name: ['الف', 'ب'][i], split: j.bal.split } })) }; const h = buildJointProsthesisHtml(); jointPayment.prosOpen = true; return { h, open: buildJointProsthesisHtml() } }, [a, b]);
  ok(has(t.h, 'الف: برای پروتز پول دریافت شده است') && none(t.h, 34 * M, 'ب:') && has(t.open, 34 * M, P), 'joint payment, closed: one line for the file whose prosthesis money is there', t); await p.evaluate(() => { jointPayment = null });
});
await step('no parts', async () => { const c = await plan('بیمار نمونه ج', 0); await pay(c, 5 * M); await file(p, c, 'pay'); ok(!await p.$('#pfBody [data-prosmoney]') && has(await text(p, TAB), S + P), 'a plan without a prosthesis part: no button, the whole cost', await text(p, TAB)) });
await step('due', async () => {
  const d = await plan('بیمار نمونه د'); await pay(d, S); await pay(d, 8 * M, 'p'); await h.appt(d, 'بیمار نمونه د', 'impr', h.today()); await file(p, d); let t = await text(p, HEAD); ok(has(t, P, 8 * M, 130 * M) && !await p.$('#pfBody [data-prosmoney]'), 'the impression day: the prosthesis part is shown without pressing', t);
  await file(p, d, 'pay'); t = await text(p, '#payProsBox'); ok(has(t, P, 8 * M, 130 * M) && await p.$(TAB + ' [data-pyp="p"]'), 'payments: its block and its choice are there', t); await fits(p, 'payments-due', TAB);
});
await step('difference', async () => {
  const REC = A.REC, OLD = REC.surgSave[0].req.id, name = 'بیمار نمونه ه', e = await plan(name); h.sql(`update plans set data=json_remove(data,'$.pay.exact') where id='${e}'`); await pay(e, S); await h.must('manager', 'fx4Allow', { id: e, step: 'surg', reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id: e });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(e)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); Object.assign(q, { pm: 1, dupOk: 1, finish: true, planned: S + P, actual: S + P + 39 * M, prs: P + 10 * M }); await h.must('surgery', 'surgSave', q);
  await p.evaluate(async id => { document.querySelectorAll('.sheet').forEach(x => { x.hidden = true }); openedProsthesisMoney.delete(id); const o = await surgRecord(id); openDone(o.r, o.sg, true) }, e); await W(600); let t = await text(p, '#sdDiff');
  ok(has(t, S, S + 29 * M, 29 * M, 'کار پروتز هم بیشتر شده', NAME) && none(t, 10 * M, 39 * M, S + P), 'the difference: the surgery work alone', t); await fits(p, 'difference-closed', '#sgDone > *'); await press(p, '#sgDone'); t = await text(p, '#sdDiff'); ok(has(t, 29 * M, 10 * M), 'pressed: the prosthesis work too', t); await fits(p, 'difference-open', '#sgDone > *');
  const s = h.sql(`select settle from plans where id='${e}'`)[0].settle; ok(s === 'pending', 'showing and hiding changes nothing on the server', s);
});
await step('other roles', async () => { for (const r of ['consultant', 'accountant']) { const q = await login(r); await file(q, a, 'pay'); const t = await text(q, TAB); ok(has(t, S, P, 21 * M, 13 * M, 5 * M) && !await q.$('#pfBody [data-prosmoney]'), r + ': both parts, no button', t); await q.context().close() } });
ok(!PE.length, 'no page errors', PE);
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
