// close-and-reopen-file.test.mjs: audit2 group G5 (a closed file, m54Close) — report items #26 and #27. Fake patients only.
//  #27 closing stores which tasks it closed and which future appointments it cancelled; «باز کردن» puts them back (tasks open again with their note,
//      appointments set again when their day is today or later; a cancelled surgery / visit whose day passed gets a «book» / «reno» task); the
//      page (m54Pat) never gets those ids; closing twice keeps the first list
//  #26 owner 2026-12-07: a closed file opens again by itself, with a history line, when a new appointment (apptSave), referral (sendDoc),
//      lab order (labNew), prosthesis session (prosSess), problem (prosAct repair) or task (e.g. «نیامد» → reno) is recorded for it; the patient
//      is back in the lists; nothing happens to an open file; «درمان تمام شد» keeps the checkup («recall») open and its due day opens the file
//      again (tick), «فوت بیمار» does not; the page drops the closed banner when the server says the file opened; money never changes
//  review: nothing comes back twice (a new surgery booking leaves the old cancelled one cancelled; «نیامد» makes one reno, not two); two cancelled
//      checkups both come back; editing a past appointment does not reopen; «ارسال به جراحی» gets no booking work back; a checkup overdue at close does
//      not undo the close; back in a queue (tick) puts the checkup back, not the book task; an old-style close (no list) puts back its tasks; an
//      allowed payok stays closed
// Run: node scripts/run-test.mjs tests/plans/close-and-reopen-file/close-and-reopen-file.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const blk = async f => { try { await f(); } catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 600)); } };
const day = n => new Date(Date.now() + (h.off() + n) * 864e5 + 3.5 * 36e5).toISOString().slice(0, 10);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id };
const close = (id, reason = 'done', note = '') => h.must('staff', 'm54Close', { id, op: 'close', reason, note, by: 'منشی' });
const isClosed = id => h.sql(`select k from kv where k='m54c:${id}'`).length === 1 && JSON.parse(h.sql(`select v from kv where k='m54closed'`)[0].v || '[]').includes(id);
const evs = id => h.sql(`select title, detail, role from events where plan='${id}' and kind='m54Close' order by at, rowid`);
const open = (id, kind) => h.tasks(id).filter(t => !Number(t.done) && (!kind || t.kind === kind));
const money = () => h.sql(`select count(*) n, coalesce(sum(amount),0) s, group_concat(st) g from pays`)[0];
const setPros = (id, st) => h.sql(`update plans set pros='{"type":"fix","stage":"${st}","at":"2026-06-01T08:00:00.000Z","map":{"UR6":"a"},"log":[]}' where id='${id}'`);
const N = ['آزمایشی بسته الف', 'آزمایشی بسته ب', 'آزمایشی بسته ج', 'آزمایشی بسته د', 'آزمایشی بسته ه', 'آزمایشی بسته و', 'آزمایشی بسته ز', 'آزمایشی بسته ح', 'آزمایشی بسته ط', 'آزمایشی بسته ی', 'آزمایشی بسته ک', 'آزمایشی بسته ل'];
try {
  const m0 = money(); let added = 0;
  /* ================= #27 manual «باز کردن» puts back what the close shut ================= */
  await blk(async () => {
    const id = await mk(N[0]); const bk = open(id, 'book')[0]; h.sql(`update tasks set note='یادداشت منشی' where id='${bk.id}'`);
    await h.appt(id, N[0], 'chkp', day(4), '', '11:00'); const ap = h.appts(id).find(a => a.kind === 'chkp');
    await h.must('consultant', 'payAdd', { id, pid: 'g5-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 7000000, by: 'م', note: '' }, sendId: uuid() });
    const mA = money(); const r = await close(id, 'other', 'اشتباه');
    ok(r.c && !r.c.t && !r.c.a && isClosed(id), '#27 close: answer has no ids; file closed', r);
    ok(!open(id).length && h.appts(id).find(a => a.id === ap.id).st === 'cancel', '#27 close: tasks closed, future appointment cancelled (as before)', [h.tasks(id), h.appts(id)]);
    const k = JSON.parse(h.sql(`select v from kv where k='m54c:${id}'`)[0].v);
    ok(Array.isArray(k.t) && k.t.some(x => x[0] === bk.id && x[1] === 'یادداشت منشی') && Array.isArray(k.a) && k.a.some(x => x[0] === ap.id), '#27 close stores the closed task ids (with note) and the cancelled appointment ids', k);
    const pg = await h.must('staff', 'm54Pat', { id, op: 'get' });
    ok(pg.c && pg.c.why === 'سایر' && pg.c.t === undefined && pg.c.a === undefined, '#27 m54Pat: closed state without the ids', pg.c);
    const r2 = await close(id, 'other', 'دوباره'); const k2 = JSON.parse(h.sql(`select v from kv where k='m54c:${id}'`)[0].v);
    ok(r2.ok && k2.t.some(x => x[0] === bk.id) && k2.a.some(x => x[0] === ap.id), '#27 closing again keeps the first list', k2);
    const o = await h.must('staff', 'm54Close', { id, op: 'open', by: 'منشی' });
    const t1 = h.tasks(id).find(t => t.id === bk.id), n1 = h.sql(`select note from tasks where id='${bk.id}'`)[0].note;
    ok(o.back && o.back.t === 1 && o.back.a === 1 && !isClosed(id), '#27 open: 1 task and 1 appointment came back', o);
    ok(!Number(t1.done) && n1 === 'یادداشت منشی' && h.appts(id).find(a => a.id === ap.id).st === 'set', '#27 open: book task open with its note, appointment set again', [t1, n1, h.appts(id)]);
    const w = await h.where(id); ok(w.includes('staff:tasks') && w.some(x => /calendar:future-appt:chkp/.test(x)), '#27 open: patient back in the lists', w);
    const e = evs(id).slice(-1)[0]; ok(e && e.title === 'پرونده دوباره باز شد' && /۱|1/.test(e.detail) && /نوبت/.test(e.detail), '#27 open: history line with what came back', evs(id));
    const mB = money(); ok(mA.n === mB.n && mA.s === mB.s && mA.g === mB.g, '#27 money unchanged by close / open', [mA, mB]);
    const o2 = await h.must('staff', 'm54Close', { id, op: 'open', by: 'منشی' }); ok(o2.same === 1, 'open of an open file: nothing', o2);
  });
  /* ================= #27 a cancelled appointment whose day passed → booking task ================= */
  await blk(async () => {
    const id = await mk(N[1]); const bk = open(id, 'book')[0]; await h.appt(id, N[1], 'surg', day(2), bk.id, '10:00');
    const id2 = await mk(N[2]); await h.appt(id2, N[2], 'chkp', day(2), '', '10:00'); h.sql(`update tasks set done=1, doneAt='x', note='t' where plan='${id2}'`);
    await close(id, 'other', 'اشتباه'); await close(id2, 'other', 'اشتباه'); await h.travel(3);
    const o = await h.must('staff', 'm54Close', { id, op: 'open', by: 'منشی' }), o2 = await h.must('staff', 'm54Close', { id: id2, op: 'open', by: 'منشی' });
    ok(o.back.a === 0 && o.back.k === 1 && h.appts(id)[0].st === 'cancel' && open(id, 'book').length === 1, '#27 past surgery appointment: stays cancelled, a «book» task is made', [o, h.tasks(id), h.appts(id)]);
    ok(o2.back.k === 1 && open(id2, 'reno').length === 1 && open(id2, 'reno')[0].info === 'chkp', '#27 past checkup appointment: a «reno» task of that kind', [o2, h.tasks(id2)]);
    const w = await h.where(id); ok(w.includes('staff:tasks'), '#27 patient with the lost surgery visit is in reception tasks', w);
  });
  /* ================= #26 new work reopens a closed file by itself ================= */
  await blk(async () => {
    const td = h.today();
    // apptSave
    let id = await mk(N[3]); await close(id); let r = await h.appt(id, N[3], 'rpr', td, '', '10:00');
    ok(r.m54re === id && !isClosed(id), '#26 apptSave: file opens again', r);
    let e = evs(id).slice(-1)[0]; ok(e && /خودکار/.test(e.title) && /نوبت ثبت شد/.test(e.title), '#26 apptSave: history line', evs(id));
    let q = await h.call('staff', 'queue', { ver: '', qh: '' }); ok((q.appts || []).some(x => x.plan === id), '#26 apptSave: today\'s appointment in reception\'s list', (q.appts || []).length);
    // sendDoc (referral)
    id = await mk(N[4]); await close(id); r = await h.must('staff', 'sendDoc', { id, kind: 'chkp', by: 'منشی' });
    ok(r.m54re === id && !isClosed(id), '#26 sendDoc: file opens again', r);
    q = await h.call('surgery', 'queue', { ver: '', qh: '' }); ok((q.appts || []).some(x => x.plan === id), '#26 sendDoc: the doctor sees the referred visit', (q.appts || []).length);
    ok(/ارسال به پزشک/.test((evs(id).slice(-1)[0] || {}).title || ''), '#26 sendDoc: history line', evs(id));
    // prosAct repair (problem after delivery)
    id = await mk(N[5]); setPros(id, 'done'); h.sql(`update tasks set done=1, doneAt='x', note='t' where plan='${id}'`); await close(id);
    r = await h.must('surgery', 'prosAct', { id, op: 'repair', kind: 'screw', note: 'پیچ شل شده', by: 'دکتر' });
    ok(r.m54re === id && !isClosed(id), '#26 prosAct repair: file opens again', r);
    let w = await h.where(id); ok(w.includes('staff:tasks'), '#26 prosAct repair: the repair task is in reception\'s list', w);
    ok(/مشکل بعد از تحویل/.test((evs(id).slice(-1)[0] || {}).title || ''), '#26 prosAct repair: history line', evs(id));
  });
  await blk(async () => {
    // labNew (lab order)
    let r, id = await mk(N[6]); setPros(id, 'impr'); await close(id);
    r = await h.must('surgery', 'labNew', { id, lid: uuid(), order: Object.assign(JSON.parse(JSON.stringify(REC.prosSess[0].req.order)), { for: 'tryin', teeth: ['UR6'], pon: [], m47: 1 }), due: '' });
    ok(r.m54re === id && !isClosed(id), '#26 labNew: file opens again', r);
    ok(/سفارش لابراتوار/.test((evs(id).slice(-1)[0] || {}).title || ''), '#26 labNew: history line', evs(id));
  });
  await blk(async () => {
    // prosSess (prosthesis session)
    let r, id = await mk(N[7]); setPros(id, 'impr'); await close(id);
    r = await h.call('surgery', 'prosSess', { id, work: 'impr', pt: { UR6: 'a' }, note: 'قالب', by: 'دکتر', sendId: uuid() });
    ok(r.ok && r.m54re === id && !isClosed(id), '#26 prosSess: file opens again', r);
    ok(/جلسه‌ی پروتز/.test((evs(id).slice(-1)[0] || {}).title || ''), '#26 prosSess: history line', evs(id));
  });
  await blk(async () => {
    const td = h.today(); let r, w;
    // a task: an appointment of yesterday marked «نیامد» → reno
    let id = await mk(N[8]); await h.appt(id, N[8], 'chkp', td, '', '09:00'); h.sql(`update tasks set done=1, doneAt='x', note='t' where plan='${id}'`); await h.travel(1);
    await close(id); const ap = h.appts(id)[0]; ok(ap.st === 'set', 'yesterday\'s visit is not cancelled by the close', ap);
    r = await h.must('staff', 'apptSet', { aid: ap.id, st: 'noshow', by: 'منشی' });
    ok(r.m54re === id && !isClosed(id) && open(id, 'reno').length === 1, '#26 a new task («نیامد» → reno): file opens again', [r, h.tasks(id)]);
    ok(/کار تازه/.test((evs(id).slice(-1)[0] || {}).title || ''), '#26 new task: history line', evs(id));
    w = await h.where(id); ok(w.includes('staff:tasks'), '#26 the reno task is in reception\'s list', w);
    // an open file: nothing
    const id0 = await mk(N[9]); const e0 = evs(id0).length; r = await h.appt(id0, N[9], 'chkp', h.today(), '', '12:00');
    ok(!r.m54re && evs(id0).length === e0, 'open file: apptSave writes no reopen', [r, evs(id0)]);
  });
  await blk(async () => {
    // the automatic reopen puts back what the close shut, but not a booking task the new appointment already covers
    const id = await mk('آزمایشی بسته م'), bk = open(id, 'book')[0]; await close(id, 'other', 'اشتباه'); ok(!open(id).length, 'closed: book task closed', h.tasks(id));
    let r = await h.appt(id, 'آزمایشی بسته م', 'chkp', day(3), '', '10:00');
    ok(r.m54re === id && open(id, 'book').some(t => t.id === bk.id), '#26/#27 automatic reopen (checkup booked): the book task comes back', h.tasks(id));
    const id2 = await mk('آزمایشی بسته ن'); await close(id2, 'other', 'اشتباه');
    r = await h.appt(id2, 'آزمایشی بسته ن', 'surg', day(3), '', '10:00');
    ok(r.m54re === id2 && !open(id2, 'book').length, '#26/#27 automatic reopen by a surgery booking: the old book task stays closed', h.tasks(id2));
  });
  /* ================= #26 the checkup chain ================= */
  await blk(async () => {
    const id = await mk(N[10]), id2 = await mk(N[11]);
    for (const x of [id, id2]) { h.sql(`update tasks set done=1, doneAt='x', note='t' where plan='${x}'`); h.sql(`insert into tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) values ('${uuid()}','${x}','آزمایشی','09130000000','recall','${day(10)}',0,'','','','${new Date().toISOString()}','چکاپ سالانه')`); }
    await close(id, 'done'); await close(id2, 'dead');
    ok(open(id, 'recall').length === 1 && isClosed(id), '#26 «درمان تمام شد»: the checkup stays open (hidden while closed)', h.tasks(id));
    ok(!open(id2, 'recall').length, '«فوت بیمار»: the checkup is closed', h.tasks(id2));
    await h.travel(5); await h.call('staff', 'queue', { ver: '', qh: '' }); ok(isClosed(id), '#26 before the checkup is due the file stays closed', evs(id));
    await h.travel(6); await h.call('staff', 'queue', { ver: '', qh: '' }); await W(300);
    ok(!isClosed(id) && /چکاپ/.test((evs(id).slice(-1)[0] || {}).title || ''), '#26 the checkup due day opens the file (history line)', evs(id));
    const w = await h.where(id); ok(w.includes('staff:tasks'), '#26 the due checkup is in reception\'s tasks', w);
    ok(isClosed(id2), '«فوت بیمار»: stays closed', evs(id2));
    const o = await h.must('staff', 'm54Close', { id: id2, op: 'open', by: 'منشی' }); ok(o.back.t >= 1 && open(id2, 'recall').length === 1, '«فوت بیمار» opened by hand: the checkup comes back', [o, h.tasks(id2)]);
  });
  /* ================= review: nothing put back twice, no booking work where none is needed ================= */
  await blk(async () => {
    // a future surgery appointment cancelled by the close + a new surgery booking → exactly one set surgery appointment
    const nm = 'آزمایشی بسته بازبین الف', id = await mk(nm); await h.appt(id, nm, 'surg', day(5), '', '10:00'); const a0 = h.appts(id).find(a => a.kind === 'surg');
    await close(id, 'other', 'اشتباه'); ok(h.appts(id).find(a => a.id === a0.id).st === 'cancel', 'rv: close cancels the future surgery appointment', h.appts(id));
    const r = await h.appt(id, nm, 'surg', day(3), '', '11:00'); const S = h.appts(id).filter(a => a.kind === 'surg' && a.st === 'set');
    ok(r.m54re === id && S.length === 1 && S[0].day === day(3) && h.appts(id).find(a => a.id === a0.id).st === 'cancel', 'rv: new surgery booking on a closed file → one set surgery appointment (old stays cancelled)', h.appts(id));
    ok(open(id, 'book').length <= 1, 'rv: at most one open book task', h.tasks(id));
    // two cancelled checkups of the same kind both come back on «باز کردن»
    const nm2 = 'آزمایشی بسته بازبین ب', id2 = await mk(nm2); await h.appt(id2, nm2, 'chkp', day(4), '', '10:00'); await h.appt(id2, nm2, 'chkp', day(9), '', '10:00');
    await close(id2, 'other', 'اشتباه'); const o2 = await h.must('staff', 'm54Close', { id: id2, op: 'open', by: 'منشی' });
    ok(o2.back.a === 2 && h.appts(id2).filter(a => a.st === 'set').length === 2, 'rv: two cancelled checkups both set again by «باز کردن»', [o2, h.appts(id2)]);
  });
  await blk(async () => {
    // «نیامد» on a closed file whose reno task the close shut → one open reno, not two
    const nm = 'آزمایشی بسته بازبین ج', id = await mk(nm); await h.appt(id, nm, 'chkp', h.today(), '', '09:00'); h.sql(`update tasks set done=1, doneAt='x', note='t' where plan='${id}'`);
    h.sql(`insert into tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) values ('${uuid()}','${id}','آزمایشی','09130000000','reno','${h.today()}',0,'','','','${new Date().toISOString()}','chkp')`);
    await h.travel(1); await close(id, 'other', 'اشتباه'); ok(!open(id).length, 'rv: reno task closed by the close', h.tasks(id));
    const ap = h.appts(id)[0]; const r = await h.must('staff', 'apptSet', { aid: ap.id, st: 'noshow', by: 'منشی' });
    ok(r.m54re === id && open(id, 'reno').length === 1, 'rv: «نیامد» on a closed file → exactly one open reno task', h.tasks(id));
    // editing yesterday's appointment of a closed file does not reopen it
    const nm2 = 'آزمایشی بسته بازبین د', id2 = await mk(nm2); await h.appt(id2, nm2, 'chkp', day(-1), '', '09:00'); h.sql(`update tasks set done=1, doneAt='x', note='t' where plan='${id2}'`); await close(id2, 'other', 'اشتباه');
    const ap2 = h.appts(id2)[0]; const r2 = await h.must('staff', 'apptSave', { appt: { plan: id2, name: nm2, phone: '09131234567', day: ap2.day, time: ap2.time, dur: '60', kind: 'chkp', doc: '', note: 'یادداشت', by: 'منشی', onl: '0' }, aid: ap2.id, task: '' });
    ok(!r2.m54re && isClosed(id2), 'rv: editing a past appointment of a closed file does not reopen it', [r2, evs(id2)]);
  });
  await blk(async () => {
    // «ارسال به جراحی» of a closed file with a book task and a lost (past) surgery appointment → no booking task
    const nm = 'آزمایشی بسته بازبین ه', id = await mk(nm); await h.appt(id, nm, 'surg', day(2), '', '10:00');
    await close(id, 'other', 'اشتباه'); await h.travel(3);
    await h.must('consultant', 'payAdd', { id, pid: 'g5r-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); added += 60000000;
    const r = await h.call('staff', 'sendDoc', { id, kind: 'surg', by: 'منشی', payAck: 'آزمایش' });
    ok(r.ok && r.m54re === id && !isClosed(id), 'rv: sendDoc surg on a closed file opens it', r);
    ok(!open(id, 'book').length, 'rv: patient sent to surgery gets no open booking task back', h.tasks(id));
    ok(!h.appts(id).some(a => ['surg', 'tooth', 'soft'].includes(a.kind) && a.st === 'set' && a.day > h.today()), 'rv: no cancelled surgery appointment set again', h.appts(id));
  });
  await blk(async () => {
    // a checkup already overdue when the file is closed does not reopen it on the next tick
    const nm = 'آزمایشی بسته بازبین و', id = await mk(nm); h.sql(`update tasks set done=1, doneAt='x', note='t' where plan='${id}'`);
    h.sql(`insert into tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) values ('${uuid()}','${id}','آزمایشی','09130000000','recall','${day(-2)}',0,'','','','${new Date().toISOString()}','چکاپ سالانه')`);
    await close(id, 'done'); await h.travel(1); await h.call('staff', 'queue', { ver: '', qh: '' }); await W(300);
    ok(isClosed(id), 'rv: a checkup overdue at close does not undo the close', evs(id));
    // back in a queue (tick): the closed checkup comes back, booking work does not
    const nm2 = 'آزمایشی بسته بازبین ز', id2 = await mk(nm2); h.sql(`insert into tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) values ('${uuid()}','${id2}','آزمایشی','09130000000','recall','${day(200)}',0,'','','','${new Date().toISOString()}','چکاپ سالانه')`);
    await close(id2, 'moved'); ok(!open(id2).length, 'rv: «مهاجرت» closes the checkup too', h.tasks(id2));
    h.sql(`update plans set queue='waiting' where id='${id2}'`); await h.travel(1); await h.call('staff', 'queue', { ver: '', qh: '' }); await W(300);
    ok(!isClosed(id2) && open(id2, 'recall').length === 1 && !open(id2, 'book').length, 'rv: back in a queue → open, checkup back, no book task', h.tasks(id2));
    ok(/صف/.test((evs(id2).slice(-1)[0] || {}).title || ''), 'rv: back in a queue → history line', evs(id2));
  });
  await blk(async () => {
    // a file closed before this change (no list): its tasks found by the close time and note come back
    const nm = 'آزمایشی بسته بازبین ح', id = await mk(nm); const bk = open(id, 'book')[0]; await close(id, 'other', 'اشتباه');
    const k = JSON.parse(h.sql(`select v from kv where k='m54c:${id}'`)[0].v); delete k.t; delete k.a; h.sql(`update kv set v='${JSON.stringify(k).replace(/'/g, "''")}' where k='m54c:${id}'`);
    const o = await h.must('staff', 'm54Close', { id, op: 'open', by: 'منشی' });
    ok(o.back.t === 1 && open(id, 'book').some(t => t.id === bk.id), 'rv: old-style close: its book task comes back', [o, h.tasks(id)]);
    ok(/قدیمی/.test((evs(id).slice(-1)[0] || {}).detail || ''), 'rv: old-style close: history says the appointments stay', evs(id));
    // a payok already allowed while closed stays closed — since audit2 #10 (M4) a close leaves money tasks open, so this is a close from before
    // #10 that closed the payok (the task closed by the close and listed in c.t, as such a close left it)
    const nm2 = 'آزمایشی بسته بازبین ط', id2 = await mk(nm2);
    h.sql(`insert into tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) values ('${uuid()}','${id2}','آزمایشی','09130000000','payok','${h.today()}',0,'','','','${new Date().toISOString()}','surg')`);
    await close(id2, 'other', 'اشتباه'); h.sql(`insert into kv (k,v) values ('fx4ok:${id2}:surg','{"at":"x","why":"t"}')`);
    { const k = JSON.parse(h.sql(`select v from kv where k='m54c:${id2}'`)[0].v), pk = open(id2, 'payok')[0]; ok(pk, 'rv: (#10) the close left the payok open', h.tasks(id2));
      h.sql(`update tasks set done=1, doneAt='${k.at}', note='پرونده بسته شد: سایر' where id='${pk.id}'`); k.t.push([pk.id, '', k.at]); h.sql(`update kv set v='${JSON.stringify(k).replace(/'/g, "''")}' where k='m54c:${id2}'`); }
    await h.must('staff', 'm54Close', { id: id2, op: 'open', by: 'منشی' });
    ok(!open(id2, 'payok').length && open(id2, 'book').length === 1, 'rv: payok already allowed is not put back; book is', h.tasks(id2));
  });
  { const m1 = money(); ok(Number(m1.s) === Number(m0.s) + 7000000 + added, 'money: only the test payment was added; no amount lost', [m0, m1]); }
  /* ================= page ================= */
  const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const login = async (role, vw = 1400, vh = 900, dark = false) => { const cx = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await cx.route(/googleapis|gstatic/, r => r.abort()); const p = await cx.newPage(); p.on('pageerror', x => PE.push(x.message.slice(0, 200))); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { cx, p } };
  const shot = (p, n) => p.screenshot({ path: (process.env.SHOTS || process.env.TEMP || '/tmp') + '/g5-' + n + '.png' });
  const fits = p => p.evaluate(() => { const s = [...document.querySelectorAll('.sheet:not([hidden]) .in, #m54ClSh .in')].filter(x => x.offsetParent); return document.documentElement.scrollWidth <= innerWidth + 1 && s.every(i => i.scrollWidth <= i.clientWidth + 1) });
  try {
    for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [1400, 900, true], [375, 812, true]]) { await blk(async () => {
      const tag = vw + (dark ? '-dark' : '-light'), nm = 'آزمایشی صفحه ' + tag, id = await mk(nm); await close(id, 'done');
      const { cx, p } = await login('staff', vw, vh, dark);
      await p.evaluate(([i, n]) => openFile(i, n), [id, nm]); await W(2500);
      let v = await p.evaluate(() => { const c = document.getElementById('m54Card'); return { t: c ? c.textContent : '', op: !!document.getElementById('m54Open') } });
      ok(/پرونده بسته شده است/.test(v.t) && v.op, 'page ' + tag + ': closed banner + open button', v); await shot(p, 'closed-' + tag);
      await p.evaluate(([i, n, d]) => api('apptSave', { appt: { plan: i, name: n, phone: '09131234567', day: d, time: '13:00', dur: '30', kind: 'chkp', doc: '', note: '', by: 'منشی', onl: '0' }, aid: '', task: '' }), [id, nm, h.today()]); await W(800);
      v = await p.evaluate(() => { const c = document.getElementById('m54Card'); return { t: c ? c.textContent : '', cl: !!document.getElementById('m54CloseB') } });
      ok(!/پرونده بسته شده است/.test(v.t) && v.cl && !isClosed(id), 'page ' + tag + ': new appointment → banner gone, «بستن پرونده» back', v);
      await p.click('#m54CloseB'); await W(500);
      const tx = await p.evaluate(() => { const s = document.getElementById('m54ClSh'); return s && !s.hidden ? s.textContent : '' });
      ok(/خودش باز می‌شود/.test(tx) && /برمی‌گرداند/.test(tx) && /چکاپ دوره‌ای/.test(tx), 'page ' + tag + ': close sheet tells what reopens the file', tx.slice(0, 300));
      ok(await fits(p), 'page ' + tag + ': close sheet fits (no side scroll)'); await shot(p, 'sheet-' + tag);
      await cx.close(); }); }
    ok(!PE.length, 'no page errors', PE);
  } finally { await br.close(); }
} catch (e2) { console.log('ERR', String(e2 && e2.stack || e2).slice(0, 900)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
