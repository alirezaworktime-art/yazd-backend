// stale-and-repeated-saves.ui.test.mjs (page): what the forms send when an answer is lost and the user presses again, moves on to another patient,
// or saves a form a colleague has overtaken. The server gets the request; the page never sees the answer. Fake data only.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10), H = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data).h;
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  const nA = 'فرم الف', nB = 'فرم ب', ida = await h.add(nA), idb = await h.add(nB);
  const c = await br.newContext({ viewport: { width: 1180, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, x => x.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  let lose = ''; const seen = []; await p.route(h.url + '**', async r => { const q = r.request(); if (q.method() !== 'POST') return r.continue(); let b = {}; try { b = JSON.parse(q.postData()) } catch (e) { }
    seen.push(b); if (lose && b.action === lose) { await r.fetch(); return r.abort() } return r.continue() });
  await p.goto(h.url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', A.PW.staff); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  // ---------- the appointment sheet (5.1)
  const openA = (id, nm, x = {}) => p.evaluate(([id, nm, d, x]) => { openAppt(Object.assign({ plan: id, name: nm, phone: '09131234567', kind: 'check', day: d, time: '10:00' }, x)) }, [id, nm, day(3), x]);
  const press = async () => { await p.evaluate(() => saveAppointment($('apSave'))); await W(300) }, msg = () => p.evaluate(() => $('apMsg').textContent);
  lose = 'apptSave'; await openA(ida, nA); await press(); ok(h.appts(ida).length === 1 && /اتصال/.test(await msg()), 'the first patient is booked, the answer is lost', await msg());
  await press(); ok(h.appts(ida).length === 1, 'pressing again books nothing more', h.appts(ida)); lose = '';
  await openA(idb, nB); await press(); ok(h.appts(idb).length === 1, 'the next patient\'s appointment is recorded', h.appts(idb));
  // ---------- an appointment cancelled meanwhile (5.12)
  { const a = h.sql(`select * from appts where plan='${idb}'`)[0]; await p.evaluate(a => openAppt(Object.assign({}, a, { aid: a.id })), a); await h.must('staff', 'apptSet', { aid: a.id, st: 'cancel', by: 'م' });
    const ask = async yes => { const s = p.evaluate(() => saveAppointment($('apSave'))); await W(900); const t = await p.evaluate(y => { const S = [...document.querySelectorAll('.sheet,[role=dialog],.ux')].filter(x => !x.hidden && /دوباره برقرار/.test(x.textContent)).pop(); if (!S) return ''; const b = [...S.querySelectorAll('button')].find(b => y ? /بله/.test(b.textContent) : !/بله/.test(b.textContent)); b.click(); return S.textContent }, yes); await s; await W(300); return t };
    let t = await ask(false); ok(/لغو شده است/.test(t) && h.appts(idb)[0].st === 'cancel', 'the user is told it was cancelled; «no» leaves it', [t.slice(0, 200), h.appts(idb)]);
    t = await ask(true); ok(!!t && h.appts(idb)[0].st === 'set', '«yes» sets it again', [t.slice(0, 200), h.appts(idb)]); }
  // ---------- admission: the same fixed button (sibling of 5.1)
  { const fill = async (nm, ph, nid) => { await p.evaluate(([nm, ph, nid]) => { resetReceptionForm(); $('rcSheet').hidden = false; $('rc_name').value = nm; $('rc_phone').value = ph; $('rc_nid').value = nid }, [nm, ph, nid]); await p.evaluate(() => submitReceptionForm($('rcSend'))); await W(300) }, n = nm => h.sql(`select count(*) n from plans where name='${nm}'`)[0].n;
    lose = 'queueAdd'; await fill('پذیرش الف', '09135550001', '1111111111'); ok(n('پذیرش الف') === 1, 'an admission whose answer is lost'); lose = ''; await fill('پذیرش ب', '09135550002', '2222222222'); ok(n('پذیرش ب') === 1, 'the next admission is recorded', await p.evaluate(() => $('rcMsg').textContent)); }
  // ---------- patient details (5.7)
  { await p.evaluate(id => openPatientInfoEdit(id), ida); await W(1200); await h.must('staff', 'queueUpdate', { id: ida, patient: Object.assign({}, H(ida), { phone: '09138888877' }) });
    await p.evaluate(() => { $('rc_city').value = 'میبد' }); await p.evaluate(() => submitReceptionForm($('rcSend'))); await W(500); ok(H(ida).phone === '09138888877' && H(ida).city === 'میبد', 'the open details form keeps the colleague\'s newer mobile', [H(ida), await p.evaluate(() => $('rcMsg').textContent)]); }
  // ---------- notes (5.9)
  { const n = t => h.sql(`select count(*) n from fx_note where plan='${ida}' and text='${t}'`)[0].n; await p.evaluate(id => openNoteEditor(id, { stage: 'reg' }), ida); await W(400); await p.evaluate(() => { $('nt2By').value = 'منشی'; $('fxNtTx').value = 'یادداشت یک' });
    lose = 'fxNote'; await p.evaluate(() => saveNote($('fxNtGo'))); lose = ''; await p.evaluate(() => saveNote($('fxNtGo'))); await W(300); ok(n('یادداشت یک') === 1, 'a note saved again after a lost answer is stored once', n('یادداشت یک')); }
  // ---------- paper file (5.8, 5.3, 5.6)
  { const nm = 'کاغذی صفحه', rows = () => h.sql(`select id from plans where name='${nm}'`); await p.evaluate(() => openPaperFileEditor(null)); await W(1800); await p.evaluate(nm => { paperFile.name = nm; paperFile.pfile = '6100'; paperFile.phone = '09135550009' }, nm);
    const save = async () => { await p.evaluate(() => savePaperFile($('a6Save') || document.createElement('button'))); await W(400) };
    lose = 'fxArc'; await save(); ok(rows().length === 1, 'a new paper file whose answer is lost', await p.evaluate(() => $('a6Msg').textContent)); lose = ''; await save(); ok(rows().length === 1 && await p.evaluate(() => !paperFile), 'pressing again finishes on the same file', [rows(), await p.evaluate(() => ($('a6Msg') || {}).textContent)]);
    const id = rows()[0].id; await h.must('staff', 'payAdd', { id, pay: { kind: 'cash', part: 's', amount: 1000000, day: day(-50), by: 'م', note: '' }, sendId: uuid() }); const pay = () => h.sql(`select amount, st from pays where plan='${id}' order by at`);
    const j = await h.must('staff', 'get', { id }); await p.evaluate(j => openPaperFileEditor(j), Object.assign({ id }, j)); await W(1800); ok(await p.evaluate(() => paperFile.pays.length === 1 && paperFile.pays0.length === 1 && !!paperFile.pays0[0].upd), 'the form knows what it loaded');
    await h.must('staff', 'payAdd', { id, pay: { kind: 'cash', part: 's', amount: 2000000, day: day(-60), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'fxFile', { op: 'set', id, file: '6200', by: 'م' });
    await p.evaluate(() => { paperFile.note = 'ویرایش' }); await save(); ok(pay().length === 2 && pay().every(x => x.st === 'ok') && H(id).file === '6200' && H(id).pfile === '6200' && JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data).arc.note === 'ویرایش', 'an open paper form keeps the new payment and the new number', [pay(), H(id), await p.evaluate(() => ($('a6Msg') || {}).textContent)]);
    const j2 = await h.must('staff', 'get', { id }); await p.evaluate(j => openPaperFileEditor(j), Object.assign({ id }, j2)); await W(1800); await p.evaluate(() => { paperFile.pays = paperFile.pays.slice(1) }); await save(); ok(pay().filter(x => x.st === 'ok').length === 1, 'a payment the user removes is removed', pay()); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 800)); bad++ }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
