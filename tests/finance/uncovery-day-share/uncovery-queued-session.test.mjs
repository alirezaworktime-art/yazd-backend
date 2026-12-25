// uncovery-queued-session.test.mjs (server): td4 — X: a surgery session that reaches the server after the release but carries the tablet's earlier
// time (the offline queue: a session time up to 7 days back is kept) is recorded by this server (ses.ci), so it is billed in the new shape and its
// uncovery pays the uncovering doctor's share. Fails on the code that told old from new by the session time (the share lost on both days).
// Y: an uncovery-day share recorded, the share table changed, the day billed again / the rebuild button: the share stays as recorded.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 1500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, at) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = at || new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.session.s.ext.sel = []; q.session.st = {}; q.session.ucv = 1; Object.keys(q.session.imp).forEach(k => { q.session.imp[k] = Object.assign({}, q.session.imp[k], { ht: 'cover' }); }); q.planned = T(id); q.actual = T(id); return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const PID = w => h.sql(`select id from fin_payee where name like '%${w}%'`)[0].id;
const lines = id => { const pn = PN(), L = []; for (const v of h.sql(`select day, lines from fin_inv where plan='${id}' and st='ok' order by day, no`)) for (const l of JSON.parse(v.lines || '[]'))
  L.push({ d: v.day, n: l.name || '', q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', sp: pn[l.sp] || '', sh: !!l.shOnly }); return L };
const uncSh = id => lines(id).filter(l => /^(آنکاوری|بستن هیلینگ)/.test(l.n)).reduce((a, l) => a + l.fee, 0);
try {
  const alv = PID('علوی'), sad = PID('صادقی'), U = SV('بستن هیلینگ');
  h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${U.id}','${alv}',200000),('${U.id}','${sad}',250000)`);
  const tf = h.sql(`select v from kv where k='td4from'`)[0].v; console.log('td4from', tf);
  /* X: the session time 2 hours before td4from (a tablet that queued it offline), received now */
  const nX = 'بیمار صف آفلاین', X = await mk(nX), atX = new Date(Date.parse(tf) - 2 * 36e5).toISOString();
  let r = await h.call('surgery', 'surgSave', body(X, nX, atX)); ok(r.ok, 'X: queued session saved', r);
  const sX = JSON.parse(h.sql(`select surg from plans where id='${X}'`)[0].surg).sessions[0]; ok(sX.at < tf, 'X: the stored session time is before td4from', { at: sX.at, tf });
  console.log('X surgery day', J(lines(X).map(l => [l.d, l.n, l.q, l.amt, l.fee, l.p, l.sp])));
  await h.travel(1);
  for (const tk of h.tasks(X).filter(t => t.kind === 'uncover' && !t.done)) {
    await h.must('staff', 'apptSave', { appt: { plan: X, name: nX, phone: '09131234567', day: h.today(), time: '12:00', dur: '30', kind: 'uncover', doc: 'دکتر صادقی', note: '', by: 'منشی', onl: '0' }, aid: '', task: tk.id, sendId: uuid() });
    r = await h.call('staff', 'taskDone', { id: tk.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok, 'X: uncovered by صادقی', r); }
  console.log('X all', J(lines(X).map(l => [l.d, l.n, l.q, l.amt, l.fee, l.p, l.sp, l.sh])));
  const nb = Object.keys(sX.imp).length; ok(uncSh(X) > 0, `X: someone gets the uncovery share of ${nb} bases (expected ${nb} × 250,000 to صادقی or ${nb} × 200,000 to the surgeon; actual ${uncSh(X)})`, h.sql(`select * from unc_rec where plan='${X}'`));
  /* Y: new base, uncovered → share; the share table changes; the uncovery day billed again → recorded share kept */
  await h.travel(1); const nY = 'بیمار جدول سهم', Y = await mk(nY); r = await h.call('surgery', 'surgSave', body(Y, nY)); ok(r.ok, 'Y: surgery', r);
  await h.travel(1); const dY = h.today();
  for (const tk of h.tasks(Y).filter(t => t.kind === 'uncover' && !t.done)) {
    await h.must('staff', 'apptSave', { appt: { plan: Y, name: nY, phone: '09131234567', day: dY, time: '12:00', dur: '30', kind: 'uncover', doc: 'دکتر صادقی', note: '', by: 'منشی', onl: '0' }, aid: '', task: tk.id, sendId: uuid() });
    r = await h.call('staff', 'taskDone', { id: tk.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok, 'Y: uncovered', r); }
  const y0 = uncSh(Y); console.log('Y share', y0);
  h.sql(`update fin_fee set amount=900000 where svc='${U.id}' and payee='${sad}'`);
  const ws = h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic') and name like '%ویزیت%'`)[0]?.id || h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id;
  r = await h.call('accountant', 'finXlWork', { op: 'add', plan: Y, day: dY, svc: ws, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, 'Y: uncovery day billed again', r);
  ok(uncSh(Y) === y0, `Y: share kept after the table change (${y0} expected, ${uncSh(Y)} actual)`, lines(Y).filter(l => /^(آنکاوری|بستن هیلینگ)/.test(l.n)));
  r = await h.call('manager', 'td1Reshare', { op: 'run', by: 'مدیر' }); ok(uncSh(Y) === y0, `Y: share kept after the rebuild button (${y0} expected, ${uncSh(Y)} actual)`, lines(Y).filter(l => /^(آنکاوری|بستن هیلینگ)/.test(l.n)));
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
