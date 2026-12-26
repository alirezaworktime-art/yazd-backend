// referral-to-plan-during-surgery.ui.test.mjs (browser + server): reception's referral to «طرح درمان» at each point of the surgery (owner, 2026-12-26), so that no work is owed
// in two files and none is left out. On the surgeon's list without a session: the same plan is reopened, no second file. With a session: a linked file, and the former one goes
// back to «ادامه‌ی جراحی», where «ادامه‌ی جراحی نمی‌دهد» is. Surgery finished: the note does not speak of closing it. A third file is linked to the newest one, also when the
// first is opened, never one that now has another national id. The crown of a base is owed there with it, ticked in the former plan or not. The plan form reads the former file again on every opening; after the surgery is closed only the crowns of the placed bases are still owed there. A deleted
// former file is said to be deleted. Run: WORKER=<bundle> node scripts/run-test.mjs tests/plans/referral-to-plan-during-surgery/referral-to-plan-during-surgery.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 1200))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), OUT = process.env.OUT;
const login = async (role, w = 1366) => { const c = await br.newContext({ viewport: { width: w, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const row = id => h.sql(`select * from plans where id='${id}'`)[0], data = id => JSON.parse(row(id).data), put = (id, d) => h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`);
const pays = id => JSON.stringify(h.sql(`select * from pays where plan='${id}' order by id`)), sessions = id => ((JSON.parse(row(id).surg || 'null') || {}).sessions || []);
/* the recorded plan carries its own national id: each patient gets his back */
const setNid = (id, nid) => h.sql(`update plans set nid='${nid}', data=json_set(data,'$.h.nid','${nid}') where id='${id}'`), filesOf = nid => h.sql(`select id from plans where nid='${nid}' order by rowid`).map(r => r.id);
const planAndConfirm = async (id, name, nid) => { await h.plan(id, name); await h.confirm(id, name, 'book'); setNid(id, nid) };
const bookToSurgery = async (id, name) => { const t = h.tasks(id).find(t => t.kind === 'book' && !t.done); await h.appt(id, name, 'surg', h.today(), t ? t.id : ''); await h.must('staff', 'q9Allow', { id, reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id }) };
const patient = async (name, nid) => { const id = await h.add(name, { nid, phone: '09131234567' }); await planAndConfirm(id, name, nid); return id };
/* the last session: the surgery is finished */
const finish = (id, name) => { const q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req).split(A.REC.queueAdd[0].req.id).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = A.uuid(); q.finish = 1; return h.must('surgery', 'surgSave', q) };
const stop = id => h.call('staff', 'surgStop', { id, by: 'منشی', ex1: { mode: 'collect', due: h.today(), note: 'آزمون' } });
const ps = await login('staff');
const refer = async (id, name) => { await ps.evaluate(([id, n]) => sendToDoctor(id, n, '09131234567'), [id, name]); await W(1500); return ps.evaluate(() => ({ note: document.getElementById('rcMsg').textContent, open: !document.getElementById('rcSheet').hidden, toast: (document.getElementById('toast') || {}).textContent || '' })) };
const send = async () => { await ps.click('#rcSend'); await W(3000); return ps.evaluate(() => document.getElementById('rcMsg').textContent) };
const openPlan = async (p, id) => { await p.evaluate(async id => { showView('queue'); await pollQueue(true); const b = document.createElement('button'); b.dataset.qopen = id; await openQueuePatient(b) }, id); await W(2000) };
const look = p => p.evaluate(() => { const c = document.getElementById('formerPlan'); return { hidden: c.hidden, text: c.textContent, files: c.querySelectorAll('.fworkh').length, left: [...c.querySelectorAll('.fleft')].map(x => x.textContent), warn: [...document.querySelectorAll('.formerwarn')].map(b => b.hidden ? '' : b.textContent).join(' ').trim() } });
const setTeeth = (p, sid, L) => p.evaluate(([sid, L]) => { const s = getActiveSections()[sid]; s.sel = {}; L.forEach(k => { s.sel[k] = true }); rerenderPlanSection(sid) }, [sid, L]);
const CLOSE = /ادامه‌ی جراحی نمی‌دهد/; let s, m;
try {
  { /* on the surgeon's list, nothing done yet */
    const N = 'بیمار بی‌جلسه', I = '1111111111', a = await patient(N, I); await h.must('consultant', 'payAdd', { id: a, pid: 'c-' + A.uuid(), pay: { kind: 'cash', part: 's', amount: 5000000, by: 'م', note: '' }, sendId: A.uuid() }); await bookToSurgery(a, N);
    const total = row(a).total, P = pays(a); s = await refer(a, N); ok(s.open && /هنوز جراحی ثبت نشده/.test(s.note) && !CLOSE.test(s.note), 'no session yet: the form says the same plan is reopened', s); m = await send();
    ok(filesOf(I).join() === a && row(a).queue === 'waiting' && row(a).total === total && Number(total) > 0 && pays(a) === P, 'no session yet: no second file; the plan, its amount and payment stay, it waits for the doctor', [filesOf(I), row(a).queue, row(a).total, total, m]);
    ok(!h.appts(a).some(x => x.kind === 'surg' && x.st !== 'cancel') && !h.tasks(a).some(t => t.kind === 'book' && !t.done), "today's surgery is not «done», nothing is left to book", [h.appts(a), h.tasks(a)]);
    await planAndConfirm(a, N, I); await bookToSurgery(a, N); ok(row(a).queue === 'surgery', 'after the new confirmation the patient goes to the surgeon as usual', row(a).queue); }
  { /* one session done, on the surgeon's list again */
    const N = 'بیمار جلسه‌ی دوم', I = '2222222222', a = await patient(N, I); await bookToSurgery(a, N); await h.surg(a, N, false); await bookToSurgery(a, N); const S = JSON.stringify(sessions(a)), T = row(a).total;
    s = await h.call('staff', 'queueReopen', { id: a, patient: { name: N, nid: I, phone: '09131234567' } }); ok(s.ok === false && row(a).queue === 'surgery', 'a plan with a session is not reopened', s);
    s = await refer(a, N); ok(/از کارتابل جراح برداشته/.test(s.note) && CLOSE.test(s.note), 'with a session: the note says the patient leaves the surgeon\'s list and what to do with the rest', s); m = await send(); const L = filesOf(I);
    ok(L.length === 2 && data(L[1]).h.prev === a && row(a).queue === 'surgpart' && JSON.stringify(sessions(a)) === S && row(a).total === T, 'with a session: a linked file, the former one is back at «ادامه‌ی جراحی» with its session and amount', [L, row(a).queue, m]);
    await ps.evaluate(id => openFile(id), a); await W(2000); ok(await ps.evaluate(() => !!document.querySelector('#pfSheet [data-surgstop]')), 'the step the note names is in the former file'); await ps.evaluate(() => { document.getElementById('pfSheet').hidden = true });
    s = await stop(a); ok(s.ok && row(a).queue === 'surgdone', 'and the server takes it', s); }
  { /* finished surgery, prosthesis begun */
    const N = 'بیمار پروتز', I = '3333333333', a = await patient(N, I); await bookToSurgery(a, N); await finish(a, N); ok(row(a).queue === 'surgdone' && !!row(a).pros, 'surgery finished, prosthesis begun', row(a).queue);
    s = await refer(a, N); ok(s.open && /جراحی این بیمار تمام شده است و پروتزش/.test(s.note) && !CLOSE.test(s.note) && !/تمام نشده/.test(s.note), 'finished surgery: the note says so', s); await send(); const b = filesOf(I)[1]; ok(!!b && data(b).h.prev === a, 'and a linked file is made', b);
    const p = await login('doctor'); await openPlan(p, b); s = await look(p); ok(!s.hidden && s.files === 1 && !CLOSE.test(s.text), 'finished surgery: the card asks reception for nothing', s.text); await p.context().close() }
  { /* the former plan marks the bases only: their crowns are charged there all the same */
    const N = 'بیمار روکش', I = '6666666666', a = await patient(N, I); await bookToSurgery(a, N); { const d = data(a); d.s.imp.sel = ['UR6', 'LR6', 'UL5']; d.s.crw.sel = []; d.s.crw.jc = { U: '', L: '' }; put(a, d) } await h.surg(a, N, false); await refer(a, N); await send(); const b = filesOf(I)[1], p = await login('doctor');
    await openPlan(p, b); await setTeeth(p, 'crw', ['UR6', 'UL5', 'UL3']); s = await look(p); ok(/فقط روکش — بالا راست: ۶، بالا چپ: ۵، پایین راست: ۶/.test(s.left[0]) && /هزینه‌اش آن‌جا حساب شده: فقط روکش \(بالا راست: ۶، بالا چپ: ۵\)/.test(s.warn), 'bases without a crown tick: the crowns of the placed and the remaining ones are owed there', s);
    m = await stop(a); ok(m.ok && await ps.evaluate(id => api('get', { id }).then(j => surgActual(fromDoc(id, j.data), j.surg.sessions) && surgActual.pr > 0), a), 'the closed former file is charged with crowns', m); await openPlan(p, b); await setTeeth(p, 'crw', ['UR6', 'UL5']); s = await look(p);
    ok(/فقط روکش — بالا راست: ۶، پایین راست: ۶/.test(s.left[0]) && !/بالا چپ/.test(s.left[0]) && /فقط روکش \(بالا راست: ۶\)/.test(s.warn), 'after the closing: only the crowns of the placed bases', s); if (OUT) await p.screenshot({ path: `${OUT}/crowns.png`, fullPage: true });
    s = await p.evaluate(() => { const F = formerFileOfPlan.files[0], T = fn => { const f = JSON.parse(JSON.stringify(F)); fn(f, f.surg.sessions[0].s); return listFormerPlanLeft(f).map(l => l.t + ' — ' + l.d).join(' | ') };
      return { count: T((f, S) => { S.imp.sel = []; S.imp.jc = { U: '2', L: '' } }), open: T((f, S) => { f.surg.finished = 0; f.data.s.imp.sel = []; f.data.s.imp.jc = { U: '3', L: '' }; S.imp.sel = ['UR6'] }), aox: T((f, S) => { S.imp.sel = []; S.aox = { sel: ['0:6'] } }), delivered: T(f => { f.pros = { stage: 'done' } }), stopped: T(f => { f.pros = { pause: { stop: 1 } } }), only: T(f => { f.data.h.iOnly = 1 }) } });
    ok(s.count === 'فقط روکش — تعداد کل فک بالا: ۲', 'bases given as a count: as many crowns', s); ok(/پایه ایمپلنت — تعداد کل فک بالا: ۲/.test(s.open) && /فقط روکش — بالا راست: ۶ — تعداد کل فک بالا: ۲/.test(s.open), 'a count partly placed: the crown of the placed tooth and those of the rest, none twice', s); ok(s.aox === 'پروتز All on X — فک بالا', 'placed All on X: its prosthesis is still owed', s); ok(!s.delivered && !s.stopped && !s.only, 'delivered, stopped or bases only: nothing', s); await p.context().close() }
  { /* the chain, the crowns, reading again */
    const N = 'بیمار سه‌پرونده', I = '4444444444', a = await patient(N, I); await bookToSurgery(a, N); { const d = data(a); d.s.imp.sel = ['UR6', 'LR6', 'UL5']; d.s.crw.sel = ['UR6', 'LR6', 'UL5']; put(a, d) } await h.surg(a, N, false);
    await refer(a, N); await send(); const b = filesOf(I)[1], p = await login('doctor'); await openPlan(p, b); await setTeeth(p, 'imp', ['UL5']); await setTeeth(p, 'crw', ['UL5']); s = await look(p);
    ok(CLOSE.test(s.text) && /پایه ایمپلنت \(بالا چپ: ۵\)/.test(s.warn) && /فقط روکش \(بالا چپ: ۵\)/.test(s.warn), 'before the former surgery is closed: the base and its crown are still owed there', s); if (OUT) await p.screenshot({ path: `${OUT}/before.png`, fullPage: true });
    s = await stop(a); ok(s.ok, 'reception closes the former surgery', s); await openPlan(p, b); await setTeeth(p, 'imp', ['UL5']); await setTeeth(p, 'crw', ['UL5']); s = await look(p);
    ok(!s.warn && !CLOSE.test(s.text), 'opened again on the same page: the base and its crown are free, no instruction', s); ok(s.left.length === 1 && /فقط روکش — بالا راست: ۶، پایین راست: ۶/.test(s.left[0]) && !/بالا چپ/.test(s.left[0]), 'only the crowns of the placed bases are left there', s.left);
    await setTeeth(p, 'crw', ['UR6']); s = await look(p); ok(/فقط روکش \(بالا راست: ۶\)/.test(s.warn), 'and these are still warned about', s.warn); if (OUT) await p.screenshot({ path: `${OUT}/after.png`, fullPage: true });
    /* the second file gets a session; reception starts from the first one */
    await planAndConfirm(b, N, I); await bookToSurgery(b, N); await h.surg(b, N, false); s = await refer(a, N); ok(s.open && /پرونده‌ی تازه‌تری دارد/.test(s.note) && CLOSE.test(s.note), 'the first file opened: the referral goes on from the newest one', s); await send(); const c = filesOf(I)[2];
    ok(!!c && data(c).h.prev === b && (data(b).next || []).join() === c && (data(a).next || []).join() === b, 'the third file is linked to the second', c && data(c).h); await openPlan(p, c); s = await look(p); ok(s.files === 2, 'its plan form shows the work of both', s.text);
    s = await refer(a, N); ok(!s.open && /پرونده‌ی تازه/.test(s.toast), 'while the third waits, no fourth is started from the first', s);
    /* another national id, then a deleted former file */
    setNid(b, '5555555555'); await openPlan(p, c); s = await look(p); ok(/یکی نیست/.test(s.text) && !CLOSE.test(s.text) && !s.files, 'a former file that is not shown brings no instruction', s.text);
    s = await refer(a, N); m = await ps.evaluate(() => [document.getElementById('rc_nid').value, reopenedPatientId, previousFileId]); ok(s.open && !/تازه‌تری/.test(s.note) && m[0] === I && !m[1] && m[2] === a, 'a later file that now has another national id is not opened from this patient', [s, m]); await ps.evaluate(() => resetReceptionForm()); setNid(b, I);
    h.sql(`delete from plans where id='${b}'`); await openPlan(p, c); s = await look(p); ok(/پرونده‌ی قبلی حذف شده است/.test(s.text) && !/خوانده نشد|تلاش دوباره/.test(s.text) && !CLOSE.test(s.text), 'a deleted former file is said to be deleted', s.text);
    s = await refer(a, N); ok(s.open && !/تازه‌تری/.test(s.note), 'a deleted later file is passed over', s); await p.context().close() }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
