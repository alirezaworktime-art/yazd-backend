// surgery-report-and-lookup.test.mjs (server): the Excel report «آرشیو ایمپلنت» names the surgeon of the session and lists a failed fixture and its
// replacement as two rows; a re-implant price set by reception reaches that day's automatic invoice; the second file of a joint payment is found by the
// patient's own fields. Run: WORKER=<bundle> node surgery-report-and-lookup.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id;
const tot = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const confirmed = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id };
const operated = async (name, f) => { const id = await confirmed(name), tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.planned = q.actual = tot(id); f(q.session);
  await h.must('surgery', 'surgSave', q); return id };
try {
  // ---------- «آرشیو ایمپلنت»
  const a = await operated('نمونه گزارش فیکسچر', s => { s.by = 'دکتر اکبر پور'; Object.assign(s.imp.LR6, { rs: 'fail', rep: 1, f2: { b: s.imp.LR6.b, sys: s.imp.LR6.sys, d: '4.5', l: '11.5' } }) });
  const x = await h.must('accountant', 'finXl', { from: h.today(), to: h.today() }), R = x.arch.filter(r => r.plan === a);
  ok(R.length > 0 && R.every(r => r.doc === 'دکتر اکبر پور'), 'the archive names the surgeon of the session', R.map(r => r.doc));
  const lr = R.filter(r => r.tooth === 'LR6'); ok(R.length === 3 && lr.length === 2 && lr.some(r => r.rs === 'فيل اوليه') && lr.some(r => r.rs === 'جديد' && r.size === '4.5×11.5'), 'the failed fixture and its replacement are two rows', R);
  ok(x.arch.length === x.fixtures.reduce((s, f) => s + f.n, 0), 'as many archive rows as fixtures counted', { arch: x.arch.length, fx: x.fixtures });
  // ---------- re-implant price by reception → the invoice of the day
  const b = await operated('نمونه قیمت کاشت مجدد', s => { Object.assign(s.imp.LR6, { rs: 'redo', ri: 1, rp: '0' }) });
  const inv = () => { const v = h.sql(`select total, lines from fin_inv where plan='${b}' and st='ok'`); return { n: v.length, total: v.reduce((s, y) => s + Number(y.total), 0), redo: v.flatMap(y => JSON.parse(y.lines)).filter(l => l.name === 'کاشت مجدد').map(l => Number(l.qty) * Number(l.price)) } };
  const i0 = inv(); ok(i0.n === 1 && i0.redo.length === 1 && i0.redo[0] === 0, 'surgery day: the re-implant is free on the invoice', i0);
  const redo = (rp, delta) => h.must('staff', 'rcmRedo', { id: b, n: 1, k: 'LR6', rp, delta, by: 'م', sendId: uuid() });
  await redo(3000000, 3000000); let i = inv(); ok(i.n === 1 && i.redo[0] === 3000000 && i.total === i0.total + 3000000, 'reception sets 3,000,000: the invoice of the day carries it', { i0, i });
  await redo(0, -3000000); i = inv(); ok(i.n === 1 && i.redo[0] === 0 && i.total === i0.total, 'back to free: the invoice is as it was', { i0, i });
  // ---------- the second file of a joint payment / credit transfer
  const c = await confirmed('مریم آزمونفر'); h.sql(`update plans set data=json_set(data,'$.h.file','9911','$.h.mobile','09120009911') where id='${c}'`);
  const d = JSON.parse(h.sql(`select data from plans where id='${c}'`)[0].data); d.h.asst = 'آزمونفر'; d.h.file = ''; d.h.mobile = ''; d.h.phone = ''; d.note = '9911 09120009911'; const dj = JSON.stringify(d).replace(/'/g, "''");
  for (let k = 0; k < 65; k++) h.sql(`insert into plans (id, name, data, status, queue) values ('fill-${k}','پرکننده ${k}','${dj}','confirmed','')`);
  const find = async q => (await h.must('staff', 'rcmJoint', { op: 'find', q, ids: [a] })).items.map(y => y.id);
  for (const [q, t] of [['آزمونفر', 'name'], ['۹۹۱۱', 'file number'], ['0009911', 'mobile']]) { const L = await find(q); ok(L.length === 1 && L[0] === c, 'found by ' + t + ' behind 65 newer files that carry the same text elsewhere', L) }
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
