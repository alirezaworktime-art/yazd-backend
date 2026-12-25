// reception-task-outcomes.test.mjs: audit2 group G2 (reception tasks) — report items #15, #16, #21, #24, #28. Fake patients only.
//  #16 «بیمار نمی‌آید» cancels the automatic visit (not «done»), «روز دیگر» moves it, «بیمار آمد» marks it done today; a later session's suture
//      task is never closed by it; the undo of each close puts back exactly what it changed
//  #21 «بیمار آمد؛ انجام شد» on an uncover task runs the follow-up of a done uncover visit (heal → impr, impression task + visit, uncovered teeth); undo puts it back
//  #28 «تعیین نوبت» on an automatic suture reminder reuses its no-time placeholder; a real colleague's booking is refused with a Jalali date
//  #15 undo of «نیامد» on a surgery appointment puts the patient back in the surgery queue (queue, surgAt, surg.fx7back)
//  #24 no-show / cancel of a surgery appointment of an operated (surgdone) or partly operated (surgpart) patient keeps the booking task open
//  review: undo records tied to their close; an undo never overwrites a later prosthesis / place change; the fx5sc history line is undone with its change
// Run: node scripts/run-test.mjs tests/plans/reception-task-outcomes/reception-task-outcomes.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const OLD = REC.queueAdd[0].req.id;
const pay = id => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() });
const toSurg = async (id, name) => { await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); await h.appt(id, name, 'surg', h.today(), tk.id); await pay(id); await h.must('staff', 'toSurgery', { id }); };
const surgQ = (id, name, opt = {}) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid();
  if ('finish' in opt) q.finish = !!opt.finish; if (opt.unc !== undefined) q.session.unc = opt.unc; if (opt.ht) for (const k in q.session.imp) q.session.imp[k].ht = opt.ht; return q };
const plan = id => h.sql(`select queue, surgAt, surg, pros from plans where id='${id}'`)[0];
const stage = id => { const p = plan(id).pros; return p ? JSON.parse(p).stage : null };
const open = (id, kind) => h.tasks(id).filter(t => !t.done && (!kind || t.kind === kind));
const ap = id => h.sql(`select id, kind, day, time, st, task from appts where id='${id}'`)[0];
const addD = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const ISO = /\d{4}-\d{2}-\d{2}/;
try {
  /* ================= #16 ================= */
  { const name = 'آزمایشی نمی‌آید', id = await h.add(name); await toSurg(id, name); await h.surg(id, name);
    const s1 = open(id, 'suture')[0], a1 = h.appts(id).find(a => a.task === s1.id);
    ok(s1 && a1 && a1.st === 'set' && !a1.time, '#16 session 1: suture task + automatic visit', [s1, a1]);
    const r = await h.call('staff', 'taskDone', { id: s1.id, how: 'no', why: 'فعلا نمی‌آید', by: 'منشی' });
    ok(r.ok && ap(a1.id).st === 'cancel' && ap(a1.id).day === a1.day, '#16 «نمی‌آید»: the automatic visit is cancelled, not done', [r, ap(a1.id)]);
    const u = await h.call('staff', 'taskDone', { id: s1.id, undo: 1 });
    ok(u.ok && ap(a1.id).st === 'set' && ap(a1.id).day === a1.day && open(id, 'suture').some(t => t.id === s1.id), '#16 undo of «نمی‌آید»: visit set again on its day, task open', [u, ap(a1.id), open(id)]);
    ok(!h.sql(`select k from kv where k='m18u:${s1.id}'`).length, '#16 undo record removed after use');
    // close it again with «نمی‌آید», then a second session three days later: its suture task stays open after a tidy
    await h.must('staff', 'taskDone', { id: s1.id, how: 'no', why: 'فعلا نمی‌آید', by: 'منشی' });
    await h.travel(3); await h.must('staff', 'toSurgery', { id }); await h.surg(id, name);
    const s2 = open(id, 'suture')[0]; ok(!!s2 && s2.id !== s1.id, '#16 session 2 makes its own suture task', h.tasks(id));
    await h.appt(id, name, 'chks', h.today(), '', '11:00'); // any action that runs closeFinishedTasks
    ok(s2 && open(id, 'suture').some(t => t.id === s2.id) && h.appts(id).some(a => a.task === s2.id && a.st === 'set'), '#16 session 2 suture task and visit stay after a tidy', [h.tasks(id).filter(t => t.kind === 'suture'), h.appts(id).filter(a => a.kind === 'suture')]);
  }
  { // «روز دیگر» moves the automatic visit; «بیمار آمد» marks it done today (not on its future day); undo puts state and day back
    const name = 'آزمایشی روز دیگر', id = await h.add(name); await toSurg(id, name); await h.surg(id, name);
    const s1 = open(id, 'suture')[0], a1 = h.appts(id).find(a => a.task === s1.id);
    const r = await h.call('staff', 'taskDone', { id: s1.id, how: 'later', days: 7, by: 'منشی' });
    ok(r.ok && ap(a1.id).day === r.later && ap(a1.id).st === 'set' && h.tasks(id).find(t => t.id === s1.id).due === r.later, '#16 «روز دیگر»: the automatic visit moves to the new day', [r, ap(a1.id)]);
    await h.travel(2); const td = h.today();
    const d = await h.call('staff', 'taskDone', { id: s1.id, how: 'did', by: 'منشی' });
    ok(d.ok && ap(a1.id).st === 'done' && ap(a1.id).day === td, '#16 «بیمار آمد»: visit done today, not on its future day', [d, ap(a1.id), td]);
    const u = await h.call('staff', 'taskDone', { id: s1.id, undo: 1 });
    ok(u.ok && ap(a1.id).st === 'set' && ap(a1.id).day === r.later, '#16 undo of «بیمار آمد»: visit set again on its own day', [u, ap(a1.id)]);
    // an old «done» visit on a future day (made before this fix) never closes a later task
    h.sql(`update appts set st='done' where id='${a1.id}'`); h.sql(`update tasks set done=1 where id='${s1.id}'`);
    await h.must('staff', 'toSurgery', { id }); await h.surg(id, name); const s2 = open(id, 'suture').find(t => t.id !== s1.id);
    await h.appt(id, name, 'chks', h.today(), '', '12:00');
    ok(s2 && open(id, 'suture').some(t => t.id === s2.id), '#16 a future-dated «done» visit does not close a later suture task', h.tasks(id).filter(t => t.kind === 'suture'));
  }
  /* ================= #21 ================= */
  { const name = 'آزمایشی آنکاوری', id = await h.add(name); await toSurg(id, name);
    const s = await h.call('surgery', 'surgSave', surgQ(id, name, { finish: true, unc: 3, ht: 'cover' })); ok(s.ok, '#21 surgery with cover screws', s);
    await h.travel(92);
    const tu = open(id, 'uncover')[0], au = tu && h.appts(id).find(a => a.task === tu.id), st0 = stage(id);
    ok(tu && au && st0 === 'heal', '#21 uncover task + visit, stage heal', [tu, au, st0]);
    const r = await h.call('staff', 'taskDone', { id: tu.id, how: 'did', by: 'منشی' });
    const pr = JSON.parse(plan(id).pros), ti = open(id, 'impr')[0], ai = ti && h.appts(id).find(a => a.task === ti.id);
    ok(r.ok && pr.stage === 'impr', '#21 «بیمار آمد» on uncover: stage heal → impr', [r, pr.stage]);
    ok(ti && ai && ai.st === 'set' && !ai.time && ti.due === ai.day, '#21 impression task + automatic visit made', [open(id), h.appts(id)]);
    const teeth = String(tu.info || '').split(',').filter(Boolean);
    ok(teeth.length && teeth.every(k => pr.unc && pr.unc[k]), '#21 uncovered teeth recorded', [teeth, pr.unc]);
    ok(ap(au.id).st === 'done', '#21 uncover visit done', ap(au.id));
    const u = await h.call('staff', 'taskDone', { id: tu.id, undo: 1 });
    ok(u.ok && stage(id) === 'heal' && !h.tasks(id).some(t => t.id === ti?.id) && !h.appts(id).some(a => a.id === ai?.id) && open(id, 'uncover').some(t => t.id === tu.id) && ap(au.id).st === 'set', '#21 undo: back to heal, impression task/visit removed, uncover open', [u, stage(id), open(id), h.appts(id)]);
    ok(!(JSON.parse(plan(id).pros).unc || {})[teeth[0]], '#21 undo: uncovered teeth record removed', JSON.parse(plan(id).pros).unc);
    // closed again, then the impression is booked: undo of the uncover close is refused (the next step is under way)
    await h.must('staff', 'taskDone', { id: tu.id, how: 'did', by: 'منشی' }); const ti2 = open(id, 'impr')[0];
    await h.appt(id, name, 'impr', addD(h.today(), 3), ti2?.id || "", '10:00');
    const u2 = await h.call('staff', 'taskDone', { id: tu.id, undo: 1 });
    ok(u2.ok === false && stage(id) === 'impr', '#21 undo refused once the impression is booked', [u2, stage(id)]);
  }
  { // review: the undo of «بیمار آمد» on uncover is refused after a later prosthesis change (kept), and an undo record of an earlier close is never used for a later one
    const name = 'آزمایشی آنکاوری بازبینی', id = await h.add(name); await toSurg(id, name);
    await h.must('surgery', 'surgSave', surgQ(id, name, { finish: true, unc: 3, ht: 'cover' })); await h.travel(92);
    const tu = open(id, 'uncover')[0], au = tu && h.appts(id).find(a => a.task === tu.id);
    await h.must('staff', 'taskDone', { id: tu.id, how: 'did', by: 'منشی' }); const ti = open(id, 'impr')[0];
    ok(stage(id) === 'impr' && ti, 'review: uncover closed «بیمار آمد», impression task made', [stage(id), open(id)]);
    h.sql(`update plans set pros=json_set(pros,'$.hold','{"UR6":1}') where id='${id}'`); // a later change of the prosthesis record that keeps the stage
    let u = await h.call('staff', 'taskDone', { id: tu.id, undo: 1 });
    ok(u.ok === false && stage(id) === 'impr' && JSON.parse(plan(id).pros).hold && open(id, 'impr').some(t => t.id === ti.id), 'review: undo refused after a later prosthesis change; that change is kept', [u, JSON.parse(plan(id).pros).hold, open(id)]);
    h.sql(`update plans set pros=json_remove(pros,'$.hold') where id='${id}'`);
    // the uncover visit is marked «نیامد» in the calendar: what it recorded goes back (owner, 2026-12-25: no share for a visit that was not), the task reopens; then the task is closed another way and that close is undone
    await h.must('staff', 'apptSet', { aid: au.id, st: 'noshow', by: 'منشی' });
    const s1 = stage(id); ok(s1 !== 'impr' && !open(id, 'impr').length && open(id, 'uncover').length === 1 && !h.sql(`select tooth from unc_rec where plan='${id}'`).length, 'review: a done visit marked «نیامد»: its healings, the impression work and the stage go back, one uncover work waits', [s1, open(id)]);
    if (open(id, 'uncover').some(t => t.id === tu.id)) await h.must('staff', 'taskDone', { id: tu.id, how: 'no', why: 'فعلا نمی‌آید', by: 'منشی' });
    u = await h.call('staff', 'taskDone', { id: tu.id, undo: 1 });
    ok(u.ok && stage(id) === s1 && !open(id, 'impr').length && open(id, 'uncover').length === 1 && ap(au.id).st === 'noshow', 'review: undo of a later close does not apply the record of the earlier «بیمار آمد»', [u, stage(id), open(id), ap(au.id)]);
    ok(!h.sql(`select k from kv where k='m18u:${tu.id}'`).length, 'review: the stale undo record is gone');
  }
  /* ================= #28 ================= */
  { const name = 'آزمایشی تعیین نوبت', id = await h.add(name); await toSurg(id, name); await h.surg(id, name);
    const s1 = open(id, 'suture')[0], a1 = h.appts(id).find(a => a.task === s1.id), day = addD(h.today(), 2);
    const body = { appt: { plan: id, name, phone: '09131234567', day, time: '10:00', dur: '30', kind: 'suture', doc: 'دکتر', note: '', by: 'منشی', onl: '0' }, aid: '', task: s1.id, sendId: uuid() };
    const r = await h.call('staff', 'apptSave', body);
    const S = h.appts(id).filter(a => a.kind === 'suture' && a.st === 'set');
    ok(r.ok && S.length === 1 && S[0].id === a1.id && S[0].day === day && S[0].time === '10:00' && !open(id, 'suture').length, '#28 booking from the reminder reuses the placeholder and closes the task', [r, S, open(id)]);
    // a second receptionist with the old page books another time: refused, the date in Jalali
    const r2 = await h.call('staff', 'apptSave', Object.assign({}, body, { appt: Object.assign({}, body.appt, { day: addD(h.today(), 4), time: '11:00' }), sendId: uuid() }));
    ok(r2.ok === false && /همکارتان/.test(r2.error) && !ISO.test(r2.error) && /[۰-۹]{4}\/[۰-۹]{2}\/[۰-۹]{2}/.test(r2.error), '#28 a real colleague booking: refused, Jalali date', r2);
    // late reminder (after the due day) works the same way
    const name2 = 'آزمایشی تعیین نوبت دیر', id2 = await h.add(name2); await toSurg(id2, name2); await h.surg(id2, name2);
    const s2 = open(id2, 'suture')[0]; await h.travel(20);
    const r3 = await h.call('staff', 'apptSave', Object.assign({}, body, { appt: Object.assign({}, body.appt, { plan: id2, name: name2, day: addD(h.today(), 1) }), task: s2.id, sendId: uuid() }));
    ok(r3.ok && !open(id2, 'suture').length && h.appts(id2).filter(a => a.kind === 'suture' && a.st === 'set').length === 1, '#28 late reminder: booked on the placeholder', [r3, h.appts(id2)]);
  }
  /* ================= #15 ================= */
  { const name = 'آزمایشی نیامد جراحی', id = await h.add(name); await toSurg(id, name);
    const p0 = plan(id), aid = h.appts(id).find(a => a.kind === 'surg').id, sg0 = JSON.parse(p0.surg || '{}');
    ok(p0.queue === 'surgery' && sg0.fx7back && ap(aid).st === 'done', '#15 referred to surgery', [p0.queue, sg0, ap(aid)]);
    const r = await h.call('staff', 'apptSet', { aid, st: 'noshow', by: 'منشی' });
    ok(r.ok && r.m38back === 'done' && plan(id).queue === 'done' && open(id, 'book').length === 1, '#15 noshow takes the patient back to booking', [r, plan(id).queue, open(id)]);
    const ev = await h.call('staff', 'events', { id }), e = ev.items.find(x => x.canUndo && x.kind === 'apptSet');
    const u = e && await h.call('staff', 'evUndo', { eid: e.id, by: 'منشی' }); const p1 = plan(id), sg1 = JSON.parse(p1.surg || '{}');
    ok(u && u.ok && p1.queue === 'surgery' && p1.surgAt === p0.surgAt && JSON.stringify(sg1.fx7back) === JSON.stringify(sg0.fx7back) && ap(aid).st === 'done' && !open(id, 'book').length, '#15 undo: back in the surgery queue with surgAt and fx7back', [u, p1.queue, p1.surgAt, p0.surgAt, sg1.fx7back, ap(aid), open(id)]);
    const q = await h.call('surgery', 'queue', { ver: '', qh: '' }); ok((q.items || []).some(x => x.id === id), '#15 undo: on the surgeon\'s list again');
    const fx = h.sql(`select undone from events where plan='${id}' and kind='fx5sc' order by at`);
    ok(fx.length === 1 && Number(fx[0].undone) === 1, 'review: the «returned to booking» history line is marked undone with it', fx);
    const r2 = await h.call('staff', 'apptSet', { aid, st: 'noshow', by: 'منشی' });
    ok(r2.ok && r2.m38back === 'done' && open(id, 'book').length === 1, '#15 a second «نیامد» still takes the patient back to booking', [r2, plan(id).queue, open(id)]);
    // the patient's place changes again outside the history (sweep, reopen): the undo is refused and nothing is put back
    h.sql(`update plans set queue='surgery' where id='${id}'`); const nb = open(id, 'book').length;
    const ev2 = await h.call('staff', 'events', { id }), e2 = ev2.items.find(x => x.canUndo && x.kind === 'apptSet');
    const u2 = e2 && await h.call('staff', 'evUndo', { eid: e2.id, by: 'منشی' });
    ok(e2 && u2 && u2.ok === false && plan(id).queue === 'surgery' && open(id, 'book').length === nb, 'review: undo refused when the place changed after', [u2, plan(id).queue, open(id)]);
    h.sql(`update plans set queue='done' where id='${id}'`);
  }
  /* ================= #24 ================= */
  { const name = 'آزمایشی کاشت دوباره', id = await h.add(name); await toSurg(id, name);
    let r = await h.call('surgery', 'surgSave', surgQ(id, name, { finish: true })); ok(r.ok && plan(id).queue === 'surgdone', '#24 surgery done', [r, plan(id).queue]);
    const teeth = Object.keys(JSON.parse(plan(id).surg).sessions[0].imp || {});
    r = await h.call('surgery', 'prosAct', { id, op: 'fail', teeth: teeth.slice(0, 1), note: 'فیل', by: 'دکتر', removed: 1 }); ok(r.ok, '#24 failure with removal', r);
    const bk = open(id, 'book')[0]; ok(bk && bk.info === 'reimp', '#24 book:reimp task', open(id));
    await h.appt(id, name, 'surg', addD(h.today(), 1), bk.id, '11:00'); const a = h.appts(id).find(x => x.kind === 'surg' && x.st === 'set');
    ok(!open(id, 'book').length, '#24 booked from the task');
    r = await h.call('staff', 'apptSet', { aid: a.id, st: 'noshow', by: 'منشی' });
    ok(r.ok && open(id, 'book').some(t => t.id === bk.id), '#24 noshow: the re-implant booking task is open again', [r, h.tasks(id).filter(t => t.kind === 'book'), h.sql(`select note from tasks where id='${bk.id}'`)]);
    // booked from the calendar (no task), then cancelled: a new booking task stays open
    await h.appt(id, name, 'tooth', addD(h.today(), 2), open(id, 'book')[0].id, '12:00');
    const a2 = h.appts(id).find(x => x.kind === 'tooth' && x.st === 'set'); h.sql(`update appts set task=NULL where id='${a2.id}'`); h.sql(`update tasks set done=1 where plan='${id}' and kind='book'`);
    r = await h.call('staff', 'apptSet', { aid: a2.id, st: 'cancel', by: 'منشی' });
    ok(r.ok && open(id, 'book').length === 1, '#24 cancel of a calendar booking: a new booking task stays open', [r, h.tasks(id).filter(t => t.kind === 'book')]);
  }
  { // review: a partly operated patient (surgpart) keeps the continuation booking task when its visit is missed or cancelled
    const name = 'آزمایشی ادامه جراحی', id = await h.add(name); await toSurg(id, name);
    const s = await h.call('surgery', 'surgSave', surgQ(id, name, { finish: false })); ok(s.ok && plan(id).queue === 'surgpart', '#24 surgpart: partial surgery', [s, plan(id).queue]);
    if (!open(id, 'book').length) { await h.must('staff', 'apptSave', { appt: { plan: id, name, phone: '09131234567', day: addD(h.today(), 2), time: '09:00', dur: '60', kind: 'surg', doc: 'دکتر', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', force: 1, sendId: uuid() });
      const c = h.appts(id).find(x => x.kind === 'surg' && x.st === 'set'); await h.must('staff', 'apptSet', { aid: c.id, st: 'cancel', by: 'منشی' }); }
    const bk = open(id, 'book')[0]; ok(bk && bk.info === 'cont', '#24 surgpart: «cont» booking task', open(id));
    for (const st of ['noshow', 'cancel']) {
      await h.appt(id, name, 'surg', addD(h.today(), 3), bk.id, '10:00'); const a = h.appts(id).find(x => x.kind === 'surg' && x.st === 'set' && x.task === bk.id);
      ok(a && !open(id, 'book').length, '#24 surgpart: booked from the task (' + st + ')', [a, open(id)]);
      const r = a && await h.call('staff', 'apptSet', { aid: a.id, st, by: 'منشی' });
      ok(r && r.ok && plan(id).queue === 'surgpart' && open(id, 'book').some(t => t.id === bk.id), '#24 surgpart ' + st + ': the continuation booking task is open again', [r, plan(id).queue, h.tasks(id).filter(t => t.kind === 'book')]);
    }
  }
  { // unchanged: a patient waiting in the surgery queue still gets no second booking task from a no-show of another surgery booking
    const name = 'آزمایشی در جراحی', id = await h.add(name); await toSurg(id, name);
    await h.must('staff', 'apptSave', { appt: { plan: id, name, phone: '09131234567', day: addD(h.today(), 3), time: '13:00', dur: '60', kind: 'tooth', doc: 'دکتر', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', force: 1, sendId: uuid() }); const a = h.appts(id).find(x => x.kind === 'tooth');
    const r = await h.call('staff', 'apptSet', { aid: a.id, st: 'noshow', by: 'منشی' });
    ok(r.ok && plan(id).queue === 'surgery' && !open(id, 'book').length, '#24 queue surgery: still no booking task (unchanged)', [r, plan(id).queue, open(id)]);
  }
} catch (e) { bad++; console.log('ERR', e && e.stack || e) } finally { h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
