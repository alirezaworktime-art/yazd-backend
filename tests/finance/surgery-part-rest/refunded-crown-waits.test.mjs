// refunded-crown-waits.test.mjs (server, and what the page's settlement sheet counts): money given back is known by part. A plan of 30,000,000 surgery + 21,000,000 prosthesis, all paid; one implant of two is placed, so 25,500,000 is
//  given back (15,000,000 of the surgery, 10,500,000 of a crown). When the work is in the file again only the 15,000,000 is owed today; the crown waits «تا تحویل پروتز» in the header, the
//  badge, the settlement list and at the discharge. The same for a credit moved to another file, for a file settled before the crowns were kept with a settlement, and for a patient who goes on
//  with a second session. A patient refunded in full who comes back and pays his whole surgery part owes nothing today.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/surgery-part-rest/refunded-crown-waits.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
import { pageFunctions } from '../../harness/page-functions.mjs';
let bad = 0; const M = 1e6, J = (x, n = 600) => JSON.stringify(x === undefined ? null : x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++; };
const h = await start(), page = await pageFunctions(h.url), OLD = REC.queueAdd[0].req.id, S = 30 * M, P = 21 * M, ALL = S + P, OPT2 = { opt: '2' }, O70 = { opt: '1', cs: '70', cp: '30', n1: '1', n3: '1' };
const pay = (id, amount, part = 's') => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '' }, sendId: uuid() });
const req = (id, name, x) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); return Object.assign(q, { pm: 1, dupOk: 1, finish: true, planned: ALL }, x); };
let seq = 0; const plan = async (before, terms) => { const n = 'بیمار روکش ' + (++seq), id = await h.add(n); await h.plan(id, n); await h.confirm(id, n, 'book'); const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
  d.pay = Object.assign({}, d.pay, { cs: '', cp: '', cash: '', n1: '', n3: '', disc: '0', c3: '' }, terms || OPT2); d.parts = { S, P }; d.fx6b = 1; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${ALL} where id='${id}'`); for (const [a, p] of before) await pay(id, a, p); return { id, n }; };
const surgery = async (f, x) => { const r = await h.call('staff', 'toSurgery', { id: f.id }); if (!r.ok) await h.must('consultant', 'toSurgery', { id: f.id, ok: 1, force: 1, payAck: 'آزمون آزمون', by: 'م' }); await h.must('surgery', 'surgSave', req(f.id, f.n, x)); return f; };
const fix = (id, actual, prs) => h.must('manager', 'surgFix', { ...req(id, 'x', {}), n: 1, at0: 1, by: 'مدیر', cnt: 1, actual, prs });
const paidOut = async id => { for (const x of h.sql(`select id from refunds where plan='${id}' and st='open'`)) await h.must('accountant', 'refundPay', { rid: x.id, method: 'cash', by: 'م' }); };
const refund = async (id, amount) => { await h.must('staff', 'settleDone', { id, pays: [], refund: { amount, note: 'برگشت' }, by: 'م' }); await paidOut(id); };
const discharge = async id => { const f = 'T-' + uuid().slice(0, 6); h.sql(`update plans set data=json_set(data,'$.h.file','${f}') where id='${id}'`); h.sql(`insert into rxlog (id, plan, at, by) values ('rx-${f}','${id}','${new Date(Date.now() + h.off() * 864e5 + 1000).toISOString()}','x')`); const r = await h.call('staff', 'discharge', { id, by: 'م' }); return r.ok ? 0 : Number(((r.error || '').match(/^ACK\|(\d+)/) || [])[1]) || r.error; };
/* the settlement sheet of the page: what it asks for in each part, and its split of the open surgery difference */
const sheet = j => page.run(j => { paymentSheet = { _j: j, _o: { need: { s: j.data.parts.S, p: j.data.parts.P } } }; paymentSheet.reg = registeredByPart(j); const D = j.settle === 'pending' ? splitSurgeryDifference(j) : null; return { s: partStillOwed('s'), p: partStillOwed('p'), D } }, j);
/* owed today and for the prosthesis, the same in the header, the badge and the list of settlements (list: [the surgery work, the prosthesis] still open, null = not in it) */
const is = async (id, now, later, list, t) => { const g = await h.must('staff', 'get', { id }), q = await h.must('staff', 'queue', { ver: '', qh: '' }), w = g.owe, L = (w.later || []).reduce((s, x) => s + (x.k === 'pros' ? x.a : 0), 0), l = (q.settle || []).find(x => x.id === id), b = ((q.rcmBal || {})[id] || {}).d || 0;
  ok(w.d === now * M && L === later * M && b === now * M, t, { d: w.d, why: w.why, later: w.later, badge: b }); ok(J(l ? [(l.allPros ? 0 : l.diff) / M, (l.pros || 0) / M] : null) === J(list), '  the settlement list: ' + J(list), l || null);
  { const x = sheet(g), more = (w.later || []).reduce((s, x) => s + (x.k === 'pros' ? 0 : x.a), 0); ok(x.s === w.d + more && x.p === L, '  the settlement sheet asks for the same in each part', { x, more }); ok(J(x.D ? [x.D.due / M, x.D.pros / M] : null) === J(list), '  and splits the difference like the list', x.D); }
  ok(!('held' in g.bal) && Math.abs(w.d + (w.later || []).reduce((s, x) => s + x.a, 0) - Math.max(0, g.bal.rest)) < 1, '  now and later are the rest', g.bal); };
const ONE = { actual: 25.5 * M, prs: 10.5 * M }, SPLIT = [[S, 's'], [P, 'p']];
try {
  for (const [t, before, terms] of [['recorded by part', SPLIT], ['all recorded for the surgery part', [[ALL, 's']]], ['70% agreed in cash', SPLIT, O70]]) {
    const { id } = await surgery(await plan(before, terms), ONE); await refund(id, 25.5 * M); await is(id, 0, 0, null, t + ': one implant of two, 25,500,000 given back: nothing is owed');
    await fix(id, ALL, P); await is(id, 15, 10.5, [15, 10.5], '  corrected to the plan: 15,000,000 today, the crown later'); ok(await discharge(id) === 15 * M, '  the discharge asks for the surgery work only');
    const r = await h.call('staff', 'settleDone', { id, pays: [{ kind: 'cash', amount: 15 * M + 1000 }], by: 'م' }); ok(!r.ok, '  no more than it is taken in the settlement', r);
    await pay(id, 15 * M); await is(id, 0, 10.5, null, '  paid: nothing today, the crown still waits'); ok(await discharge(id) === 0, '  and he is discharged'); }
  /* the settlement was recorded before the crowns were kept with it */
  { const { id } = await surgery(await plan(SPLIT), ONE); await refund(id, 25.5 * M); h.sql(`update plans set surg=json_remove(surg,'$.settledPrs') where id='${id}'`); await fix(id, ALL, P); await is(id, 15, 10.5, [15, 10.5], 'an earlier settlement: the same from the corrections'); }
  { const { id } = await surgery(await plan(SPLIT), { actual: 40.5 * M, prs: 10.5 * M }); await refund(id, 10.5 * M); await fix(id, ALL, P); await is(id, 0, 10.5, [0, 10.5], 'only a crown given back and in the file again: nothing is owed today'); ok(await discharge(id) === 0, '  he is discharged'); }
  { const { id } = await surgery(await plan(SPLIT), ONE), z = await plan([]); await h.must('staff', 'settleDone', { id, pays: [], by: 'م' }); await h.must('staff', 'creditMove', { from: id, to: z.id, amount: 25.5 * M, mid: 'mv' + uuid().replace(/-/g, '').slice(0, 12), note: 'خانواده', by: 'م' });
    await fix(id, ALL, P); await is(id, 15, 10.5, [15, 10.5], 'the credit moved to another file: the same'); }
  { const f = await surgery(await plan(SPLIT), ONE); await refund(f.id, 25.5 * M); await surgery(f, { actual: ALL, prs: P }); await is(f.id, 15, 10.5, [15, 10.5], 'he goes on with the second implant in a new session: the same'); }
  /* more crowns settled before, then more surgery work: the more is surgery work, not prosthesis */
  { const { id } = await surgery(await plan([[S, 's']]), { actual: 57 * M, prs: 25 * M }); await h.must('staff', 'settleDone', { id, pays: [{ kind: 'cash', amount: 2 * M }], by: 'م' }); await fix(id, 60 * M, 25 * M); await is(id, 3, 25, [3, 0], 'crowns of a settled difference are not counted in the next one');
    await h.must('staff', 'settleDone', { id, pays: [{ kind: 'cash', amount: 3 * M }], by: 'م' }); await is(id, 0, 25, null, '  and it can be received'); }
  /* he gave up, all his money was given back, he came back */
  for (const [t, terms, again] of [['', OPT2, S], ['70% agreed in cash: ', O70, 21 * M]]) for (const before of [SPLIT, [[ALL, 's']]]) {
    const f = await plan(before, terms); await h.must('staff', 'bookLost', { id: f.id, by: 'م' }); await h.must('consultant', 'fx4Refund', { id: f.id, amount: String(ALL), note: 'انصراف', by: 'م' }); await paidOut(f.id); await h.must('staff', 'bookUndo', { id: f.id });
    await pay(f.id, again); await surgery(f, { actual: 55 * M, prs: P }); await is(f.id, 4, 21, [4, 0], t + 'refunded in full, back again, the surgery 4,000,000 more: that is owed'); await pay(f.id, 4 * M); await is(f.id, 0, 21, null, '  paid: nothing of the surgery is asked for'); ok(await discharge(f.id) === 0, '  he is discharged'); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
