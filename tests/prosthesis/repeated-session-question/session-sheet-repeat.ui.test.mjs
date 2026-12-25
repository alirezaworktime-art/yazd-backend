// session-sheet-repeat.ui.test.mjs (browser): the «کار امروز» sheet of the prosthesis doctor asks before it records the same session a second time
// that day, as «ادامه درمان» does. Saved twice: the question «این جلسه امروز ثبت شده است»; «نه» records nothing (one session, one invoice line, the
// sheet stays open with a message), «بله» records the second session. The same for a second delivery of the final crown with a typed amount: the file
// owes the amount once, and reception's file header names the debt «تحویل مجدد روکش نهایی», and «تعیین تکلیف مالی» asks for it.
// Fails on the page whose sheet sent no session key: two sessions, two invoice lines, no question.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const OLD = REC.queueAdd[0].req.id, T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const P = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}');
const lines = (id, day) => h.sql(`select lines from fin_inv where plan='${id}' and st='ok' and day='${day}'`).flatMap(v => JSON.parse(v.lines || '[]')).map(l => [l.name, Number(l.qty), Number(l.amt)]);
const bal = async id => { const g = await h.call('staff', 'get', { id }); return { rest: g.bal.rest, d: g.owe.d } };
const sess = (id, x) => h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x));
const pt = { LR6: 'a', UR6: 'a' };
const discharged = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  const rx0 = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx0.items[0].id], by: 'منشی' });
  await h.call('staff', 'fxFile', { op: 'set', id, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); await h.call('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); return id };
let b;
try {
  // patient 1 waits for the impression; patient 2 has the crown delivered and the plan paid
  const p1 = await discharged('بیمار قالب دو بار'), p2 = await discharged('بیمار تحویل دو بار'); await h.travel(1);
  let r = await sess(p2, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } }); await h.travel(1); await h.must('surgery', 'prosSet', { id: p2, stage: 'deliv', by: 'پزشک', note: 'آزمون' });
  r = await sess(p2, { work: 'deliv', pt, noLabAck: 1 }); if (!r.ok || P(p2).stage !== 'done') throw new Error('setup delivery ' + JSON.stringify(r)); await h.travel(1); const day = h.today();
  b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const login = async role => { const c = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, x => x.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
    await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
  const p = await login('surgery');
  const openSheet = async (id, name) => { await p.evaluate(([id, name]) => { let d = document.getElementById('rsqCard'); if (!d) { d = document.createElement('div'); d.id = 'rsqCard'; document.body.append(d) } d.innerHTML = `<button type="button" data-l5="${id}" data-l5n="${name}">کار امروز</button>`; d.querySelector('button').click() }, [id, name]);
    for (let i = 0; i < 40 && !(await p.evaluate(() => !document.getElementById('pfSheet').hidden && !!document.getElementById('l5Save'))); i++) await W(250); await W(400) };
  const view = () => p.evaluate(() => { const q = s => document.querySelector(s), a = q('#uxAskSh'); return { sheet: !q('#pfSheet').hidden, ask: !!a && !a.hidden, askT: a && !a.hidden ? (q('#uxAskT') || {}).textContent : '', yes: a && !a.hidden ? (q('#uxAskOk') || {}).textContent : '', no: a && !a.hidden ? (q('#uxAskNo') || {}).textContent : '', msg: (q('#l5Msg') || {}).textContent || '', work: (q('#pfBody [data-l5w][aria-pressed="true"]') || { dataset: {} }).dataset.l5w || '' } });
  const waitFor = async f => { for (let i = 0; i < 60; i++) { const v = await view(); if (f(v)) return v; await W(250) } return view() };
  // ---- the impression saved twice from the sheet
  await openSheet(p1, 'بیمار قالب دو بار'); let v = await view(); ok(v.sheet && v.work === 'impr', 'the sheet opens on «قالب‌گیری ایمپلنت»', v);
  await p.click('#pfActs #l5Save'); v = await waitFor(x => !x.sheet); ok(!v.sheet && !v.ask && P(p1).sess.length === 1, 'first save: one session, no question', [v, P(p1).sess.length]);
  await openSheet(p1, 'بیمار قالب دو بار'); if ((await view()).work !== 'impr') { await p.click('#pfBody [data-l5w="impr"]'); await W(500) }
  await p.click('#pfActs #l5Save'); v = await waitFor(x => x.ask);
  ok(v.ask && v.askT === 'این جلسه امروز ثبت شده است' && /جلسه‌ی دوم/.test(v.yes) && /دوباره ثبت نشود/.test(v.no), 'saved again: the question «این جلسه امروز ثبت شده است»', v);
  await p.click('#uxAskNo'); v = await waitFor(x => !x.ask && /دوباره ثبت نشد/.test(x.msg));
  ok(v.sheet && /دوباره ثبت نشد/.test(v.msg) && P(p1).sess.length === 1, '«نه»: nothing recorded, the sheet says so', [v, P(p1).sess.length]);
  { const L = lines(p1, day).filter(l => l[0] === 'قالبگیری پایه'); ok(L.length === 1 && L[0][1] === 2, 'one invoice line «قالبگیری پایه» of 2 units', lines(p1, day)) }
  await p.click('#pfActs #l5Save'); v = await waitFor(x => x.ask); ok(v.ask, 'saving once more asks again', v);
  await p.click('#uxAskOk'); v = await waitFor(x => !x.sheet && !x.ask);
  ok(!v.sheet && P(p1).sess.length === 2 && lines(p1, day).filter(l => l[0] === 'قالبگیری پایه').length === 2, '«بله»: the second session is recorded and billed', [v, P(p1).sess.length, lines(p1, day)]);
  // ---- a second delivery with a typed amount saved twice
  await openSheet(p2, 'بیمار تحویل دو بار'); await p.click('#pfBody [data-l5w="deliv2"]'); await W(600);
  { const note = await p.evaluate(() => [...document.querySelectorAll('#pfBody .pk4b p.note')].map(x => x.textContent).join(' ')); ok(/به بدهی بیمار در پرونده اضافه می‌شود/.test(note) && /خالی بماند چیزی به حساب بیمار اضافه نمی‌شود/.test(note), 'the sheet says a typed amount is added to the patient\'s debt', note) }
  await p.fill('#pk4_amt', '2000000'); await W(300); await p.click('#pfActs #l5Save'); v = await waitFor(x => !x.sheet);
  let s2 = P(p2).sess.filter(s => s.ty === 'deliv2'); ok(!v.ask && s2.length === 1 && s2[0].amt === 2000000 && (await bal(p2)).rest === 2000000, 'second delivery with 2,000,000: recorded, the file owes 2,000,000', [v, s2.length, await bal(p2)]);
  await openSheet(p2, 'بیمار تحویل دو بار'); await p.click('#pfBody [data-l5w="deliv2"]'); await W(600); await p.fill('#pk4_amt', '2000000'); await W(300);
  await p.click('#pfActs #l5Save'); v = await waitFor(x => x.ask); ok(v.ask && v.askT === 'این جلسه امروز ثبت شده است', 'the same second delivery again: the question', v);
  await p.click('#uxAskNo'); await waitFor(x => !x.ask && /دوباره ثبت نشد/.test(x.msg));
  s2 = P(p2).sess.filter(s => s.ty === 'deliv2'); ok(s2.length === 1 && (await bal(p2)).rest === 2000000 && lines(p2, day).reduce((a, l) => a + l[2], 0) === 2000000, '«نه»: the amount is billed and owed once', [s2.length, await bal(p2), lines(p2, day)]);
  // ---- reception's file header names the debt
  const st = await login('staff'); await st.evaluate(([id, name]) => openFile(id, name), [p2, 'بیمار تحویل دو بار']);
  let hd = ''; for (let i = 0; i < 40; i++) { hd = await st.evaluate(() => { const e = document.querySelector('#pfSheet .oweb'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : '' }); if (hd) break; await W(250) }
  ok(/بدهکار/.test(hd) && /۲٬۰۰۰٬۰۰۰|۲,۰۰۰,۰۰۰/.test(hd) && /بابت تحویل مجدد روکش نهایی/.test(hd), 'reception\'s file header: «بدهکار ۲٬۰۰۰٬۰۰۰ تومان بابت تحویل مجدد روکش نهایی»', hd);
  // ---- «تعیین تکلیف مالی» asks for it with the prosthesis part
  const sheet = await st.evaluate(async id => { try { delete fetchedPlansById[id] } catch (e) { } const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})); await new Promise(r => setTimeout(r, 2500)); const see = k => { selectPaymentPart(k); return paymentSheet.rcash + listSheetCheques().reduce((a, x) => a + x.amount, 0) }; return { s: see('s'), p: see('p'), note: $('pl11Note').textContent } }, p2);
  ok(sheet.s === 0 && sheet.p === 2000000, '«تعیین تکلیف مالی»: 2,000,000 with the prosthesis part, nothing for the surgery part', sheet);
  ok(PE.length === 0, 'no page error', PE);
} catch (e) { console.log('ERR', e.stack); bad++; }
try { if (b) await b.close() } catch (e) { }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); setTimeout(() => process.exit(bad ? 1 : 0), 300);
