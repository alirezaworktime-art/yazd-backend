// uncovery-reimplant-lives.test.mjs (server): td4 review — a base uncovered on d1, re-implanted on d2, uncovered again on d3: d1 keeps its shares when
// rebuilt later (each life has its own uncovery-share record), d3 pays the re-implanted base once (half service). Fails on the code that kept one
// record per tooth (d1 lost the first life's 250,000).
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 1200) => JSON.stringify(x).slice(0, n);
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
  L.push({ d: v.day, n: l.name || '', q: Number(l.qty), fee: Number(l.fee) || 0, p: pn[l.payee] || '', sp: pn[l.sp] || '', sh: !!l.shOnly, why: l.why || '' }); return L };
const unc = id => (JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}').unc) || {};
const esc = s => s.replace(/'/g, "''");
const uncAppt = async (id, nm, day, teeth) => { await h.must('staff', 'apptSave', { appt: { plan: id, name: nm, phone: '09131234567', day, time: '12:00', dur: '30', kind: 'uncover', doc: 'دکتر صادقی', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', sendId: uuid() });
  const aid = h.appts(id).filter(a => a.kind === 'uncover').slice(-1)[0].id; return h.call('staff', 'apptSet', { aid, st: 'done', unc: teeth, by: 'منشی' }); };
try {
  const sad = PID('صادقی'), U = SV('بستن هیلینگ'); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${U.id}','${sad}',250000)`);
  const nm = 'بیمار کاشت مجدد بعد از آنکاوری', A = await mk(nm); const b0 = body(A, nm); let r = await h.call('surgery', 'surgSave', b0); ok(r.ok, 'surgery d0', r);
  const teeth = Object.keys(b0.session.imp); await h.call('staff', 'discharge', { id: A, by: 'منشی' });
  await h.travel(1); const d1 = h.today(); r = await uncAppt(A, nm, d1, teeth); ok(r.ok !== false, 'd1: all bases uncovered by صادقی', r);
  const S1 = lines(A, d1).filter(l => l.sh); console.log('d1 shares', J(S1)); ok(S1.reduce((a, l) => a + l.fee, 0) === teeth.length * 250000, 'd1: ' + teeth.length + ' × 250,000', S1);
  await h.travel(1); const d2 = h.today();
  { const sg = JSON.parse(h.sql(`select surg from plans where id='${A}'`)[0].surg), s1 = sg.sessions[0], k = teeth[0];
    const s2 = { at: new Date(Date.now() + h.off() * 864e5).toISOString(), n: 2, rh: 1, ci: 1 /* recorded by this server */, imp: { [k]: Object.assign({}, s1.imp[k], { rs: 'redo', ri: 1, rp: 0, ht: 'cover' }) }, s: {}, st: {} };
    sg.sessions.push(s2); h.sql(`update plans set surg='${esc(JSON.stringify(sg))}' where id='${A}'`); console.log('d2: re-implant session injected for', k); }
  const SVA = (Object.values(h.sql(`select id from fin_svc where name='بستن هیلینگ · کاشت مجدد'`))[0] || {}).id; if (SVA) h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${SVA}','${sad}',125000)`); console.log('half svc', SVA);
  await h.travel(1); const d3 = h.today(); r = await uncAppt(A, nm, d3, [teeth[0]]); ok(r.ok !== false, 'd3: the re-implanted base uncovered', r);
  console.log('unc', J(unc(A)));
  const S3 = lines(A, d3).filter(l => l.sh); console.log('d3 shares', J(S3)); ok(S3.length === 1 && S3[0].q === 1, 'd3: one share line for the re-implanted base', S3);
  /* d1 rebuilt by any later edit of that day */
  const ws = h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id;
  r = await h.call('accountant', 'finXlWork', { op: 'add', plan: A, day: d1, svc: ws, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, 'd1 rebuilt (accountant adds a day work)', r);
  const S1b = lines(A, d1).filter(l => l.sh); console.log('d1 shares after', J(S1b));
  ok(S1b.reduce((a, l) => a + l.fee, 0) === teeth.length * 250000, 'd1 keeps its recorded uncovery shares (' + teeth.length * 250000 + ')', S1b);
  const dr = await h.must('manager', 'm1Rep', { op: 'drRep', from: d1, to: d3 }); console.log('drRep', J((dr.rows || []).filter(x => x.plan === A && x.fee)));
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
