// impacted-teeth-invoice.test.mjs (server): impacted teeth are billed as the surgery day charges them — a canine quadrant for each tooth marked in
// it (two teeth: two units; none marked: one), a wisdom quadrant for one, and a quadrant that has its own tariff in the plan at that tariff (its
// own line), the others at the tariff of the kind — so the invoice equals the recorded surgery cost; a tooth marked for another doctor is his
// unit; a correction that takes a tooth off takes its unit off; a quadrant whose own tariff is typed 0 is charged nothing and has no line. A
// session recorded before (no ses.pl) keeps one unit per quadrant at the tariff of the kind, also after a correction on the day it was recorded.
// Fails on the code that billed every quadrant as one unit at the kind's tariff.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n), M = 1e6;
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const data = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data), surg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const setData = (id, f) => { const d = data(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const setSurg = (id, f) => { const g = surg(id); f(g); h.sql(`update plans set surg='${JSON.stringify(g).replace(/'/g, "''")}' where id='${id}'`); };
/* a confirmed plan with its own rows (mut), surgery part S and prosthesis part P, paid and sent to surgery */
const mk = async (name, mut, S, P) => { const id = await h.add(name); await h.plan(id, name); setData(id, mut);
  const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.record.data.s = data(id).s; mut(q.record.data); q.record.total = S + P; q.record.data.parts = { S, P };
  q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5 + 1000).toISOString(); q.next = 'book'; q.sendId = uuid(); await h.must('consultant', 'queueOpen', { id }); q.record.data._v = h.sql(`select json_extract(data,'$.updatedAt') v from plans where id='${id}'`)[0].v; await h.must('consultant', 'confirm', q);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: S + P, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, mut, sesMut, S, P) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.planned = S + P; q.actual = S + P; q.prs = P; q.pm = 1; mut({ s: q.session.s, pay: {} }); if (sesMut) sesMut(q.session); return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const inv = id => h.sql(`select id, by, net, fees, lines from fin_inv where plan='${id}' and st='ok' order by no`).map(v => Object.assign(v, { L: JSON.parse(v.lines || '[]') }));
const net = id => inv(id).reduce((a, v) => a + Number(v.net), 0), all = id => { const pn = PN(); return inv(id).flatMap(v => v.L).map(l => [l.name, Number(l.qty), Number(l.price), pn[l.payee] || '']) };
const imp = id => all(id).filter(l => l[0] === 'دندان نهفته').map(l => l.slice(1)).sort((a, b) => b[1] - a[1] || b[0] - a[0]), BASE = 31 * M, P0 = 21 * M, IP = { c: '6,000,000', w: '5,000,000' };
/* the plan of the recording: 2 implants + 2 uncovery + an extraction = 31,000,000; add = what the impacted teeth add to the surgery cost */
const run = async (tag, mut, sesMut, add, want) => { const name = 'بیمار ' + tag, m = d => { d.s.ext.price = '1,000,000'; mut(d); }, id = await mk(name, m, BASE + add, P0);
  const r = await h.call('surgery', 'surgSave', body(id, name, mut, sesMut, BASE + add, P0)); ok(r.ok, tag + ': surgery saved', r); const g = surg(id), L = imp(id);
  ok(J(L.map(l => l.slice(0, 2))) === J(want), `${tag}: impacted lines (units, tariff) ${J(want)}`, L);
  ok(net(id) === BASE + add && g.actual - g.prs === BASE + add, `${tag}: invoice ${net(id)} = recorded surgery cost ${BASE + add}`, all(id)); return id };
try {
  const B = await run('پایه', () => { }, null, 0, []), surgeon = all(B)[0][3];
  await run('نیش دو دندان', d => { d.s.surg.isel = ['c:UR', 'cn:UR3', 'cn:UR4']; d.s.surg.ip = IP; }, null, 12 * M, [[2, 6 * M]]);
  await run('نیش یک دندان', d => { d.s.surg.isel = ['c:UR', 'cn:UR3']; d.s.surg.ip = IP; }, null, 6 * M, [[1, 6 * M]]);
  await run('نیش بدون شماره', d => { d.s.surg.isel = ['c:UR', 'c:LL']; d.s.surg.ip = IP; }, null, 12 * M, [[2, 6 * M]]);
  await run('عقل', d => { d.s.surg.isel = ['w:UR', 'w:LL']; d.s.surg.ip = IP; }, null, 10 * M, [[2, 5 * M]]);
  /* a quadrant with its own tariff: its own line; the other quadrants at the tariff of the kind */
  await run('عقل قیمت ربع', d => { d.s.surg.isel = ['w:UR', 'w:LL']; d.s.surg.ip = Object.assign({ 'w@UR': '9,000,000' }, IP); }, null, 14 * M, [[1, 9 * M], [1, 5 * M]]);
  await run('نیش قیمت ربع', d => { d.s.surg.isel = ['c:UR', 'cn:UR3', 'cn:UR4', 'c:UL', 'cn:UL3', 'w:LL']; d.s.surg.ip = Object.assign({ 'c@UR': '7,000,000' }, IP); }, null, 14 * M + 6 * M + 5 * M, [[2, 7 * M], [1, 6 * M], [1, 5 * M]]);
  /* a quadrant whose own tariff is typed 0: the patient is charged nothing for it, so it has no line (not the list price of the service) */
  await run('عقل ربع صفر', d => { d.s.surg.isel = ['w:UR', 'w:LL']; d.s.surg.ip = Object.assign({ 'w@LL': '0' }, IP); }, null, 5 * M, [[1, 5 * M]]);
  await run('نیش ربع صفر', d => { d.s.surg.isel = ['c:UR', 'cn:UR3', 'cn:UR4', 'c:UL']; d.s.surg.ip = Object.assign({ 'c@UR': '۰' }, IP); }, null, 6 * M, [[1, 6 * M]]);
  /* a canine tooth marked for another doctor is that doctor's unit */
  { const other = h.sql(`select name from fin_payee where active=1 and kind='doctor'`).map(x => x.name).find(n => n !== surgeon);
    const id = await run('نیش دو پزشک', d => { d.s.surg.isel = ['c:UR', 'cn:UR3', 'cn:UR4']; d.s.surg.ip = IP; }, ses => { ses.st = Object.assign({}, ses.st, { surg: { 'cn:UR4': other } }); }, 12 * M, [[1, 6 * M], [1, 6 * M]]), L = imp(id);
    ok(!!other && L.some(l => l[2] === surgeon) && L.some(l => l[2] === other), 'the tooth marked for another doctor is his unit, the other tooth the surgeon\'s', L);
    /* the manager takes that tooth off: its unit goes */
    const g = surg(id), ses = JSON.parse(JSON.stringify(g.sessions[0])); ses.s.surg.isel = ['c:UR', 'cn:UR3']; ses.st = Object.assign({}, ses.st, { surg: {} });
    const r = await h.call('manager', 'surgFix', { id, n: 1, session: ses, actual: g.actual - 6 * M, by: 'مدیر', sendId: uuid() }); ok(r.ok, 'the manager takes one canine tooth off', r);
    ok(J(imp(id).map(l => l.slice(0, 2))) === J([[1, 6 * M]]) && imp(id)[0][2] === surgeon && net(id) === BASE + 6 * M, 'after the correction: one unit, the surgeon\'s; invoice = the corrected surgery cost', { L: imp(id), net: net(id) }); }
  /* a session recorded before the rule keeps one unit per quadrant at the tariff of the kind */
  { const tag = 'جلسه‌ی قدیمی', name = 'بیمار ' + tag, mut = d => { d.s.ext.price = '1,000,000'; d.s.surg.isel = ['c:UR', 'cn:UR3', 'cn:UR4', 'w:LL']; d.s.surg.ip = Object.assign({ 'w@LL': '9,000,000' }, IP); }, id = await mk(name, mut, BASE + 21 * M, P0);
    let r = await h.call('surgery', 'surgSave', body(id, name, mut, null, BASE + 21 * M, P0)); ok(r.ok, tag + ': surgery saved', r);
    /* the day as the earlier code recorded it: the session without the mark, its invoice built from it */
    setSurg(id, g => g.sessions.forEach(s => delete s.pl)); r = await h.call('manager', 'td1Reshare', { op: 'run', by: 'مدیر' }); ok(r.ok, tag + ': the unmarked day billed as before', r);
    const L1 = imp(id); ok(J(L1.map(l => l.slice(0, 2))) === J([[1, 6 * M], [1, 5 * M]]), tag + ': one canine unit and one wisdom unit at the tariffs of the kinds, as such a day was billed before', L1);
    const ws = h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic') and name like '%ویزیت%'`)[0]?.id || h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id;
    r = await h.call('accountant', 'finXlWork', { op: 'add', plan: id, day: h.today(), svc: ws, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, tag + ': the old day billed again (a day work added)', r);
    ok(J(imp(id)) === J(L1), tag + ': the impacted lines stay', { before: L1, after: imp(id) });
    r = await h.call('manager', 'td1Reshare', { op: 'dry', by: 'مدیر' }); ok(r.ok && r.change === 0, tag + ': the rebuild\'s dry run counts no change', r);
    /* the surgery login corrects that session on the same day (its note only): it stays without the mark and its invoice keeps its lines */
    const L2 = all(id), n2 = net(id); r = await h.call('surgery', 'surgEdit', Object.assign(body(id, name, mut, ses => { ses.note = 'اصلاح یادداشت'; }, BASE + 21 * M, P0), { n: 1 })); ok(r.ok, tag + ': corrected on the same day', r);
    ok(surg(id).sessions[0].pl === undefined && J(all(id)) === J(L2) && net(id) === n2, tag + ': after the same-day correction the session is still unmarked and the invoice is the same', { pl: surg(id).sessions[0].pl, before: L2, after: all(id), net: [n2, net(id)] }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
