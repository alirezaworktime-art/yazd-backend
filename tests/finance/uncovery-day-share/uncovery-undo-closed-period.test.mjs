// uncovery-undo-closed-period.test.mjs (server): the undo of an uncovering whose day is in a closed accounting period is refused — from the work list
// (taskDone) and from the patient's history (evUndo) — and nothing changes: the closed invoice keeps the doctor's share, so the same bases must not be
// closed and paid a second time. With the period open the undo works as before: the share goes with it and closing again pays it once. Fails on the
// code that took the share records away and left the closed invoice (the share was paid twice).
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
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
const lines = (id, day) => { const pn = PN(), L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'${day ? ` and day='${day}'` : ''}`)) for (const l of JSON.parse(v.lines || '[]'))
  L.push({ n: l.name || '', q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', sp: pn[l.sp] || '', sh: !!l.shOnly }); return L };
const uncover = async (id, doc) => { for (const tk of h.tasks(id).filter(t => t.kind === 'uncover' && !t.done)) {
  if (doc) await h.must('staff', 'apptSave', { appt: { plan: id, name: 'x', phone: '09131234567', day: h.today(), time: '12:00', dur: '30', kind: 'uncover', doc, note: '', by: 'منشی', onl: '0' }, aid: '', task: tk.id, sendId: uuid() });
  const r = await h.call('staff', 'taskDone', { id: tk.id, how: 'did', note: '', by: 'منشی' }); if (!r.ok) return r; } return { ok: true } };
const unc = id => (JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}').unc) || {};
const shares = id => lines(id).filter(l => l.sh).reduce((a, l) => a + l.fee, 0), recs = id => h.sql(`select tooth, day from unc_rec where plan='${id}' order by tooth`), lock = day => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: day } });
const task = id => h.tasks(id).filter(t => t.kind === 'uncover');
try {
  const alv = PID('علوی'), U = SV('بستن هیلینگ'), S = 2 * 200000; h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${U.id}','${alv}',200000)`);
  const A = await mk('بیمار فهرست کار'), B = await mk('بیمار نوبت'); for (const [id, nm] of [[A, 'بیمار فهرست کار'], [B, 'بیمار نوبت']]) { const r = await h.call('surgery', 'surgSave', body(id, nm)); ok(r.ok, nm + ': surgery saved, both bases covered', r); }
  await h.travel(1); const d1 = h.today(); let r = await uncover(A, ''); ok(r.ok && shares(A) === S && recs(A).length === 2, 'A: closed from the work list: two shares of 200,000', { r, s: shares(A), R: recs(A) });
  /* open period: undone and closed again → paid once */
  const tk = task(A).find(t => Number(t.done)); r = await h.call('staff', 'taskDone', { id: tk.id, undo: 1, by: 'منشی' }); ok(r.ok && shares(A) === 0 && recs(A).length === 0, 'A, open period: undone, the shares go', { r, s: shares(A) });
  r = await uncover(A, ''); ok(r.ok && shares(A) === S, 'A: closed again: two shares, not four', shares(A));
  /* B through its appointment */
  { const t = task(B).find(t => !Number(t.done)); r = await h.must('staff', 'apptSave', { appt: { plan: B, name: 'x', phone: '09131234567', day: d1, time: '12:00', dur: '30', kind: 'uncover', doc: 'دکتر علوی کیا', note: '', by: 'منشی', onl: '0' }, aid: '', task: t.id, sendId: uuid() });
    const a = h.sql(`select id from appts where plan='${B}' and kind='uncover' and st='set' order by rowid desc limit 1`)[0]; r = await h.call('staff', 'apptSet', { aid: a.id, st: 'done', unc: Object.keys(REC.surgSave[0].req.session.imp), by: 'منشی' }); ok(r.ok && shares(B) === S, 'B: its appointment is done: two shares', { r, s: shares(B) }); }
  await lock(d1); const inv0 = J(h.sql(`select id, st, lines from fin_inv where plan in ('${A}','${B}') order by id`), 1e6);
  const e = h.sql(`select id from events where plan='${B}' and kind='apptSet' and undone=0 order by at desc, rowid desc limit 1`)[0]; r = await h.call('staff', 'evUndo', { eid: e.id, by: 'منشی' });
  ok(!r.ok && /دوره‌ی بسته/.test(r.error || '') && recs(B).length === 2 && shares(B) === S, 'B, closed period: the undo from the history is refused, records and share stay', { r, R: recs(B) });
  await h.travel(1); const tk2 = task(A).find(t => Number(t.done) && t.id === tk.id) || task(A).find(t => Number(t.done)); r = await h.call('staff', 'taskDone', { id: tk2.id, undo: 1, by: 'منشی' });
  ok(!r.ok && /دوره‌ی بسته/.test(r.error || '') && recs(A).length === 2 && Number(task(A).find(t => t.id === tk2.id).done) === 1, 'A, closed period: the undo from the work list is refused, the task stays done', { r, R: recs(A) });
  await uncover(A, ''); await uncover(B, ''); ok(shares(A) === S && shares(B) === S, 'closing the healings again pays nothing more: 400,000 each', [shares(A), shares(B)]);
  ok(J(h.sql(`select id, st, lines from fin_inv where plan in ('${A}','${B}') order by id`), 1e6) === inv0, 'the invoices are as they were');
  await lock(''); r = await h.call('staff', 'taskDone', { id: tk2.id, undo: 1, by: 'منشی' }); ok(r.ok && shares(A) === 0, 'A: the period is opened again: undone, the shares go', { r, s: shares(A) });
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
