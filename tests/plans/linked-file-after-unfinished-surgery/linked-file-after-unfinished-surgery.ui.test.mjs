// linked-file-after-unfinished-surgery.ui.test.mjs (browser + server): a patient whose surgery is not finished goes back to «طرح درمان» (owner, 2026-12-26). Reception's referral
// makes a new file linked to the unfinished one, with the same national id; the former file (plan, sessions, payments, balance, stage) is untouched. The plan form shows what
// the former file did and what of its plan remains, and warns when that work is written again, for the doctor and the consultant. The link survives every save, a third
// file of the patient is no duplicate either, both files are in the archive with their own numbers, and a stranger with that national id is still refused. 390 and 1366 px.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/plans/linked-file-after-unfinished-surgery/linked-file-after-unfinished-surgery.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 1200))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), OUT = process.env.OUT;
const login = async (role, w = 1366) => { const c = await br.newContext({ viewport: { width: w, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const row = id => h.sql(`select * from plans where id='${id}'`)[0], data = id => JSON.parse(row(id).data), put = (id, d) => h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`);
const NID = '4430000000' /* the recorded plans carry it */, NM = 'بیمار نیمه‌تمام', PH = '09131234567';
const look = p => p.evaluate(() => { const c = document.getElementById('formerPlan'); return { hidden: c.hidden, text: c.textContent, warn: [...document.querySelectorAll('.formerwarn')].map(b => b.hidden ? '' : b.textContent), v: document.documentElement.scrollWidth - document.documentElement.clientWidth } });
const openPlan = async (p, id) => { await p.evaluate(async id => { await pollQueue(true); const b = document.createElement('button'); b.dataset.qopen = id; await openQueuePatient(b) }, id); await W(2000) };
const setTeeth = (p, sid, L) => p.evaluate(([sid, L]) => { const s = getActiveSections()[sid]; s.sel = {}; L.forEach(k => { s.sel[k] = true }); rerenderPlanSection(sid) }, [sid, L]);
let s;
try {
  const a = await h.add(NM, { nid: NID, phone: PH }); await h.plan(a, NM); await h.confirm(a, NM, 'book'); await h.must('consultant', 'payAdd', { id: a, pid: 'c-' + A.uuid(), pay: { kind: 'cash', part: 's', amount: 5000000, by: 'م', note: '' }, sendId: A.uuid() });
  await h.appt(a, NM, 'surg', h.today(), h.tasks(a).find(t => t.kind === 'book').id); await h.must('staff', 'q9Allow', { id: a, reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id: a }); { const d = data(a); d.s.imp.sel = ['UR6', 'LR6', 'UL5']; d.s.sin.isel = ['o:چپ']; put(a, d) } await h.surg(a, NM, false);
  ok(row(a).queue === 'surgpart', 'the surgery of the former file is not finished', row(a).queue);
  const keep = async () => { const r = row(a), j = await h.must('staff', 'get', { id: a }), d = data(a); delete d.next; return JSON.stringify([r.status, r.queue, r.total, r.surg, r.pros, d, j.bal, h.sql(`select * from pays where plan='${a}' order by id`)]) }, before = await keep();
  /* reception's referral */
  const ps = await login('staff'); await ps.evaluate(([id, n, ph]) => sendToDoctor(id, n, ph), [a, NM, PH]); await W(1500); s = await ps.evaluate(() => ({ note: document.getElementById('rcMsg').textContent, nid: document.getElementById('rc_nid').value })); ok(/وصل می‌شود/.test(s.note) && /ادامه‌ی جراحی نمی‌دهد/.test(s.note) && s.nid, 'the form says a new linked file is made and what to do with the rest', s);
  await ps.click('#rcSend'); await W(3000); { const N = h.sql(`select id from plans where nid='${NID}' and id<>'${a}'`); ok(N.length === 1, 'the new file is accepted with the same national id', [N, await ps.evaluate(() => document.getElementById('rcMsg').textContent)]) }
  const b = h.sql(`select id from plans where nid='${NID}' and id<>'${a}'`)[0].id; ok(data(b).h.prev === a && (data(a).next || []).join() === b && await keep() === before, 'both files know each other; plan, sessions, payments and balance of the former one are untouched', [data(b).h, data(a).next]);
  await ps.evaluate(([id, n, ph]) => sendToDoctor(id, n, ph), [a, NM, PH]); await W(1500); ok(await ps.evaluate(() => document.getElementById('rcSheet').hidden), 'a second new file is not started while the first waits');
  /* the doctor */
  for (const w of [390, 1366]) { const p = await login('doctor', w); await openPlan(p, b); s = await look(p);
    ok(!s.hidden && /✓ جلسه‌ی ۱/.test(s.text) && /مانده از طرح قبلی/.test(s.text) && /پایه ایمپلنت — بالا چپ: ۵/.test(s.text) && /سینوس/.test(s.text) && !/نسج سخت \(کشیدن دندان\) — پایین چپ: ۷(?!،)/.test(s.text.split('مانده از طرح قبلی')[1]) && !/تومان/.test(s.text), w + ': the card has what was done and what remains, no amounts', s);
    ok(!s.warn.some(Boolean) && s.v <= 1, w + ': no warning on an empty plan', s); await setTeeth(p, 'imp', ['UL3']); s = await look(p); ok(!s.warn.some(Boolean), w + ': new work gives no warning', s.warn);
    await setTeeth(p, 'imp', ['UL3', 'UL5', 'UR6']); s = await look(p); ok(s.warn.length === 2 && s.warn.every(t => /مانده و هزینه‌اش آن‌جا حساب شده: پایه ایمپلنت \(بالا چپ: ۵\)/.test(t) && /انجام شده: پایه ایمپلنت \(بالا راست: ۶\)/.test(t)), w + ': remaining and done work written again is warned about, above and below the plan', s.warn);
    s = await p.evaluate(() => { const s0 = getActiveSections(); s0.sin.isel = { 'o:چپ': true }; rerenderPlanSection('sin'); const t = document.querySelector('.formerwarn').textContent; s0.sin.isel = {}; s0.imp.sel = {}; s0.imp.jc.U = '2'; rerenderPlanSection('imp'); rerenderPlanSection('sin'); const u = document.querySelector('.formerwarn').textContent; s0.imp.jc.U = ''; return { t, u } }); ok(/سینوس لیفت \(سینوس باز چپ\)/.test(s.t) && /پایه ایمپلنت \(فک بالا\)/.test(s.u), w + ': also a sinus side and a total count', s);
    if (OUT) { await setTeeth(p, 'imp', ['UL5']); await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: `${OUT}/plan-${w}.png`, fullPage: true }) } await p.context().close() }
  /* the link survives the saves of pages that do not send it */
  await h.plan(b, NM); ok(data(b).h.prev === a, 'the link stays after the doctor', data(b).h);
  { const p = await login('consultant'); await openPlan(p, b); s = await look(p); ok(!s.hidden && s.warn.every(t => /بالا راست: ۶/.test(t)), 'the consultant sees the card and the warning', s); await p.context().close() }
  await h.confirm(b, NM, 'book'); ok(data(b).h.prev === a && await keep() === before, 'the link stays after the confirmation, the former file is still as it was', data(b).h);
  { const j = await h.must('staff', 'get', { id: b }); ok(h.sql(`select count(*) n from pays where plan='${b}'`)[0].n === 0 && Number(row(b).total) > 0 && (!j.surg || !(j.surg.sessions || []).length), 'the new file has its own cost, no payment and no session of the former one', j.bal) }
  /* a later save of the former file keeps its list of later files */
  { const d = data(a); delete d.next; const r = await h.must('consultant', 'save', { record: { id: a, data: Object.assign(d, { _v: d.updatedAt, updatedAt: new Date(Date.now() + 5000).toISOString() }), name: NM, nid: NID, status: 'modified', total: row(a).total } }); ok((data(a).next || []).join() === b, 'the former file keeps its link after a save', [r, data(a).next]) }
  /* a third file, and corrections on all three: one patient */
  const pat = x => Object.assign({ name: NM, nid: NID, phone: PH, date: '', age: '45', asst: '', city: 'یزد', ref: '', note: '', med: null }, x), c = A.uuid(); await h.must('staff', 'queueAdd', { id: c, patient: pat({ prev: a }) });
  for (const [n, id] of [['former', a], ['second', b], ['third', c]]) { const r = await h.call('staff', 'queueUpdate', { id, patient: pat({ city: 'میبد' }) }); ok(r.ok, `the details of the ${n} file can be corrected`, r); const q = await h.call('staff', 'rcp1Dup', { id, patient: pat() }); ok(q.ok && !q.dup.length, `the ${n} file has no duplicate`, q) }
  s = await h.call('staff', 'queueAdd', { id: A.uuid(), patient: pat() }); ok(s.ok === false && /تکراری/.test(s.error), 'without the link the same national id is still refused', s);
  s = await h.call('staff', 'queueAdd', { id: A.uuid(), patient: pat({ name: 'کس دیگر', nid: '5550000000', prev: a }) }); ok(s.ok === false && /یکی نیست/.test(s.error), 'another national id is not linked to the file', s);
  /* archive, search, file numbers */
  await h.must('staff', 'fxFile', { op: 'set', id: a, file: '70001', by: 'منشی' }); s = await h.call('staff', 'fxFile', { op: 'set', id: b, file: '70001', by: 'منشی' }); ok(s.ok === false, 'a file number belongs to one file', s); await h.must('staff', 'fxFile', { op: 'set', id: b, file: '70002', by: 'منشی' });
  s = await h.must('staff', 'list', {}); { const L = (s.items || s.plans || s.list || []).filter(x => [a, b, c].includes(x.id)); ok(L.length === 3, 'every file of the patient is in the archive list', Object.keys(s)) }
  await openPlan(await login('doctor'), c); { const p = await login('doctor'); await openPlan(p, c); s = await look(p); ok(/پرونده‌ی قبلی ۷۰۰۰۱/.test(s.text), 'the card names the number of the former file', s.text) }
  /* reception closes the surgery of the former file: nothing of it is left to be charged there */
  await h.must('staff', 'surgStop', { id: a, by: 'منشی', ex1: { mode: 'collect', due: h.today(), note: 'آزمون' } }); { const p = await login('doctor'); await openPlan(p, c); await setTeeth(p, 'imp', ['UL5']); s = await look(p); ok(!s.warn.some(Boolean) && !/پایه ایمپلنت — بالا چپ/.test(s.text.split('مانده از طرح قبلی')[1]), 'after «ادامه‌ی جراحی نمی‌دهد» the rest is free to be written without a warning', s) }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
