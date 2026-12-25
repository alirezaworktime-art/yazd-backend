// surgery-patient-tracking.test.mjs: audit2 group G3 (surgery) — report items #20, #22, #23, #25, #34, #35. Fake patients only.
//  #20 an implant that failed and was removed on the surgery day (rs fail, no second fixture): the re-implant booking task (book / reimp, ~3 months)
//      and a removed failure in pros.fails; with no implant left the prosthesis does not start (removed failure, stage «fail»); the re-implant later
//      restarts it
//  #22 the done uncovering of the first session does not close the uncovering task / visit of a later session's other teeth
//  #23 «امروز جراحی نشد» on a re-implant gives the «reimp» booking back; the «پروتز بی‌نوبت» list shows an open removed failure with no booking
//  #25 the delivery of an immediate temporary (and any session in the first 3 weeks) keeps the post-op calls and the suture visit
//  #34 a «ادامه‌ی جراحی» patient whose booking task was closed with «بیمار نمی‌آید» can still be stopped; the held impression comes back as a
//      booking task when it is due
//  #35 «ادامه نمی‌دهد» after a done uncovering starts the prosthesis at the impression, with the impression task
//      (page: reception's patient file of every «ادامه‌ی جراحی» patient has «ادامه‌ی جراحی نمی‌دهد»)
//  review: #22 an overdue later uncover task is not closed by the other tooth's stage; #20 the removal line is «fail» (no bill line), a removal on
//      the re-implant day books again, an older run's removal books nothing, the other removed tooth gets its booking back after a re-implant;
//      #23 a pontic tooth is not listed for the re-implant; #34 a renewed hold is asked again; #35 one uncovering line, an undone uncovering does
//      not start the prosthesis at the impression, the stop's impression line is on the uncovering day (not on the stop day's bill)
// Run: node scripts/run-test.mjs tests/plans/surgery-patient-tracking/surgery-patient-tracking.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const OLD = REC.queueAdd[0].req.id;
const pay = id => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() });
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); await h.appt(id, name, 'surg', h.today(), tk.id); await pay(id); await h.must('staff', 'toSurgery', { id }); return id; };
const IMP = (ht, rs) => ({ b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht, hs: '', rs, rep: 0 });
const surgQ = (id, name, opt = {}) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid();
  q.finish = !!opt.finish; if (opt.unc !== undefined) q.session.unc = opt.unc; if (opt.tmp) q.session.tmp = 1; if (opt.imp) { q.session.imp = opt.imp; q.session.s.imp.sel = Object.keys(opt.imp); } if (opt.ht) for (const k in q.session.imp) q.session.imp[k].ht = opt.ht; return q; };
const surg = (id, name, opt) => h.call('surgery', 'surgSave', surgQ(id, name, opt));
const row = id => h.sql(`select queue, surg, pros, settle from plans where id='${id}'`)[0];
const pros = id => { const p = row(id).pros; return p ? JSON.parse(p) : null; };
const open = (id, kind) => h.tasks(id).filter(t => !t.done && (!kind || t.kind === kind));
const tehranOf = s => s ? new Date(Date.parse(s) + 3.5 * 3600e3).toISOString().slice(0, 10) : '';
const addD = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const kv = k => { const r = h.sql(`select v from kv where k='${k}'`)[0]; return r ? JSON.parse(r.v) : null; };
const blk = async f => { try { await f(); } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 400)); } };
const stop = async id => { const r = await h.call('staff', 'surgStop', { id, by: 'منشی', ex1: { mode: 'collect', note: 'آزمون' } }); return r; };
try {
  /* ================= #20 ================= */
  await blk(async () => { // single implant failed and removed, last session: no prosthesis start, a removed failure, the re-implant booking 3 months ahead
    const n = 'آزمایشی فیل تنها', id = await mk(n), t0 = h.today();
    const r = await surg(id, n, { finish: true, imp: { UR6: IMP('heal', 'fail') } });
    const p = pros(id), bk = open(id, 'book');
    ok(r.ok && row(id).queue === 'surgdone', '#20 single removed: session saved, surgdone', [r, row(id).queue]);
    ok(p && p.stage === 'fail' && p.fail && p.fail.removed && (p.fail.teeth || []).join() === 'UR6', '#20 single removed: prosthesis not started (removed failure UR6)', p);
    ok(bk.length === 1 && bk[0].info === 'reimp' && bk[0].due >= addD(t0, 85) && bk[0].due <= addD(t0, 95), '#20 single removed: re-implant booking task ~3 months', bk);
    ok(!open(id, 'impr').length && !open(id, 'uncover').length, '#20 single removed: no impression / uncover task', open(id));
    ok(['numb', 'week', 'suture'].every(k => open(id, k).length === 1), '#20 single removed: post-op follow-ups still made', open(id));
    await h.travel(92);
    const bt = open(id, 'book')[0]; await h.appt(id, n, 'surg', h.today(), bt.id); await h.must('staff', 'toSurgery', { id });
    const r2 = await surg(id, n, { finish: true, imp: { UR6: IMP('heal', 'new') } }); const p2 = pros(id);
    ok(r2.ok && p2 && p2.stage === 'heal' && (p2.fails || []).some(f => f.res === 'reimp' && f.end && (f.teeth || []).includes('UR6')), '#20 single removed: the re-implant session restarts the prosthesis', p2);
    ok(!open(id, 'book').length && open(id, 'impr').length === 1, '#20 single removed: after re-implant no booking, impression task', open(id));
  });
  await blk(async () => { // one of two removed: prosthesis for the other one, the removed tooth in pros.fails (not in the map) with its booking
    const n = 'آزمایشی فیل یکی', id = await mk(n);
    const r = await surg(id, n, { finish: true, imp: { UR6: IMP('heal', 'fail'), LR6: IMP('heal', 'new') } }); const p = pros(id);
    const f = (p && p.fails || [])[0] || {};
    ok(r.ok && p && p.stage === 'heal', '#20 one of two: prosthesis starts for the other implant', p);
    ok(f.cont && f.removed && !f.end && (f.teeth || []).join() === 'UR6', '#20 one of two: UR6 is a removed failure', p && p.fails);
    ok(open(id, 'book').length === 1 && open(id, 'book')[0].info === 'reimp', '#20 one of two: re-implant booking task', open(id));
    ok(open(id, 'impr').length === 1 && open(id, 'impr')[0].info === 'LR6', '#20 one of two: impression task for LR6 only', open(id, 'impr'));
    const rp = await h.call('surgery', 'prosAct', { id, op: 'fail', cont: 1, removed: 1, months: 3, teeth: ['LR6'], note: 'x', by: 'دکتر', sendId: uuid() });
    ok(rp && rp.ok === false, '#20 one of two: LR6 is the only abutment left (a partial failure of it is refused)', rp);
  });
  await blk(async () => { // unchanged: a removed tooth placed again in the same session (rep 1) — no booking, no failure
    const n = 'آزمایشی فیل جایگزین', id = await mk(n);
    const r = await surg(id, n, { finish: true, imp: { UR6: Object.assign(IMP('heal', 'fail'), { rep: 1 }) } }); const p = pros(id);
    ok(r.ok && p && p.stage === 'heal' && !(p.fails || []).length && !open(id, 'book').length && open(id, 'impr').length === 1, '#20 re-placed the same session: unchanged', [p, open(id)]);
  });
  await blk(async () => { // not the last session: nothing yet; «ادامه نمی‌دهد» records it
    const n = 'آزمایشی فیل ناتمام', id = await mk(n);
    await surg(id, n, { finish: false, imp: { UR6: IMP('heal', 'fail'), LR6: IMP('heal', 'new') } });
    ok(open(id, 'book').length === 1 && open(id, 'book')[0].info === 'cont', '#20 partial: only the continue booking while the surgery is open', open(id, 'book'));
    const r = await stop(id), p = pros(id);
    ok(r.ok && p && (p.fails || []).some(f => f.removed && (f.teeth || []).join() === 'UR6') && open(id, 'book').length === 1 && open(id, 'book')[0].info === 'reimp', '#20 partial stopped: removed failure + re-implant booking', [r, p, open(id)]);
  });
  /* ================= #22 ================= */
  await blk(async () => { const n = 'آزمایشی دو جلسه', id = await mk(n);
    await surg(id, n, { finish: false, unc: 3, imp: { LR6: IMP('cover', 'new') } });
    await h.travel(45); await h.must('staff', 'toSurgery', { id });
    await surg(id, n, { finish: true, unc: 3, imp: { UR6: IMP('cover', 'new') } });
    const U = open(id, 'uncover'); ok(U.length === 2, '#22 two uncover tasks after two sessions', U);
    await h.travel(47);
    const u1 = open(id, 'uncover').find(t => t.info === 'LR6'), a1 = h.appts(id).find(a => a.task === u1.id);
    const r = await h.call('staff', 'apptSet', { aid: a1.id, st: 'done', doc: 'دکتر', unc: ['LR6'] });
    const u2 = h.tasks(id).find(t => t.kind === 'uncover' && t.info === 'UR6'), a2 = h.appts(id).find(a => a.task === u2.id);
    ok(r.ok && !u2.done && a2.st === 'set', '#22 the later session\'s UR6 uncover task and visit stay', [r, u2, a2]);
    ok(h.tasks(id).find(t => t.id === u1.id).done === 1 && pros(id).stage === 'impr', '#22 LR6 uncover done, prosthesis at impression', [pros(id) && pros(id).stage]);
    await h.travel(45); const a2b = h.appts(id).find(a => a.task === u2.id);
    const r2 = await h.call('staff', 'apptSet', { aid: a2b.id, st: 'done', doc: 'دکتر', unc: ['UR6'] });
    ok(r2.ok && h.tasks(id).find(t => t.id === u2.id).done === 1, '#22 UR6 uncover closes with its own visit', h.tasks(id).find(t => t.id === u2.id));
  });
  await blk(async () => { // unchanged: one session, uncover done → its uncover task closes, the stage moves
    const n = 'آزمایشی یک جلسه', id = await mk(n); await surg(id, n, { finish: true, unc: 3, ht: 'cover' }); await h.travel(92);
    const a = h.appts(id).find(x => x.kind === 'uncover' && x.st === 'set'); const r = await h.call('staff', 'apptSet', { aid: a.id, st: 'done', doc: 'دکتر', unc: ['LR6', 'UR6'] });
    ok(r.ok && !open(id, 'uncover').length && pros(id).stage === 'impr' && open(id, 'impr').length === 1, '#22 one session: unchanged', [open(id), pros(id).stage]);
  });
  /* ================= #23 ================= */
  await blk(async () => { const n = 'آزمایشی کاشت دوباره', id = await mk(n);
    await surg(id, n, { finish: true, unc: 3, ht: 'heal' }); await h.travel(30);
    await h.must('surgery', 'prosAct', { id, op: 'fail', cont: 1, removed: 1, months: 3, teeth: ['LR6'], note: 'لق شد', by: 'دکتر علویکیا', sendId: uuid() });
    await h.travel(92); const bk = open(id, 'book')[0]; await h.appt(id, n, 'surg', h.today(), bk.id); await h.must('staff', 'toSurgery', { id });
    const r = await h.call('surgery', 'fx5SurgCancel', { id, reason: 'بیمار فشار خون بالا داشت', by: 'دکتر' });
    const b2 = open(id, 'book');
    ok(r.ok && r.back === 'surgdone' && b2.length === 1 && b2[0].info === 'reimp', '#23 surgery not done: the re-implant booking is back', [r, b2]);
    const q0 = await h.call('staff', 'queue', { ver: '', qh: '' });
    ok(!(q0.pidle || []).some(x => x.id === id), '#23 covered by its booking task: not in «پروتز بی‌نوبت»', q0.pidle);
    await h.must('staff', 'taskDone', { id: b2[0].id, how: 'no', why: 'فعلا نمی‌آید', by: 'منشی' });
    const q1 = await h.call('staff', 'queue', { ver: '', qh: '' }), it = (q1.pidle || []).find(x => x.id === id);
    ok(it && it.stage === 'reimp' && it.kind === 'surg', '#23 an open removed failure with no booking is listed for the re-implant', q1.pidle);
    const ta = addD(h.today(), 10); await h.must('staff', 'apptSave', { appt: { plan: id, name: n, phone: '09131234567', day: ta, time: '10:00', dur: '60', kind: 'surg', doc: 'دکتر', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', force: 1, sendId: uuid() });
    const q2 = await h.call('staff', 'queue', { ver: '', qh: '' });
    ok(!(q2.pidle || []).some(x => x.id === id), '#23 a future surgery visit covers it', q2.pidle);
  });
  /* ================= #25 ================= */
  await blk(async () => { const n = 'آزمایشی موقت فوری', id = await mk(n);
    await surg(id, n, { finish: true, unc: 3, tmp: 1 }); ok(pros(id).stage === 'tmpd', '#25 immediate temporary: stage tmpd', pros(id));
    await h.travel(3);
    const r = await h.call('surgery', 'prosSess', { id, work: 'deliv', ty: 'deliv', pt: { LR6: 'a', UR6: 'a' }, note: 'تحویل روکش موقت', by: 'دکتر مرتضی پور', sendId: uuid() });
    const st = h.tasks(id).find(t => t.kind === 'suture'), sa = h.appts(id).find(a => a.kind === 'suture');
    ok(r.ok && !st.done && sa.st === 'set' && open(id, 'week').length === 1, '#25 temporary delivery keeps suture task / visit and the week call', [r, st, sa, open(id)]);
  });
  await blk(async () => { // unchanged: prosthesis work 4 weeks after surgery closes the open post-op follow-ups
    const n = 'آزمایشی پروتز بعدا', id = await mk(n); await surg(id, n, { finish: true, unc: 3, ht: 'heal' });
    await h.travel(25);
    const r = await h.call('surgery', 'prosSess', { id, work: 'impr', ty: 'impr', pt: { LR6: 'a', UR6: 'a' }, by: 'دکتر', sendId: uuid() });
    ok(r.ok && !open(id, 'numb').length && !open(id, 'week').length && !open(id, 'suture').length, '#25 after 3 weeks: follow-ups close as before', [r, open(id)]);
  });
  await blk(async () => { // a repair session 5 days after surgery is not «prosthesis work started»; an impression the same day still is (m53a (5), unchanged)
    const n = 'آزمایشی ترمیم زود', id = await mk(n); await surg(id, n, { finish: true, unc: 3, ht: 'heal' });
    await h.travel(5);
    const r = await h.call('surgery', 'prosSess', { id, work: 'fix', ty: 'fix', note: 'اصلاح', by: 'دکتر', sendId: uuid() });
    const st = h.tasks(id).find(t => t.kind === 'suture'), sa = h.appts(id).find(a => a.kind === 'suture');
    ok(r.ok && !st.done && sa.st === 'set' && open(id, 'week').length === 1, '#25 a repair in the first 3 weeks keeps the suture task / visit and the week call', [r, st, sa]);
    const r2 = await h.call('surgery', 'prosSess', { id, work: 'impr', ty: 'impr', pt: { LR6: 'a', UR6: 'a' }, by: 'دکتر', sendId: uuid() });
    ok(r2.ok && !open(id, 'suture').length && !open(id, 'week').length, '#25 an impression closes them (unchanged)', [r2, open(id)]);
  });
  /* ================= #34 ================= */
  await blk(async () => { const n = 'آزمایشی جراحی ناتمام', id = await mk(n);
    await surg(id, n, { finish: false, unc: 3, ht: 'heal' });
    const k0 = kv('m53impr:' + id); ok(k0 && k0.due && !open(id, 'impr').length, '#34 impression held while the surgery is open', [k0, open(id)]);
    const bk = open(id, 'book')[0]; await h.must('staff', 'taskDone', { id: bk.id, how: 'no', why: 'فعلا نمی‌آید', by: 'منشی' });
    const r = await stop(id);
    ok(r.ok && row(id).queue === 'surgdone' && !kv('m53impr:' + id) && open(id, 'impr').length === 1 && pros(id) && pros(id).stage === 'heal', '#34 stop after «نمی‌آید»: surgery closed, impression back', [r, row(id).queue, open(id), pros(id)]);
  });
  await blk(async () => { const n = 'آزمایشی ناتمام فراموش', id = await mk(n);
    await surg(id, n, { finish: false, unc: 3, ht: 'heal' });
    const bk = open(id, 'book')[0]; await h.must('staff', 'taskDone', { id: bk.id, how: 'no', why: 'فعلا نمی‌آید', by: 'منشی' });
    await h.travel(30); await h.call('staff', 'queue', { ver: '', qh: '' });
    ok(!open(id, 'book').length, '#34 before the impression is due: no new booking task', open(id));
    await h.travel(75); await h.call('staff', 'queue', { ver: '', qh: '' });
    const b2 = open(id, 'book');
    ok(b2.length === 1 && b2[0].info === 'cont', '#34 when the held impression is due: the «ادامه‌ی جراحی» booking task again', b2);
    await h.must('staff', 'taskDone', { id: b2[0].id, how: 'no', why: 'باز هم نمی‌آید', by: 'منشی' }); await h.travel(1); await h.call('staff', 'queue', { ver: '', qh: '' });
    ok(!open(id, 'book').length, '#34 asked once only', open(id));
  });
  /* ================= #34 page ================= */
  await blk(async () => { const W = ms => new Promise(r => setTimeout(r, ms)); const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }); const PE = [];
    const login = async (role, vw, vh, dark) => { const c = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); if (dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark' }); return { c, p } };
    const shot = (p, f) => p.screenshot({ path: (process.env.SHOTS || (process.env.TEMP || '/tmp')) + '/g3-' + f + '.png' });
    const n = 'آزمایشی پرونده ناتمام', id = await mk(n); await surg(id, n, { finish: false, unc: 3, ht: 'heal' });
    const bk = open(id, 'book')[0]; await h.must('staff', 'taskDone', { id: bk.id, how: 'no', why: 'فعلا نمی‌آید', by: 'منشی' });
    const n2 = 'آزمایشی پرونده تمام', id2 = await mk(n2); await surg(id2, n2, { finish: true, unc: 3, ht: 'heal' });
    for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) {
      const tag = vw + (dark ? '-dark' : '-light'); const { c, p } = await login('staff', vw, vh, dark);
      await p.evaluate(([id, n]) => openFile(id, n), [id, n]); await W(2000);
      const L = await p.evaluate(() => { const B = document.querySelector('#pfActs [data-surgstop]'), r = B && B.getBoundingClientRect(), cs = B && getComputedStyle(B);
        return { has: !!B, t: B && B.textContent, l: r && r.left, r: r && r.right, w: r && r.width, hh: r && r.height, sw: document.documentElement.scrollWidth, iw: innerWidth, fg: cs && cs.color, bg: cs && cs.backgroundColor } });
      ok(L.has && L.t === 'ادامه‌ی جراحی نمی‌دهد' && L.l >= -1 && L.r <= L.iw + 1 && L.w > 40 && L.hh > 20 && L.sw <= L.iw + 1 && L.fg !== L.bg, '#34 page ' + tag + ': «ادامه‌ی جراحی نمی‌دهد» in the file, fits', L);
      await p.evaluate(() => { const B = document.querySelector('#pfActs [data-surgstop]'); if (B) B.scrollIntoView({ block: 'center' }) }); await W(200); await shot(p, 'file-' + tag);
      await p.evaluate(([id, n]) => openFile(id, n), [id2, n2]); await W(1800);
      ok(await p.evaluate(() => !document.querySelector('#pfActs [data-surgstop]')), '#34 page ' + tag + ': not in the file of a finished surgery', 0);
      await c.close();
    }
    const { c, p } = await login('staff', 375, 812, false); await p.evaluate(([id, n]) => openFile(id, n), [id, n]); await W(2000);
    await p.click('#pfActs [data-surgstop]'); await W(400); await p.evaluate(() => document.querySelector('#pfActs [data-surgstop]').click()); await W(2500); /* «دوباره بزنید» */
    const exs = await p.evaluate(() => { const s = document.getElementById('ex1Sh'); return !!(s && !s.hidden) });
    if (exs) { await p.fill('#ex1_note', 'آزمون'); await p.click('#ex1Ok'); await W(2500); } /* the open balance question (ex1) */
    ok(row(id).queue === 'surgdone' && !(await p.evaluate(() => !!document.querySelector('#pfActs [data-surgstop]'))), '#34 page: the button stops the surgery and leaves the refreshed file', [row(id).queue, exs]);
    await c.close(); await b.close();
    ok(PE.length === 0, '#34 page: no page errors', PE);
  });
  /* ================= #35 ================= */
  await blk(async () => { const n = 'آزمایشی آنکاوری ناتمام', id = await mk(n);
    await surg(id, n, { finish: false, unc: 3, ht: 'cover' }); await h.travel(95);
    const uc = h.appts(id).find(x => x.kind === 'uncover' && x.st === 'set'), td = h.today();
    const r1 = await h.call('staff', 'apptSet', { aid: uc.id, st: 'done', doc: 'دکتر', unc: ['LR6', 'UR6'] }), k = kv('m53impr:' + id);
    ok(r1.ok && k && k.uday === td && k.due >= addD(td, 14) && /LR6/.test(k.info) && /UR6/.test(k.info), '#35 uncovering while the surgery is open: impression held with the teeth', k);
    const r = await stop(id), p = pros(id), im = open(id, 'impr');
    ok(r.ok && p && p.stage === 'impr', '#35 stop after the uncovering: prosthesis at impression', p);
    ok(im.length === 1 && im[0].due <= addD(td, 16) && /LR6/.test(im[0].info), '#35 impression task ~14 days after the uncovering', im);
    ok(p && p.unc && p.unc.LR6 && p.unc.UR6, '#35 uncovered teeth recorded', p && p.unc);
  });
  await blk(async () => { // unchanged: stop without an uncovering starts at healing, +4 months
    const n = 'آزمایشی توقف ساده', id = await mk(n);
    await surg(id, n, { finish: false, unc: 3, ht: 'cover' }); await h.travel(10);
    const r = await stop(id), p = pros(id);
    ok(r.ok && p && p.stage === 'heal' && !open(id, 'impr').length, '#35 stop with nothing uncovered: healing (unchanged)', [p, open(id)]);
  });
  /* ================= review ================= */
  await blk(async () => { // #22 review: LR6 moves on (impression → lab) after UR6's uncover day has passed — UR6's uncover task / visit stay open
    const n = 'آزمایشی دو جلسه دیرکرد', id = await mk(n);
    await surg(id, n, { finish: false, unc: 3, imp: { LR6: IMP('cover', 'new') } });
    await h.travel(45); await h.must('staff', 'toSurgery', { id });
    await surg(id, n, { finish: true, unc: 3, imp: { UR6: IMP('cover', 'new') } });
    await h.travel(47); const u1 = open(id, 'uncover').find(t => t.info === 'LR6'), a1 = h.appts(id).find(a => a.task === u1.id);
    await h.must('staff', 'apptSet', { aid: a1.id, st: 'done', doc: 'دکتر', unc: ['LR6'] });
    await h.travel(50); const u2 = h.tasks(id).find(t => t.kind === 'uncover' && t.info === 'UR6');
    ok(u2 && !u2.done && u2.due < h.today(), '#22 review: UR6 uncover task overdue and open', u2);
    const r = await h.call('surgery', 'prosSess', { id, work: 'impr', ty: 'impr', pt: { LR6: 'a' }, by: 'دکتر', sendId: uuid() });
    const u2b = h.tasks(id).find(t => t.id === u2.id), a2 = h.appts(id).find(a => a.task === u2.id);
    ok(r.ok && pros(id).stage !== 'impr' && !u2b.done && a2 && a2.st === 'set', '#22 review: LR6 impression (stage moves) does not close the overdue UR6 uncover task / visit', [r, pros(id) && pros(id).stage, u2b, a2]);
  });
  await blk(async () => { // #20 review: the failure line is not a stage line (no bill line); a removal on the re-implant day books again
    const n = 'آزمایشی فیل دوباره', id = await mk(n), t0 = h.today();
    await surg(id, n, { finish: true, imp: { UR6: IMP('heal', 'fail') } });
    const lg = (pros(id).log || []).slice(-1)[0] || {};
    ok(lg.k === 'fail', '#20 review: the removal line has key «fail»', lg);
    const fs = await h.call('accountant', 'finSuggest', { id, day: t0 });
    ok(fs && fs.ok && !(fs.lines || []).some(l => /قالبگیری|تحویل|امتحان رزین/.test(l.name)), '#20 review: no prosthesis bill line for the removal', fs && fs.lines);
    await h.travel(92); const bt = open(id, 'book')[0]; await h.appt(id, n, 'surg', h.today(), bt.id); await h.must('staff', 'toSurgery', { id });
    ok(!open(id, 'book').length, '#20 review: toSurgery closed the booking', open(id));
    const r = await surg(id, n, { finish: true, imp: { UR6: IMP('heal', 'fail') } }), p = pros(id), bk = open(id, 'book');
    ok(r.ok && p.stage === 'fail' && p.fail && tehranOf(p.fail.removed) === h.today() && p.fail.due >= addD(h.today(), 85), '#20 review: removed again — the failure is removed today, due ~3 months', p && p.fail);
    ok(bk.length === 1 && bk[0].info === 'reimp' && bk[0].due >= addD(h.today(), 85), '#20 review: removed again — a new re-implant booking', bk);
  });
  await blk(async () => { // #20 review: a removal of an older surgery run (no failure record, as before the fix) is not booked by a later extra session
    const n = 'آزمایشی فیل قدیمی', id = await mk(n);
    await surg(id, n, { finish: true, imp: { UR6: IMP('heal', 'fail'), LR6: IMP('heal', 'new') } });
    const p0 = pros(id); p0.fails = []; h.sql(`update plans set pros='${JSON.stringify(p0).replace(/'/g, "''")}' where id='${id}'`); h.sql(`update tasks set done=1 where plan='${id}' and kind='book'`);
    await h.travel(20); await h.must('staff', 'toSurgery', { id });
    const r = await surg(id, n, { finish: true, imp: { LL6: IMP('heal', 'new') } }), p = pros(id);
    ok(r.ok && !(p.fails || []).length && !open(id, 'book').length, '#20 review: an older run\'s removal makes no booking / failure', [p && p.fails, open(id)]);
  });
  await blk(async () => { // #20 review: two removed failures, one re-implanted: the other gets its booking back (toSurgery closed it)
    const n = 'آزمایشی دو فیل', id = await mk(n);
    await surg(id, n, { finish: true, ht: 'heal', imp: { LR6: IMP('heal', 'new'), UR6: IMP('heal', 'new'), LL6: IMP('heal', 'new') } }); await h.travel(30);
    await h.must('surgery', 'prosAct', { id, op: 'fail', cont: 1, removed: 1, months: 3, teeth: ['LR6'], note: 'لق', by: 'دکتر علویکیا', sendId: uuid() });
    await h.must('surgery', 'prosAct', { id, op: 'fail', cont: 1, removed: 1, months: 3, teeth: ['UR6'], note: 'لق', by: 'دکتر علویکیا', sendId: uuid() });
    ok(open(id, 'book').length === 2, '#20 review: two re-implant bookings', open(id, 'book'));
    await h.travel(92); const bk = open(id, 'book')[0]; await h.appt(id, n, 'surg', h.today(), bk.id); await h.must('staff', 'toSurgery', { id });
    await surg(id, n, { finish: true, imp: { LR6: IMP('heal', 'new') } }); const b2 = open(id, 'book'), p = pros(id);
    ok((p.fails || []).some(f => (f.teeth || []).includes('LR6') && f.end) && (p.fails || []).some(f => (f.teeth || []).includes('UR6') && !f.end), '#20 review: LR6 ended, UR6 still waits', p.fails);
    ok(b2.length === 1 && b2[0].info === 'reimp' && /UR6/.test(h.sql(`select note from tasks where id='${b2[0].id}'`)[0].note), '#20 review: UR6 gets its re-implant booking back', b2);
  });
  await blk(async () => { // #23 review: a removed failure made a pontic (m61 pon) waits for no re-implant: not in «پروتز بی‌نوبت»
    const n = 'آزمایشی پونتیک', id = await mk(n);
    await surg(id, n, { finish: true, ht: 'heal', imp: { LR6: IMP('heal', 'new'), UR6: IMP('heal', 'new'), LL6: IMP('heal', 'new') } }); await h.travel(30);
    await h.must('surgery', 'prosAct', { id, op: 'fail', cont: 1, removed: 1, months: 3, teeth: ['UR6'], note: 'لق', by: 'دکتر علویکیا', sendId: uuid() });
    await h.must('surgery', 'm61', { op: 'pon', id, teeth: ['UR6'], by: 'دکتر' });
    const bk = open(id, 'book')[0]; await h.must('staff', 'taskDone', { id: bk.id, how: 'no', why: 'پونتیک شد', by: 'منشی' }); await h.travel(70);
    const q = await h.call('staff', 'queue', { ver: '', qh: '' });
    ok(!(q.pidle || []).some(x => x.id === id && x.stage === 'reimp'), '#23 review: a pontic tooth is not listed for the re-implant', (q.pidle || []).filter(x => x.id === id));
  });
  await blk(async () => { // #34 review: a renewed hold is asked about again (no old «ask»)
    const n = 'آزمایشی ناتمام دوباره', id = await mk(n);
    await surg(id, n, { finish: false, unc: 3, ht: 'heal' });
    await h.must('staff', 'taskDone', { id: open(id, 'book')[0].id, how: 'no', why: 'فعلا نمی‌آید', by: 'منشی' });
    await h.travel(105); await h.call('staff', 'queue', { ver: '', qh: '' });
    ok(kv('m53impr:' + id) && kv('m53impr:' + id).ask, '#34 review: asked once', kv('m53impr:' + id));
    const b2 = open(id, 'book')[0]; await h.appt(id, n, 'surg', h.today(), b2.id); await h.must('staff', 'toSurgery', { id });
    await surg(id, n, { finish: false, unc: 3, imp: { LL6: IMP('heal', 'new') } });
    const k = kv('m53impr:' + id); ok(k && k.due && !k.ask, '#34 review: the renewed hold has no old «ask»', k);
  });
  await blk(async () => { // #35 review: uncover task «انجام شد» while the surgery is open: one uncovering line; undone → the stop does not start at the impression
    const n = 'آزمایشی آنکاوری برگشت', id = await mk(n);
    await surg(id, n, { finish: false, unc: 3, ht: 'cover' }); await h.travel(95);
    const ut = open(id, 'uncover')[0]; await h.must('staff', 'taskDone', { id: ut.id, how: 'did', by: 'منشی' });
    const p1 = pros(id), nl = ((p1 && p1.log) || []).filter(l => /^آنکاوری — دندان/.test(l.note || '')).length;
    ok(kv('m53impr:' + id) && kv('m53impr:' + id).unc && nl === 1, '#35 review: held by the uncovering, one uncovering line', [kv('m53impr:' + id), p1 && p1.log]);
    const u = await h.call('staff', 'taskDone', { id: ut.id, undo: 1 });
    ok(u && u.ok !== false && !h.appts(id).some(a => a.kind === 'uncover' && a.st === 'done'), '#35 review: the uncovering is undone', [u, h.appts(id).filter(a => a.kind === 'uncover')]);
    const r = await stop(id), p = pros(id);
    ok(r.ok && p && p.stage === 'heal' && !open(id, 'impr').length && !kv('m53impr:' + id), '#35 review: after the undo the stop starts at healing, no impression task', [p && p.stage, open(id), kv('m53impr:' + id)]);
  });
  await blk(async () => { // #35 review: the stop's impression line is dated on the uncovering day, not a line of the stop day's bill
    const n = 'آزمایشی آنکاوری قبض', id = await mk(n);
    await surg(id, n, { finish: false, unc: 3, ht: 'cover' }); await h.travel(95);
    const uc = h.appts(id).find(x => x.kind === 'uncover' && x.st === 'set'), ud = uc.day <= h.today() ? uc.day : h.today(); await h.must('staff', 'apptSet', { aid: uc.id, st: 'done', doc: 'دکتر', unc: ['LR6', 'UR6'] });
    await h.travel(5); const r = await stop(id), p = pros(id), li = (p.log || []).find(l => l.k === 'impr');
    ok(r.ok && p.stage === 'impr' && li && tehranOf(li.at) === ud, '#35 review: impression stage line on the uncovering day', li);
    const fs = await h.call('accountant', 'finSuggest', { id, day: h.today() });
    ok(fs && fs.ok && !(fs.lines || []).some(l => /قالبگیری/.test(l.name)), '#35 review: no impression line in the stop day\'s bill', fs && fs.lines);
  });
} catch (e) { bad++; console.log('ERR', e && e.stack || e) } finally { h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
