// settlement-surgery-part.test.mjs (server): the surgery part and the prosthesis part are two accounts (owner, 2026-12-27): balance, lists, cards, cash choice and its way back, prosthesis money with a joint payment, the impression day.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/settlement-surgery-part/settlement-surgery-part.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, S = 275 * M, P = 138 * M; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const h = await start(), row = id => h.sql(`select total, data, settle from plans where id='${id}'`)[0], data = id => JSON.parse(row(id).data);
const plan = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const d = data(id); d.parts = { S, P }; Object.assign(d.pay, { opt: '1', cs: '50', cp: '40', n1: '3', n3: '2', disc: '', cash: '', exact: 1 }); d.fx6b = 1; h.sql(`update plans set total=${S + P}, data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); return id };
const pay = (id, amount, part = 's', x = {}) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', part, amount, by: 'م', note: '', ...x }, sendId: uuid() });
const get = id => h.must('staff', 'get', { id }), split = async id => (await get(id)).bal.split, near = (x, w) => Object.keys(w).every(k => x[k] === w[k]), pays = id => h.sql(`select id, part, amount, kind from pays where plan='${id}' and st<>'del' order by amount`);
const joint = (ids, x, jid) => h.call('staff', 'rcmJoint', { op: 'pay', ids, jid: jid || 'jid' + uuid().replace(/-/g, '').slice(0, 14), rows: [], by: 'م', sendId: uuid(), ...x });
try {
  // ---- the balance in two parts
  const a = await plan('نمونه الف'); await pay(a, 5 * M); let x = await split(a);
  ok(near(x, { S, sGot: 5 * M, sRest: 270 * M, P, pGot: 0, pRest: P, due: 0 }), 'a deposit of the surgery part', x);
  await pay(a, 20 * M, 'p'); x = await split(a); ok(near(x, { sGot: 5 * M, sRest: 270 * M, pGot: 20 * M, pRest: 118 * M }), 'prosthesis money is never received for the surgery', x);
  { const b = (await get(a)).bal; ok(b.rest === x.sRest + x.pRest && b.total === x.S + x.P && b.paid + b.wait === x.sGot + x.pGot, 'the two parts add up to the whole account', b) }
  const o = (await get(a)).owe, all = [...(o.why || []), ...(o.later || [])]; ok(all.filter(q => q.k !== 'pros').reduce((s, q) => s + q.a, 0) === 270 * M && all.find(q => q.k === 'pros').a === 118 * M, 'what is owed: the surgery part, and the prosthesis part under its own name', o);
  // ---- the lists of debt
  const day = h.today(), rep = await h.must('accountant', 'accReport', { from: day, to: day }), dl = (rep.debt || []).find(q => q.id === a), pl = (rep.pros || []).find(q => q.id === a); ok(dl && dl.rest === 270 * M && dl.total === S && pl && pl.rest === 118 * M, 'the debt list has the surgery part, the prosthesis part its own list', [dl, pl]);
  // ---- the cash choice: the surgery part only
  const c = await plan('نمونه ب'); await pay(c, 5 * M); const pay0 = data(c).pay, net = S - 13750000;
  let r = await h.call('staff', 'm50PayMode', { id: c, mode: 'cash', total: net + P, parts: { S: net, P }, by: 'منشی' }); const p1 = data(c).pay; ok(r.ok && row(c).total === net + P && String(p1.cs) === '100' && String(p1.cp) === '40' && String(p1.n3) === '2', '100% cash of the surgery part, the terms of the prosthesis as they were', { r, p1 });
  x = await split(c); ok(near(x, { S: net, sRest: 256250000, P, pRest: P }), '275,000,000 less 13,750,000 less 5,000,000 = 256,250,000', x);
  r = await h.call('staff', 'm50PayMode', { id: c, mode: 'cash', total: Math.round((S + P) * .95), parts: { S: net, P: Math.round(P * .95) }, by: 'منشی' }); ok(!r.ok || row(c).total === net + P, 'a discount on the prosthesis part is refused', r);
  r = await h.call('staff', 'm50PayMode', { id: c, mode: 'plan', total: S + P, parts: { S, P }, by: 'منشی' }); const p2 = data(c).pay; ok(r.ok && row(c).total === S + P && ['opt', 'cs', 'cp', 'n1', 'n3', 'disc'].every(k => String(p2[k] ?? '') === String(pay0[k] ?? '')) && !p2.m50o, 'and back: the terms of the consultant', { r, p2 });
  /* a file switched under the former rule: its prosthesis terms were made cash too */
  { const d = data(c); d.pay = Object.assign({}, d.pay, { cs: '100', cp: '100', n3: '', m50o: Object.assign({}, pay0) }); d.parts = { S: net, P }; h.sql(`update plans set total=${net + P}, data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${c}'`); x = await split(c); r = await h.call('staff', 'm50PayMode', { id: c, mode: 'plan', total: S + P, parts: { S, P }, by: 'منشی' }); const p3 = data(c).pay; ok(near(x, { S: net, P }) && r.ok && String(p3.cp) === '40' && String(p3.n3) === '2', 'a file switched under the former rule: the same amounts, and its own way back', { x, r, p3 }) }
  // ---- prosthesis money with a joint payment
  const d = await plan('نمونه ج'), e = await plan('نمونه د'); await pay(d, S); r = await joint([d, e], { rows: [{ kind: 'cash', amount: 30 * M }], pros: [{ f: 0, amount: 8 * M, kind: 'cash' }, { f: 1, amount: 9 * M, kind: 'card' }] }); const xd = await split(d), xe = await split(e);
  ok(r.ok && near(xd, { sGot: S, pGot: 8 * M }) && near(xe, { sGot: 30 * M, pGot: 9 * M }), 'the surgery money is split as before, the prosthesis money goes to its own file and part', { r, xd, xe });
  const jid = 'jid' + uuid().replace(/-/g, '').slice(0, 14), q = { pros: [{ f: 1, amount: 11 * M, kind: 'cash' }] }; r = await joint([d, e], q, jid); const r2 = await joint([d, e], q, jid); ok(r.ok && r.n === 1 && r2.ok && r2.dup === 1 && pays(e).filter(v => v.amount === 11 * M).length === 1 && (await split(e)).pGot === 20 * M, 'only prosthesis money: recorded once, also when sent again', { r, r2 });
  const n0 = pays(d).length + pays(e).length; for (const [t, v] of [['more than the part', { f: 0, amount: 131 * M, kind: 'cash' }], ['no amount', { f: 0, amount: 0, kind: 'cash' }], ['a cheque', { f: 0, amount: M, kind: 'chq' }], ['no such file', { f: 2, amount: M, kind: 'cash' }], ['an unknown card reader', { f: 0, amount: M, kind: 'card', pos: 'nope' }]]) { r = await joint([d, e], { rows: [{ kind: 'cash', amount: M }], pros: [v] }); ok(!r.ok && pays(d).length + pays(e).length === n0, 'refused before anything is written: ' + t, r) }
  // ---- the cards and the impression day
  await h.appt(d, 'نمونه ج', 'impr', day); await h.appt(e, 'نمونه د', 'surg', day, (h.tasks(e).find(t => t.kind === 'book') || {}).id || ''); const A = (await h.must('staff', 'queue', { ver: '', qh: '' })).appts, i = A.find(v => v.plan === d && v.kind === 'impr'), s = A.find(v => v.plan === e && v.kind === 'surg');
  x = await split(d); ok(x.due === 1 && x.pRest === 130 * M && x.sRest === 0, 'the impression day: the prosthesis part is due', x); ok(!Number(i.owe) && s.owe === 245 * M && !s.oweP, 'the surgery card has the surgery amount only', { i: [i.owe, i.oweP], s: [s.owe, s.oweP] });
  { const w = (await h.must('accountant', 'accReport', { from: day, to: day })), v = (w.debt || []).find(k => k.id === d); ok(v && v.rest === 130 * M && !(w.pros || []).some(k => k.id === d), 'and it is a debt from then on', v) }
  // ---- the patient link
  { const l = await h.must('staff', 'patLink', { id: e, snap: { total: S + P } }), v = await h.call('staff', 'patient', { tok: l.tok }); ok(v.ok && v.parts && v.parts.S === S && v.parts.sGot === 30 * M && v.parts.pGot === 20 * M && v.total === S + P, 'the patient link: two parts', v) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
