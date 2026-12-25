// healing-deposit.test.mjs (server): td1 #16 — healing deposit of «فقط پایه ایمپلنت» patients: the surgery day count (ses.hl), the accounting line «هیلینگ امانی»
// at the plan tariff, «عودت هیلینگ» (hlReturn): count limits, the file's cost falls, an open refund for what was paid. Run: WORKER=<bundle> node healing-deposit.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 400) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const name = 'بیمار هیلینگ امانی', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
{ const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.h = d.h || {}; d.h.iOnly = 1; d.s.imp = d.s.imp || {}; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' });
  h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); }
const T0 = Number(h.sql(`select total from plans where id='${id}'`)[0].total);
await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T0 + 3000000, by: 'م', note: '' }, sendId: uuid() });
await h.must('staff', 'toSurgery', { id });
const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
q.session.hl = '۳'; q.planned = T0; q.actual = T0 + 3000000;
let r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'surgery saved with 3 healings', r);
const sg = () => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg);
ok(sg().sessions.slice(-1)[0].hl === 3, 'the session keeps a clean count (Persian digits → 3)', sg().sessions.slice(-1)[0].hl);
const sv = Object.fromEntries(h.sql('select id, name from fin_svc').map(x => [x.id, x.name]));
const hl = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) if ((sv[l.svc] || l.name) === 'هیلینگ امانی') hl.push(l);
ok(hl.length === 1 && Number(hl[0].qty) === 3 && Number(hl[0].price) === 1000000, 'accounting: «هیلینگ امانی» × 3 at the plan tariff', hl);
const bal = async () => (await h.must('consultant', 'get', { id })).bal || {};
const b0 = await bal(); ok(b0.rest === 0 && !b0.credit, 'paid in full: nothing owed', b0);
let i = await h.must('staff', 'hlReturn', { id, op: 'info' }); ok(i.n === 3 && i.out === 3 && i.p === 1000000, 'info: 3 closed, 3 out', i);
r = await h.call('lab', 'hlReturn', { id, n: 1, sendId: uuid() }); ok(!r.ok, 'the lab cannot record a return', r);
r = await h.call('staff', 'hlReturn', { id, n: 4, sendId: uuid() }); ok(!r.ok, 'more than the healings out is refused', r);
r = await h.must('staff', 'hlReturn', { id, n: 2, by: 'پذیرش', sendId: uuid() }); ok(r.amount === 2000000 && r.refund === 2000000 && r.out === 1, 'return 2: 2,000,000 off, an open refund of it', r);
const rf = h.sql(`select amount, st, note from refunds where plan='${id}'`); ok(rf.length === 1 && Number(rf[0].amount) === 2000000 && rf[0].st === 'open', 'one open refund', rf);
const b1 = await bal(); ok(b1.total === b0.total - 2000000 && b1.rest + (b1.credit || 0) * 0 === b1.rest && !(b1.rest > 0), 'the file total fell by 2,000,000; nothing owed', { b0, b1 });
{ const g = await h.must('staff', 'get', { id }), b = g.bal || {}; ok(b.rfOpen === 2000000 && b.paid - b.total === 2000000 && !((g.owe || {}).d > 0), 'the file sends the open refund the header shows as «بستانکار»', { b, owe: g.owe }); }
i = await h.must('staff', 'hlReturn', { id, op: 'info' }); ok(i.ret === 2 && i.out === 1, 'info: 2 returned, 1 out', i);
r = await h.call('staff', 'hlReturn', { id, n: 2, sendId: uuid() }); ok(!r.ok, 'only the one left can be returned', r);
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
