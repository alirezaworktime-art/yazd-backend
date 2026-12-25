// uncovery-release-time.test.mjs (server): td4 (owner, no rebuild of the past) — the release time (kv td4from) is set by the server at its first start,
// so a base placed on the release day after the release gets its uncovery share on the uncovery day (its surgery was billed in the new shape, without
// that share). Fails on the code that set td4from lazily, at the first uncovery, to the next day: such a base lost its share.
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
  const kv = h.sql(`select v, t from kv where k='td4from'`)[0]; console.log('td4from', J(kv));
  ok(kv && Number(kv.t) > 0 && /^\d{4}-\d{2}-\d{2}T/.test(kv.v) && kv.v <= new Date().toISOString(), 'the server set the release time at its first start', kv);
  const alv = PID('علوی'), sad = PID('صادقی'), U = SV('بستن هیلینگ');
  h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${U.id}','${alv}',200000),('${U.id}','${sad}',250000)`);
  const nA = 'بیمار آنکاوری روز انتشار', A = await mk(nA); const q = body(A, nA); let r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'A: surgery saved on the release day', r);
  const teeth = Object.keys(q.session.imp), d0 = h.today();
  ok(!lines(A, d0).some(l => /^(آنکاوری|بستن هیلینگ)/.test(l.n) && l.fee > 0), 'A: the surgery day (new shape) pays no uncovery share', lines(A, d0));
  await h.travel(1); const d1 = h.today();
  const tk = h.tasks(A).find(t => t.kind === 'uncover' && !t.done); ok(!!tk, 'A: uncover task', h.tasks(A));
  await h.must('staff', 'apptSave', { appt: { plan: A, name: nA, phone: '09131234567', day: d1, time: '12:00', dur: '30', kind: 'uncover', doc: 'دکتر صادقی', note: '', by: 'منشی', onl: '0' }, aid: '', task: tk.id, sendId: uuid() });
  const aid = h.appts(A).filter(a => a.kind === 'uncover').slice(-1)[0].id;
  r = await h.call('staff', 'apptSet', { aid, st: 'done', unc: teeth, by: 'منشی' }); ok(r.ok !== false, 'A: uncovery appointment done', r);
  const SA = lines(A, d1).filter(l => l.sh && /^(آنکاوری|بستن هیلینگ)/.test(l.n)), fa = SA.reduce((a, l) => a + l.fee, 0); console.log('A shares', J(SA));
  ok(fa === teeth.length * 250000 && SA.every(l => /صادقی/.test(l.sp)), `A: the uncovering doctor's share on the uncovery day: ${teeth.length} × 250,000`, SA);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
