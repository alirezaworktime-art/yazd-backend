// uncovery-repeat-tooth.test.mjs (server): td4 — a tooth recorded in a session from before the release (no ses.ci; its surgery day paid the uncovery
// share) and recorded again, same day, in a session of this server (ses.ci) without a re-implant is still in its first life: the later session is not
// billed for it (dropRepeatedWorks) and its uncovery pays no second share. A life starts only where the tooth is placed (its first session) or re-implanted.
// Fails on the code that started a life at every session recording the tooth (200,000 more to the surgeon).
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 1500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.session.s.ext.sel = []; q.session.st = {}; Object.keys(q.session.imp).forEach(k => { q.session.imp[k] = Object.assign({}, q.session.imp[k], { ht: 'cover' }); }); q.planned = T(id); q.actual = T(id); return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const PID = w => h.sql(`select id from fin_payee where name like '%${w}%'`)[0].id;
const inv = id => h.sql(`select id, day, by, total, fees, lines from fin_inv where plan='${id}' and st='ok' order by no`);
const lines = id => { const pn = PN(), L = []; for (const v of inv(id)) for (const l of JSON.parse(v.lines || '[]'))
  L.push({ d: v.day, by: v.by, n: l.name || '', q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, why: l.why || '', p: pn[l.payee] || '', sp: pn[l.sp] || '', sh: !!l.shOnly }); return L };
try {
  const alv = PID('علوی'), U = SV('آنکاوری'); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${U.id}','${alv}',200000)`);
  const nm = 'بیمار دندان تکراری', id = await mk(nm), q = body(id, nm); q.finish = false; q.session.last = 0; q.last = 0;
  let r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'session 1 (LR6, UR6)', r);
  { const sg = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg); delete sg.sessions[0].ci; h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${id}'`); } /* recorded before the release */
  const q2 = body(id, nm), im = q2.session.imp, k0 = Object.keys(im)[0]; q2.session.s.imp.sel = ['LR6', 'UL6']; q2.session.imp = { LR6: Object.assign({}, im[k0]), UL6: Object.assign({}, im[k0]) };
  await h.call('staff', 'toSurgery', { id }); q2.planned = T(id); q2.actual = T(id); r = await h.call('surgery', 'surgSave', q2); ok(r.ok, 'session 2 the same day (LR6 again, UL6), by this server', r);
  ok(JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).sessions[1].ci === 1, 'session 2 carries the mark');
  await h.travel(2); const d = h.today();
  for (const tk of h.tasks(id).filter(t => t.kind === 'uncover' && !t.done)) { r = await h.call('staff', 'taskDone', { id: tk.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok, 'uncovered ' + tk.info, r); }
  const R = h.sql(`select tooth from unc_rec where plan='${id}'`).map(x => x.tooth); console.log('unc_rec', J(R));
  ok(JSON.stringify(R) === '["UL6"]', 'uncovery record only for UL6, the new tooth of session 2 (it is in the task since 2026-12-22); none for the teeth of the old session (LR6 recorded again is still that life)', R);
  const sh = lines(id).filter(l => l.d === d && l.sh && /^آنکاوری/.test(l.n)); ok(sh.reduce((a, l) => a + l.fee, 0) === 200000 && sh.reduce((a, l) => a + l.q, 0) === 1, 'one uncovery share on the uncovery day, for UL6; no second one for the old teeth (actual ' + sh.reduce((a, l) => a + l.fee, 0) + ')', sh);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
