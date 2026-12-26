// refund-split-kept.test.mjs (server, and what the page's settlement sheet counts): money given back keeps what the parts of the plan cost at that time, so nothing recorded afterwards changes what
//  that money was: another session, a settlement before it or none, the plan confirmed again, an open refund netted with a correction, another cash discount. A plan of 30,000,000 surgery +
//  21,000,000 prosthesis (or three implants, 45,000,000 + 31,500,000), all paid. Money given back before this was kept is worked out from the file as before.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/surgery-part-rest/refund-split-kept.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
import { pageFunctions } from '../../harness/page-functions.mjs';
let bad = 0; const M = 1e6, J = (x, n = 600) => JSON.stringify(x === undefined ? null : x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++; };
const h = await start(), page = await pageFunctions(h.url), OLD = REC.queueAdd[0].req.id;
const row = id => { const o = h.sql(`select total, data, surg, settle from plans where id='${id}'`)[0]; return { total: o.total, settle: o.settle || '', d: JSON.parse(o.data), sg: JSON.parse(o.surg || '{}') }; };
const terms = (id, S, P) => { const { d } = row(id); d.pay = Object.assign({}, d.pay, { cs: '', cp: '', cash: '', n1: '', n3: '', disc: '0', c3: '', opt: '2' }); d.parts = { S: S * M, P: P * M }; d.fx6b = 1; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${(S + P) * M} where id='${id}'`); };
const pay = (id, amount, part) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount: amount * M, by: 'م', note: '' }, sendId: uuid() });
let seq = 0; const plan = async (S = 30, P = 21, paid = true) => { const n = 'بیمار پس‌گرفته ' + (++seq), id = await h.add(n); await h.plan(id, n); await h.confirm(id, n, 'book'); terms(id, S, P); if (paid) { await pay(id, S, 's'); await pay(id, P, 'p'); } return { id, n, T: S + P }; };
const req = (f, cost, crowns, x) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(f.id).split('رضا آزمایشی').join(f.n)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); return Object.assign(q, { pm: 1, dupOk: 1, finish: true, planned: f.T * M, actual: cost * M, prs: crowns * M }, x); };
const session = async (f, cost, crowns, x) => { const r = await h.call('staff', 'toSurgery', { id: f.id }); if (!r.ok) await h.must('consultant', 'toSurgery', { id: f.id, ok: 1, force: 1, payAck: 'آزمون آزمون', by: 'م' }); await h.must('surgery', 'surgSave', req(f, cost, crowns, x)); return f; };
const correct = (f, cost, crowns) => h.must('manager', 'surgFix', { ...req(f, cost, crowns), n: 1, at0: 1, by: 'مدیر', cnt: 1 });
const paidOut = async id => { for (const x of h.sql(`select id from refunds where plan='${id}' and st='open'`)) await h.must('accountant', 'refundPay', { rid: x.id, method: 'cash', by: 'م' }); };
const later = id => h.must('staff', 'settleDone', { id, pays: [], by: 'م' }), settledRefund = async (id, a) => { await h.must('staff', 'settleDone', { id, pays: [], refund: { amount: a * M, note: 'برگشت' }, by: 'م' }); await paidOut(id); };
const refund = async (id, a, open) => { await h.must('consultant', 'fx4Refund', { id, amount: String(a * M), note: 'برگشت پول', by: 'م' }); if (!open) await paidOut(id); };
const move = async (id, a) => { const to = await plan(30, 21, false); await h.must('staff', 'creditMove', { from: id, to: to.id, amount: a * M, mid: 'mv' + uuid().replace(/-/g, '').slice(0, 12), note: 'خانواده', by: 'م' }); };
const discharge = async id => { const f = 'T-' + uuid().slice(0, 6); h.sql(`update plans set data=json_set(data,'$.h.file','${f}') where id='${id}'`); h.sql(`insert into rxlog (id, plan, at, by) values ('rx-${f}','${id}','${new Date(Date.now() + h.off() * 864e5 + 1000).toISOString()}','x')`); const r = await h.call('staff', 'discharge', { id, by: 'م' }); return r.ok ? 0 : (Number(((r.error || '').match(/^ACK\|(\d+)/) || [])[1]) || NaN) / M; };
const sheet = j => page.run(j => { paymentSheet = { _j: j, _o: { need: { s: j.data.parts.S, p: j.data.parts.P } } }; paymentSheet.reg = registeredByPart(j); return { s: partStillOwed('s'), p: partStillOwed('p') } }, j);
/* owed today and for the prosthesis: the header, the badge, the settlement sheet and the discharge; list = [surgery work, prosthesis, still to be received] of the settlement list (null: not in it) */
const is = async (id, now, pros, t, list) => { const g = await h.must('staff', 'get', { id }), q = await h.must('staff', 'queue', { ver: '', qh: '' }), w = g.owe, L = (w.later || []).reduce((s, x) => s + (x.k === 'pros' ? x.a : 0), 0), b = ((q.rcmBal || {})[id] || {}).d || 0, x = sheet(g), l = (q.settle || []).find(x => x.id === id);
  ok(w.d === now * M && L === pros * M && b === now * M, t + ': ' + now + ' today, ' + pros + ' for the prosthesis', { d: w.d, why: w.why, later: w.later, badge: b, held: g.bal.part.held }); ok(x.s === now * M && x.p === pros * M, '  the settlement sheet too', x);
  if (list !== undefined) { const v = l ? [(l.allPros ? 0 : l.diff) / M, (l.pros || 0) / M, g.bal.part.due / M] : null; ok(J(v) === J(list), '  the settlement list: ' + J(list), v); }
  const d = await discharge(id); ok(d === now, '  the discharge asks for the same', d); };
try {
  /* settled after the first session, given back after the second */
  { const f = await session(await plan(), 25.5, 10.5); await later(f.id); await session(f, 40.5, 10.5); await refund(f.id, 10.5); await correct(f, 51, 21); await is(f.id, 0, 10.5, 'a crown given back after a second session is in the file again', [15, 10.5, 0]); }
  for (const [t, back] of [['refunded', refund], ['moved to another file', move]]) for (const [w, first] of [['settled after the first session', 1], ['never settled', 0]]) {
    const f = await session(await plan(45, 31.5), 25.5, 10.5); if (first) await later(f.id); await session(f, 51, 21); await back(f.id, 25.5); await session(f, 76.5, 31.5); await is(f.id, 15, 10.5, 'one implant of three ' + t + ' after the second session, ' + w + ', and placed in the third'); }
  /* no settlement, then the next session */
  for (const [t, back] of [['refunded', refund], ['moved to another file', move]]) { const f = await session(await plan(), 25.5, 10.5); await back(f.id, 25.5); await session(f, 51, 21); await is(f.id, 15, 10.5, t + ' without a settlement, then the second session', null); }
  /* given back while a further session is recorded and the surgery goes on: the file costs the end before */
  { const f = await session(await plan(), 25.5, 10.5); await session(f, 51, 21, { finish: false }); await refund(f.id, 25.5); await h.must('staff', 'surgStop', { id: f.id, by: 'م', ex1: { mode: 'collect', due: h.today(), note: 'آزمون' } }); await is(f.id, 15, 10.5, 'refunded while the second session was not ended'); }
  /* the plan confirmed again with the earlier difference in it */
  { const f = await session(await plan(), 25.5, 10.5); await settledRefund(f.id, 25.5); const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(f.id).split('رضا آزمایشی').join(f.n)); delete q.action; q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5 + 5000).toISOString(); q.next = 'surg'; q.sendId = uuid();
    await h.must('consultant', 'queueOpen', { id: f.id }); q.record.data._v = row(f.id).d.updatedAt; q.record.data.sgDiff = 'zero'; await h.must('consultant', 'confirm', q); terms(f.id, 30, 21); await is(f.id, 15, 10.5, 'refunded, then the plan confirmed again'); await session(f, 51, 21); await is(f.id, 15, 10.5, '  and after the second session'); }
  /* a part was paid out, the other part still open is netted by the correction */
  { const f = await session(await plan(), 25.5, 10.5); await settledRefund(f.id, 10); await refund(f.id, 15.5, 1); await correct(f, 51, 21); await is(f.id, 10, 0, '10 paid out and 15.5 netted by the correction', [10, 0, 10]);
    const r = await h.call('staff', 'settleDone', { id: f.id, pays: [{ kind: 'cash', amount: 10 * M + 1000 }], by: 'م' }); ok(!r.ok, '  no more than it is received', r); await h.must('staff', 'settleDone', { id: f.id, pays: [{ kind: 'cash', amount: 10 * M }], by: 'م' }); await is(f.id, 0, 0, '  received', null); }
  /* 5% given after the surgery grows with the work: the refund was split with the discount of its time */
  { const f = await session(await plan(), 25.5, 10.5); await h.must('staff', 'm52SurgDisc', { id: f.id, op: 'on', by: 'م' }); const c = (await h.must('staff', 'get', { id: f.id })).bal.credit; ok(c === 26.25 * M, 'credit with the 5% discount: 26,250,000', c); await refund(f.id, c / M); await correct(f, 51, 21); await is(f.id, 14.25, 10.5, 'refunded with the discount of then, corrected'); }
  /* the plan was cut before the surgery, the difference given back, and the plan is as before again */
  { const f = await plan(); terms(f.id, 20, 21); await refund(f.id, 10); terms(f.id, 30, 21); await session(f, 51, 21); await is(f.id, 10, 0, 'surgery money given back before the surgery'); }
  /* given back before this was kept: from the corrections since */
  { const f = await session(await plan(), 25.5, 10.5); await settledRefund(f.id, 25.5); if (h.sql(`select count(*) n from pragma_table_info('refunds') where name='pc'`)[0].n) h.sql(`update refunds set pc=null where plan='${f.id}'`); h.sql(`update plans set surg=json_remove(surg,'$.settledPrs') where id='${f.id}'`); await correct(f, 51, 21); await is(f.id, 15, 10.5, 'an earlier refund', [15, 10.5, 15]); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
