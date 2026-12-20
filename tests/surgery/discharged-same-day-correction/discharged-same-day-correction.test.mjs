// discharged-same-day-correction.test.mjs (server): owner test-day 2026-12-14 — a discharged patient's session may be corrected the same day; the discharge stays. Run: WORKER=<bundle> node discharged-same-day-correction.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 400) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, finish) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = !!finish; if (!finish) { q.session.last = 0; q.last = 0 } return q };
const stock = () => Object.fromEntries(h.sql('select id, qty from inv_items').map(r => [r.id, r.qty]));
const plan = id => { const o = h.sql(`select surg, surgN, queue from plans where id='${id}'`)[0]; return { sg: JSON.parse(o.surg || 'null') || {}, n: o.surgN, queue: o.queue } };
try {
  const n1 = 'بیمار ترخیص', id = await mk(n1);
  let r = await h.call('surgery', 'surgSave', body(id, n1, true)); ok(r.ok && r.n === 1, 'session 1 recorded (surgery finished)', r);
  const dis = { at: new Date().toISOString(), by: 'منشی', care: true, note: 'ترخیص آزمایشی', rxc: '1234567890' };
  h.sql(`update plans set surg=json_set(surg,'$.dis',json('${JSON.stringify(dis)}')) where id='${id}'`);
  ok(!!plan(id).sg.dis, 'patient discharged');
  const q = { ...body(id, n1, true), n: 1 }; const drop = Object.keys(q.session.imp || {})[0]; if (drop) delete q.session.imp[drop];
  r = await h.call('surgery', 'surgEdit', q); ok(r.ok && r.edit === 1, 'a discharged patient\'s session is corrected the same day', r);
  const P = plan(id), d = P.sg.dis || {};
  ok(d.at === dis.at && d.rxc === dis.rxc && d.note === dis.note && d.care === true && !!d.edAt, 'the discharge (with its drug code) stays after the correction', d);
  ok(P.n === 1 && P.sg.sessions.length === 1 && (!drop || !P.sg.sessions[0].imp[drop]) && P.sg.sessions[0].edited && P.sg.sessions[0].edited.c === 1, 'the corrected session replaced the old one', { n: P.n, len: P.sg.sessions.length });
  const ev = h.sql(`select count(*) c from events where plan='${id}' and title like '%بعد از ترخیص%'`)[0].c; ok(ev === 1, 'history: «اصلاح جلسه‌ی ۱ بعد از ترخیص»', ev);
  r = await h.call('surgery', 'surgEdit', { ...body(id, n1, true), n: 1 }); ok(r.ok && (plan(id).sg.dis || {}).at === dis.at, 'a second correction keeps the discharge too', r);

  // ---- item 7: a second session like the last one on the same day needs a yes; the manager removes a duplicate
  const n2 = 'بیمار تکراری', id2 = await mk(n2); const stock = () => Object.fromEntries(h.sql('select id, qty from inv_items').map(r => [r.id, r.qty]));
  const S0 = stock(), P0 = h.sql(`select count(*) c, coalesce(sum(amount),0) s from pays where plan='${id2}'`)[0];
  r = await h.call('surgery', 'surgSave', body(id2, n2, false)); ok(r.ok && r.n === 1, 'session 1 recorded (not finished)', r);
  const P1 = plan(id2), S1 = stock(), TS = () => h.sql(`select kind, due, done from tasks where plan='${id2}'`).map(t => [t.kind, t.due, t.done].join('|')).sort().join(' ; ');
  await h.must('staff', 'toSurgery', { id: id2 }); const T1 = TS(); /* the booking task that «to surgery» closes stays closed */
  r = await h.call('surgery', 'surgSave', body(id2, n2, false)); ok(r.ok === false && r.dup === 1 && /دوباره ثبت/.test(r.error), 'the same session again today → asked first', r);
  ok(plan(id2).sg.sessions.length === 1, 'nothing recorded without the yes');
  r = await h.call('surgery', 'surgSave', { ...body(id2, n2, false), dupOk: 1 }); ok(r.ok && r.n === 2, 'with the yes it is recorded (the mistake of test day)', r);
  const S2 = stock(); ok(JSON.stringify(S2) !== JSON.stringify(S1), 'the second save used stock again');
  for (const role of ['staff', 'surgery', 'consultant']) { const x = await h.call(role, 'surgDrop', { id: id2, n: 2, why: 'تکراری', sendId: uuid() }); ok(x.ok === false, role + ' cannot remove a session', x && x.error) }
  r = await h.call('manager', 'surgDrop', { id: id2, n: 2, why: '', sendId: uuid() }); ok(r.ok === false && /دلیل/.test(r.error), 'a reason is required', r);
  r = await h.call('manager', 'surgDrop', { id: id2, n: 1, why: 'x', sendId: uuid() }); ok(r.ok === false, 'the first session cannot be removed this way', r);
  r = await h.call('manager', 'surgDrop', { id: id2, n: 2, why: 'جراحی اشتباهی دوبار ثبت شد', sendId: uuid() }); ok(r.ok && r.dropped === 1, 'the manager removes the duplicate session', r);
  const P2 = plan(id2), Pz = h.sql(`select count(*) c, coalesce(sum(amount),0) s from pays where plan='${id2}'`)[0];
  ok(P2.n === 1 && P2.sg.sessions.length === 1 && P2.queue === P1.queue && P2.sg.actual === P1.sg.actual, 'patient back to session 1: same stage and surgery amount', { n: P2.n, q: P2.queue, q1: P1.queue, a: P2.sg.actual, a1: P1.sg.actual });
  ok(JSON.stringify(stock()) === JSON.stringify(S1), 'the store is as after session 1 (fixtures of the duplicate came back)');
  ok(Pz.c === P0.c && Pz.s === P0.s, 'payments untouched', { Pz, P0 });
  ok(TS() === T1, 'tasks as before the duplicate', { now: TS(), was: T1 });
  ok(h.sql(`select count(*) c from events where plan='${id2}' and kind='surgDel'`)[0].c === 2, 'history: removal and its reason');
  // ---- item 5: marketers
  r = await h.call('staff', 'mktList', { op: 'set', v: ['الف'] }); ok(r.ok === false, 'reception cannot change the marketers', r);
  r = await h.call('manager', 'mktList', { op: 'set', v: [' آقای الف ', 'خانم ب', 'آقای الف', '', 'x'.repeat(90)] }); ok(r.ok && r.v.length === 3 && r.v[0] === 'آقای الف' && r.v[2].length === 60, 'the manager saves the list (trimmed, no duplicates, short names)', r);
  r = await h.call('staff', 'mktList', { op: 'get' }); ok(r.ok && r.v.join() === ['آقای الف', 'خانم ب', 'x'.repeat(60)].join(), 'reception reads it', r);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 700)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
