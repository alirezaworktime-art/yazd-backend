// prosthesis-doctor-on-the-day.test.mjs (server): td4 review — a prosthesis step of the shared doctor account pays the prosthesis doctor in force on
// that session's date (pr.pdocs); a later hand-over of the file never moves an earlier day's share (with or without its recorded amount) when that day
// is rebuilt. Fails on the code that read the file's current prosthesis doctor.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n);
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
const lines = (id, day) => { const pn = PN(), L = []; for (const v of h.sql(`select day, lines from fin_inv where plan='${id}' and st='ok'${day ? ` and day='${day}'` : ''}`)) for (const l of JSON.parse(v.lines || '[]'))
  L.push({ d: v.day, n: l.name || '', q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', sp: pn[l.sp] || '', sh: !!l.shOnly }); return L };
const unc = id => (JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}').unc) || {};
try {
  const sad = PID('صادقی'), mp = PID('مرتضی'); let r;
  const I = SV('قالبگیری پایه'); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${I.id}','${mp}',300000),('${I.id}','${sad}',350000)`);
  const nC = 'بیمار پروتز تغییر پزشک', C = await mk(nC); const qC = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(C)); delete qC.action; qC.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); qC.sendId = uuid(); qC.finish = true; await h.must('surgery', 'surgSave', qC);
  await h.call('staff', 'discharge', { id: C, by: 'منشی' }); await h.must('surgery', 'prosMap', { id: C, map: { LR6: 'a', UR6: 'a' }, note: '', by: 'پزشک' });
  await h.must('surgery', 'prosAct', { op: 'doc', id: C, doc: 'دکتر صادقی', note: 'واگذاری', by: 'مدیر' });
  await h.travel(1); const c1 = h.today();
  await h.appt(C, 'x', 'impr', c1, '', '11:20'); let ca = h.appts(C).slice(-1)[0].id;
  await h.must('surgery', 'prosSess', { id: C, aid: ca, work: 'impr', result: '', note: '', by: 'پزشک', ty: 'impr', pt: { LR6: 'a', UR6: 'a' }, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, sendId: uuid() });
  const L1 = lines(C, c1).filter(l => l.n === 'قالبگیری پایه'); ok(L1.length === 1 && /صادقی/.test(L1[0].sp) && L1[0].fee === 700000, 'C c1: shared account, file with صادقی → 2 × 350,000 to صادقی', L1);
  r = await h.call('surgery', 'prosAct', { op: 'doc', id: C, doc: 'د. مرتضی پور', note: 'واگذاری دوم', by: 'مدیر' }); ok(r.ok !== false, 'C: file handed to مرتضی پور', r);
  await h.travel(1);
  /* the accountant adds a day work to c1 (any non-clinic service) → xlAuto(c1) runs again */
  const ws = h.sql(`select id, name from fin_svc where active=1 and (rule is null or rule<>'clinic') and name like '%ویزیت%'`)[0] || h.sql(`select id, name from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0];
  r = await h.call('accountant', 'finXlWork', { op: 'add', plan: C, day: c1, svc: ws.id, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, 'C: accountant adds a day work to c1 (' + ws.name + ')', r);
  const L2 = lines(C, c1).filter(l => l.n === 'قالبگیری پایه'); console.log('C c1 after', J(L2));
  ok(L2.length === 1 && /صادقی/.test(L2[0].sp) && L2[0].fee === 700000, 'C: c1 impression share stays صادقی 700,000 (he did it that day)', L2);
  /* the session's doctor corrected to مرتضی پور (personal) → the recorded unit's share is his, never صادقی's 700,000 at his name */
  const pr = JSON.parse(h.sql(`select pros from plans where id='${C}'`)[0].pros); pr.sess.forEach(z => { if (z.ty === 'impr') z.by = 'د. مرتضی پور'; });
  h.sql(`update plans set pros='${JSON.stringify(pr).replace(/'/g, "''")}' where id='${C}'`);
  r = await h.call('accountant', 'finXlWork', { op: 'add', plan: C, day: c1, svc: ws.id, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, 'C: c1 rebuilt again', r);
  const L3 = lines(C, c1).filter(l => l.n === 'قالبگیری پایه'); ok(L3.length === 1 && /مرتضی/.test(L3[0].sp) && L3[0].fee === 600000 && L3[0].amt === L2[0].amt, 'C: corrected to مرتضی پور → his share 2 × 300,000, amount unchanged', L3);
  const u = h.sql(`select sp, fee from wk_unit where plan='${C}' and day='${c1}' and svc='${I.id}'`); ok(u.length === 2 && u.every(x => x.sp === mp && Number(x.fee) === 300000), 'C: the units record مرتضی پور and his share', u);
  const dr2 = await h.must('manager', 'm1Rep', { op: 'drRep', from: c1, to: c1 }); console.log('drRep C', J((dr2.rows || []).filter(x => x.plan === C && x.fee)));
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
