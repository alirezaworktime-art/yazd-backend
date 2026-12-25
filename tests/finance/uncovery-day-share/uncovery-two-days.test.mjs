// uncovery-two-days.test.mjs (server): td4 review — an uncovery spread over two days pays one share per base for its whole life. Covered bases;
// day 1 the uncovery appointment uncovers one base; day 2 reception records the rest with all the teeth → the first base keeps its first record
// (day 1, one share), the others get theirs on day 2. Fails on the code that re-recorded a base on a later day (750,000 for two bases).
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
  const alv = PID('علوی'), sad = PID('صادقی'), mp = PID('مرتضی'), U = SV('بستن هیلینگ');
  h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${U.id}','${alv}',200000),('${U.id}','${sad}',250000)`);
  /* A */
  const nA = 'بیمار آنکاوری دو روزه', A = await mk(nA); let r = await h.call('surgery', 'surgSave', body(A, nA)); ok(r.ok, 'A: surgery saved (covered bases)', r);
  const teeth = Object.keys(body(A, nA).session.imp); console.log('teeth', teeth);
  await h.travel(1); const d1 = h.today();
  const tk = h.tasks(A).find(t => t.kind === 'uncover' && !t.done); ok(!!tk, 'A: uncover task', h.tasks(A));
  await h.must('staff', 'apptSave', { appt: { plan: A, name: nA, phone: '09131234567', day: d1, time: '12:00', dur: '30', kind: 'uncover', doc: 'دکتر صادقی', note: '', by: 'منشی', onl: '0' }, aid: '', task: tk.id, sendId: uuid() });
  const aid = h.appts(A).filter(a => a.kind === 'uncover').slice(-1)[0].id;
  r = await h.call('staff', 'apptSet', { aid, st: 'done', unc: [teeth[0]], by: 'منشی' }); ok(r.ok !== false, 'A d1: appointment done, one tooth uncovered', r);
  console.log('unc d1', J(unc(A)), 'tasks', J(h.tasks(A).filter(t => t.kind === 'uncover')));
  const S1 = lines(A).filter(l => l.sh); console.log('A d1 shares', J(S1));
  await h.travel(1); const d2 = h.today();
  const tk2 = h.tasks(A).find(t => t.kind === 'uncover' && !t.done);
  if (tk2) { r = await h.call('staff', 'taskDone', { id: tk2.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok, 'A d2: reception closes the uncovery task «did» (rest of the teeth)', r); }
  else { await h.must('staff', 'apptSave', { appt: { plan: A, name: nA, phone: '09131234567', day: d2, time: '12:00', dur: '30', kind: 'uncover', doc: 'دکتر صادقی', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', sendId: uuid() });
    const aid2 = h.appts(A).filter(a => a.kind === 'uncover').slice(-1)[0].id; r = await h.call('staff', 'apptSet', { aid: aid2, st: 'done', unc: teeth, by: 'منشی' }); console.log('A d2 via second appt', J(r)); }
  console.log('unc d2', J(unc(A)));
  const SA = lines(A).filter(l => l.sh && /^(آنکاوری|بستن هیلینگ)/.test(l.n)); console.log('A all shares', J(SA));
  const qa = SA.reduce((a, l) => a + l.q, 0), fa = SA.reduce((a, l) => a + l.fee, 0);
  ok(qa === teeth.length && fa === teeth.length * 250000, `A: one share per base: expected ${teeth.length} × 250,000 = ${teeth.length * 250000}`, { qty: qa, fee: fa, SA });
  ok(SA.filter(l => l.d === d1).reduce((a, l) => a + l.q, 0) === 1 && SA.filter(l => l.d === d2).reduce((a, l) => a + l.q, 0) === teeth.length - 1, 'A: the first base keeps its day-1 share; day 2 pays only the others', SA);
  const dr = await h.must('manager', 'm1Rep', { op: 'drRep', from: d1, to: d2 }), DA = (dr.rows || []).filter(x => x.plan === A && x.fee); console.log('drRep A', J(DA));
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
