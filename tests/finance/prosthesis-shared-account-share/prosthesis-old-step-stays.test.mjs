// prosthesis-old-step-stays.test.mjs (server): td4 (owner: «مرحله‌ی ب را سبک کن» — past invoices stay as billed, the new rules only for work recorded
// after the release) — a prosthesis step of the shared doctor account recorded before the release (kv td4from; every step carries the server's time)
// keeps the payee it was billed with (not the clinic, no share line of the file's prosthesis doctor); its day billed again changes nothing, adds no
// warning, and the rebuild's dry run counts no change. A step recorded after the release pays the file's prosthesis doctor. Fails on the code that
// gave every step of the shared account to the prosthesis doctor.
import { start, uuid, REC, PW } from '../../harness/audit/A.mjs';
import { spawn } from 'node:child_process'; import path from 'node:path';
const W = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const PID = w => h.sql(`select id from fin_payee where name like '%${w}%'`)[0].id;
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const lines = (id, day) => { const pn = PN(), L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok' and day='${day}'`)) for (const l of JSON.parse(v.lines || '[]'))
  L.push({ n: l.name || '', q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', sp: pn[l.sp] || '' }); return L };
const journey = async (name, by, hand) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'w-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: uuid() });
  await h.must('staff', 'toSurgery', { id, by: 'منشی' });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  await h.call('staff', 'discharge', { id, by: 'منشی' }); await h.must('surgery', 'prosMap', { id, map: { LR6: 'a', UR6: 'a' }, note: '', by: 'پزشک' });
  if (hand) await h.must('surgery', 'prosAct', { op: 'doc', id, doc: hand, note: 'واگذاری آزمایشی', by: 'مدیر' });
  return id };
const impr = async (id, by) => { await h.appt(id, 'x', 'impr', h.today(), '', '11:' + (10 + Math.floor(Math.random() * 49))); const aid = h.appts(id).slice(-1)[0].id;
  return h.must('surgery', 'prosSess', { id, aid, work: 'impr', result: '', note: '', by, ty: 'impr', pt: { LR6: 'a', UR6: 'a' }, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, sendId: uuid() }); };
const inv = (id, day) => h.sql(`select wkw, lines from fin_inv where plan='${id}' and st='ok' and day='${day}' and by='خودکار'`)[0] || {};
try {
  const mp = PID('مرتضی'), I = SV('قالبگیری پایه');
  h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${I.id}','${mp}',300000)`);
  const tf = h.sql(`select v from kv where k='td4from'`)[0].v;
  const A = await journey('بیمار پروتز قبل از انتشار', 'پزشک'); await h.travel(1); const d1 = h.today();
  /* the old step: recorded while the release was still ahead (td4from later than it) */
  h.sql(`update kv set v='9999-12-31' where k='td4from'`); await impr(A, 'پزشک');
  const st = JSON.parse(h.sql(`select pros from plans where id='${A}'`)[0].pros).sess.slice(-1)[0]; h.sql(`update kv set v='${new Date(Date.parse(st.at) + 1000).toISOString()}' where k='td4from'`);
  const L1 = lines(A, d1).filter(l => l.n === 'قالبگیری پایه'); console.log('old step', J(L1));
  ok(L1.length === 1 && L1[0].p !== 'کلینیک' && !/مرتضی/.test(L1[0].p) && !L1[0].sp, 'old step: billed as before — the plan doctor, never the file\'s prosthesis doctor (that rule is for steps after the release)', L1);
  const ws = h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic') and name like '%ویزیت%'`)[0]?.id || h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id;
  let r = await h.call('accountant', 'finXlWork', { op: 'add', plan: A, day: d1, svc: ws, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, 'old day billed again (a day work added)', r);
  ok(J(lines(A, d1).filter(l => l.n === 'قالبگیری پایه')) === J(L1), 'old step: its line unchanged', lines(A, d1));
  ok(!inv(A, d1).wkw, 'old step: no new warning', inv(A, d1).wkw);
  const dry = await h.call('manager', 'td1Reshare', { op: 'dry', by: 'مدیر' }); ok(dry.ok && dry.change === 0, 'the rebuild\'s dry run counts no change', dry);
  /* a new step, after the release */
  await h.travel(1); const d2 = h.today(); await impr(A, 'پزشک');
  const L2 = lines(A, d2).filter(l => l.n === 'قالبگیری پایه'); console.log('new step', J(L2));
  ok(L2.length === 1 && L2[0].p === 'کلینیک' && /مرتضی/.test(L2[0].sp) && L2[0].fee === 600000, 'new step: the file\'s prosthesis doctor (مرتضی پور) 2 × 300,000', L2);
  h.sql(`update kv set v='${tf}' where k='td4from'`);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
try { h.stop(); } catch (e) { }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
