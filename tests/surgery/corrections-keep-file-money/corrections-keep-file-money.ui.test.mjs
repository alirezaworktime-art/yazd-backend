// corrections-keep-file-money.ui.test.mjs (page): the surgery sheet does not price a guide the plan already charges; «ارسال به کارتابل پزشک» of an old file opens with
// its own treatment type and sends the amounts of a change; the site session of a paper file has «اصلاح جلسه‌ی جراحی», its paper sessions not.
// Run: WORKER=<bundle> node corrections-keep-file-money.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A; const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const row = id => h.sql(`select total, data, surg, queue from plans where id='${id}'`)[0], setData = (id, f) => { const d = JSON.parse(row(id).data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`) };
await h.must('manager', 'settings', { settings: { prices: { arc_sgd: { price: '3000000' } } } });
const nm = 'بیمار گاید طرح', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); setData(id, d => { d.pay = Object.assign({}, d.pay, { sgdj: 'U', sgda: '3000000' }) });
await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 6e7, by: 'م', note: '' }, sendId: uuid() });
{ const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await h.must('staff', 'toSurgery', { id }) }
const nr = 'بیمار بازنگری', ir = await h.add(nr); await h.plan(ir, nr); await h.confirm(ir, nr, 'book'); setData(ir, d => { d.h.nid = '5123456780'; d.h.phone = '09135550011' });
const D0 = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10), DOC = 'د. اکبر پور', np = 'بیمار کاغذی جراحی';
const ip = (await h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: { v6: 1, name: np, phone: '09131112233', nid: '', age: '40', city: 'یزد', doc: DOC, pfile: '7788', pays: [], disc: {}, settled: false, rem: '', open: true, stage: 'impw', type: 'fix', lines: [{ id: 'l-ext-1', k: 'ext', day: D0, doc: DOC, teeth: ['UR8'], n: 1, price: 800000 }] } })).id;
h.sql(`update plans set sign='x' where id='${ip}'`);
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }); const PE = [];
const login = async role => { const c = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const btn = (p, i) => p.evaluate(async i => { await openFile(i, 'x'); await new Promise(r => setTimeout(r, 1500)); return !!document.querySelector('#pfActs [data-m43bfix]') }, i);
try {
  const p = await login('surgery');
  await p.evaluate(n => { openRoleTile('surg'); openSurg(queueItems.find(q => q.name === n)) }, nm); await W(1500);
  const cost = () => p.evaluate(() => surgActual(surgeryDay.rec, [{ s: serializePlanSections(surgeryDay.s), imp: {}, oth: listOtherServices() }]));
  const pick = async j => { await p.evaluate(() => document.querySelector('#sgPick2 [data-m45gd]').click()); await W(200); if (j) { await p.click(`#m45Gd [data-m45j="${j}"]`); await W(150) }
    const s = await p.evaluate(() => ({ on: (document.querySelector('#m45Gd [aria-pressed="true"]') || {}).textContent, note: (document.getElementById('m45GdP') || {}).textContent || '', amt: !!document.getElementById('m45GdA') })); if (s.amt) await p.fill('#m45GdA', '3000000'); await p.click('#m45GdOk'); await W(250); s.row = await p.evaluate(() => surgicalGuideRow()); return s };
  const chip = await p.evaluate(() => document.querySelector('#sgPick2 [data-m45gd]').textContent), c0 = await cost(); ok(/در طرح/.test(chip), 'the chip says the guide is in the plan', chip);
  let s = await pick(''); ok(s.on === 'فک بالا' && /مبلغی اضافه نمی‌شود/.test(s.note) && !s.amt && !Number(s.row.amt) && await cost() === c0, 'the jaw of the plan: no amount asked, the cost stays', s);
  s = await pick('B'); ok(/فقط فک پایین/.test(s.note) && s.amt && /فک پایین/.test(s.row.t) && Number(s.row.amt) === 3e6 && await cost() === c0 + 3e6, 'both jaws: only the other jaw is added', s);
  s = await pick('L'); ok(!s.note && s.amt && Number(s.row.amt) === 3e6, 'the other jaw alone is priced as before', s);
  // the paper file
  ok(!(await btn(p, ip)), 'a paper file with paper sessions only has no «اصلاح جلسه‌ی جراحی»');
  await h.must('staff', 'toSurgery', { id: ip }); { const q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req).split(A.REC.queueAdd[0].req.id).join(ip).split('رضا آزمایشی').join(np)); delete q.action; Object.assign(q, { sendId: uuid(), finish: true, pm: 1, actual: 3e7, planned: 0 }); q.session.at = new Date().toISOString(); await h.must('surgery', 'surgSave', q) }
  ok(await btn(p, ip), 'after a surgery on the site it has the button');
  await p.evaluate(() => document.querySelector('#pfActs [data-m43bfix]').click()); await W(2000); s = await p.evaluate(() => ({ n: (surgerySessionCorrection.edit || {}).n, ask: !!(document.getElementById('uxAskSh') && !document.getElementById('uxAskSh').hidden), prev: surgeryDay && surgeryDay.prev.length })); ok(s.n === 2 && !s.ask && s.prev === 1, 'it opens the site session (the paper one is not offered)', s);
  { const a0 = JSON.parse(row(ip).surg).actual; await p.evaluate(() => { surgeryDay.dirty = true; surgSave(document.getElementById('sgSave')) }); await W(800); await p.evaluate(() => { const b = document.getElementById('srOk'); if (b && !document.getElementById('sgRev').hidden) b.click() }); await W(2500);
    const g = JSON.parse(row(ip).surg); ok(!!g.sessions[1].edited && g.sessions[1].edited.c === 1 && g.actual === a0 && a0 === 3e7 + 8e5, 'saved without a change: the recorded amount, with the work of the paper file in it, stays', { a0, a: g.actual, e: g.sessions[1].edited, msg: await p.evaluate(() => document.getElementById('sgMsg').textContent) }) }
  { await btn(p, ip); await p.evaluate(() => document.querySelector('#pfActs [data-m43bfix]').click()); await W(2000); await p.evaluate(() => { surgeryDay.dirty = true; surgSave(document.getElementById('sgSave')) }); await W(800); await p.evaluate(() => { const b = document.getElementById('srOk'); if (b && !document.getElementById('sgRev').hidden) b.click() }); await W(2500);
    const g = JSON.parse(row(ip).surg); ok(g.sessions[1].edited.c === 2 && g.actual === 3e7 + 8e5, 'corrected a second time: accepted, the amount stays', { a: g.actual, e: g.sessions[1].edited, msg: await p.evaluate(() => document.getElementById('sgMsg').textContent) }) }
  await p.context().close();
  // back to the doctor
  const r = await login('staff'), send = async () => { await r.evaluate(({ i, n }) => sendToDoctor(i, n, ''), { i: ir, n: nr }); await W(1500) }, box = () => r.evaluate(() => ['rc_ponly', 'rc_ionly', 'rc_oonly'].map(k => document.getElementById(k).checked).join());
  await send(); ok(await box() === 'false,false,false', 'the sheet opens with the type of the file (کامل)'); const T = Number(row(ir).total);
  await r.click('#rc_ionly'); const am = await r.evaluate(i => treatmentTypeAmounts(i), ir); await r.evaluate(() => { const e = document.getElementById('rc_asst'); if (e && !e.value && e.options) e.selectedIndex = Math.min(1, e.options.length - 1) }); await r.click('#rcSend'); await W(2500);
  let d = JSON.parse(row(ir).data); ok(row(ir).queue === 'waiting' && d.h.iOnly === 1 && am && am.was.P > 0 && Number(row(ir).total) === T - am.was.P, '«فقط ایمپلنت» ticked: the prosthesis part leaves the plan', { q: row(ir).queue, T, t: row(ir).total, am, msg: await r.evaluate(() => document.getElementById('rcMsg').textContent) });
  await h.must('staff', 'fx7aLeft', { id: ir, note: 'رفت', by: 'منشی' }); await send(); ok(await box() === 'false,true,false', 'sent again: «فقط ایمپلنت» is already ticked', await box());
  await r.evaluate(() => { const e = document.getElementById('rc_asst'); if (e && !e.value && e.options) e.selectedIndex = Math.min(1, e.options.length - 1) }); await r.click('#rcSend'); await W(2500); d = JSON.parse(row(ir).data); ok(row(ir).queue === 'waiting' && d.h.iOnly === 1 && Number(row(ir).total) === T - am.was.P, 'sent without a change: type and total stay', { q: row(ir).queue, t: row(ir).total });
  // the same file edited from the queue while it waits: the page reads its amounts
  for (const [on, want] of [[false, T], [true, T - am.was.P]]) { await r.evaluate(i => editQueuePatient(i), ir); await W(500); await r.click('#rc_ionly'); await r.click('#rcSend'); await W(2500); d = JSON.parse(row(ir).data);
    ok(row(ir).queue === 'waiting' && !!d.h.iOnly === on && Number(row(ir).total) === want, 'edited in the queue, «فقط ایمپلنت» ' + (on ? 'on' : 'off') + ': the total follows', { t: row(ir).total, want, msg: await r.evaluate(() => document.getElementById('rcMsg').textContent) }) }
} catch (e) { console.log('ERR', e.message.slice(0, 600)); bad++ }
ok(!PE.length, 'no page errors', PE.slice(0, 3)); await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
