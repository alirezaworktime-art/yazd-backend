// impacted-teeth-corrections.test.mjs (server): a correction that moves an impacted tooth to a quadrant (or a kind) of another tariff is billed at
// that tariff — a unit recorded at the quadrant's own tariff is never the price of a tooth elsewhere, and back — by the surgery login on the same day
// and by the manager later; a correction that leaves the tooth where it is keeps its recorded amount. Two canines of one quadrant done in two
// sessions of one day are two teeth: both are billed and no warning calls them a repeat; the same canine in both sessions is one tooth (billed once,
// with the warning), and so is a quadrant recorded without its tooth. Fails on the code that compared the works without their tariff.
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
const T0 = d => { d.s.ext.price = '1,000,000'; d.s.surg.ip = { c: '6,000,000', w: '5,000,000', 'c@UR': '9,000,000', 'w@LL': '8,000,000' }; }, isel = (...k) => d => { T0(d); d.s.surg.isel = k; };
const L2 = id => imp(id).map(l => l.slice(0, 2));
try {
  for (const how of ['surgEdit', 'surgFix']) for (const [tag, a, b, A0, B0, want] of [['own canine quadrant → another quadrant', ['c:UR'], ['c:UL'], 9, 6, [[1, 6 * M]]], ['canine → the quadrant with its own tariff', ['c:UL', 'cn:UL3'], ['c:UR', 'cn:UR3'], 6, 9, [[1, 9 * M]]],
    ['own wisdom quadrant → another quadrant', ['w:LL'], ['w:LR'], 8, 5, [[1, 5 * M]]], ['canine → wisdom', ['c:UL'], ['w:LR'], 6, 5, [[1, 5 * M]]], ['the same quadrant', ['c:UR', 'cn:UR3'], ['c:UR', 'cn:UR3'], 9, 9, [[1, 9 * M]]]]) {
    const t = tag + ' (' + how + ')', name = 'بیمار ' + (how + tag.length + a.join('')), id = await mk(name, isel(...a), BASE + A0 * M, P0); let r = await h.call('surgery', 'surgSave', body(id, name, isel(...a), null, BASE + A0 * M, P0)); ok(r.ok && net(id) === BASE + A0 * M, t + ': recorded and billed', { r, net: net(id) });
    if (how === 'surgEdit') r = await h.call('surgery', 'surgEdit', Object.assign(body(id, name, isel(...b), null, BASE + B0 * M, P0), { n: 1 }));
    else { await h.travel(1); const g = surg(id), ses = JSON.parse(JSON.stringify(g.sessions[0])); ses.s.surg.isel = b; r = await h.call('manager', 'surgFix', { id, n: 1, session: ses, actual: g.actual + (B0 - A0) * M, by: 'مدیر', sendId: uuid() }); }
    ok(r.ok, t + ': corrected', r); ok(J(L2(id)) === J(want) && net(id) === BASE + B0 * M, `${t}: invoice ${net(id)} = surgery cost ${BASE + B0 * M}`, all(id)); }
  /* two sessions of one day */
  const two = async (tag, a, b, units, warn) => { const name = 'بیمار ' + tag, C = 6 * M, id = await mk(name, isel(...new Set([...a, ...b])), BASE + 2 * C, P0);
    const q1 = body(id, name, isel(...a), null, BASE + C, P0); q1.finish = false; let r = await h.call('surgery', 'surgSave', q1); ok(r.ok, tag + ': first session', r);
    await h.call('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, name, 'surg', h.today(), tk.id); await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'منشی' });
    const q2 = body(id, name, isel(...b), ses => { ses.imp = {}; ses.savedAt = undefined; Object.keys(ses.s).forEach(k => { if (k !== 'surg') delete ses.s[k]; }); ses.n = 2; ses.at = new Date(Date.now() + h.off() * 864e5 + 60000).toISOString(); }, BASE + 2 * C, P0); q2.dupOk = 1; r = await h.call('surgery', 'surgSave', q2); ok(r.ok, tag + ': second session', r);
    const n = imp(id).reduce((x, l) => x + l[0] * l[1], 0), W = h.sql(`select wkw from fin_inv where plan='${id}' and st='ok'`).map(v => v.wkw || '').join('');
    ok(n === units * C, `${tag}: ${units} unit(s) billed`, all(id)); ok(/دوباره ثبت شده/.test(W) === warn, tag + (warn ? ': the repeat is warned of' : ': no warning of a repeat'), W); return id; };
  await two('دو نیش یک ربع', ['c:UL', 'cn:UL3'], ['c:UL', 'cn:UL4'], 2, false);
  await two('همان نیش دوباره', ['c:UL', 'cn:UL3'], ['c:UL', 'cn:UL3'], 1, true);
  await two('ربع بی‌شماره', ['c:UL'], ['c:UL', 'cn:UL3'], 1, true);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
