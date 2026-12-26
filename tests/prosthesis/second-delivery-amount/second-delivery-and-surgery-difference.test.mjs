// second-delivery-and-surgery-difference.test.mjs (server): a second delivery with a typed amount that was paid, then the surgery cost of the file is
// corrected upwards. What paid the second delivery is not money of the surgery part: the whole difference is asked for by the settlement list, the
// file, the settlement form and the joint payment form, it is what is owed now, and the second delivery is not asked for again.
// For all in cash, 70% in cash and option 3; the prosthesis finished or not; the plan paid by part or all on the surgery part; the second delivery
// paid on either part.
// Fails on the code where that money was counted for the surgery part, and on the code where the typed amount never reached the file.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id, M = 1e6, S = 30 * M, P = 21 * M, ALL = S + P, pt = { LR6: 'a', UR6: 'a' };
const TERMS = { cash: { opt: '1', cs: '100', cp: '100' }, seventy: { opt: '1', cs: '70', cp: '30', n1: '1', n3: '1' }, option3: { opt: '3', pct: 70 } };
const terms = (id, pay) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.pay = Object.assign({}, d.pay, { cs: '', cp: '', cash: '', n1: '', n3: '', disc: '0', c3: '' }, pay); d.parts = { S, P }; d.fx6b = 1; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${ALL} where id='${id}'`) };
const pay = (id, amount, part) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '' }, sendId: uuid() });
const sess = async (id, x) => { const r = await h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x)); if (!r.ok) throw new Error(x.work + ' ' + J(r)) };
const surgery = id => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; return q };
const correct = (id, diff) => h.must('manager', 'surgFix', { ...surgery(id), n: 1, actual: ALL + diff, planned: ALL, prs: P, at0: 1, by: 'مدیر', cnt: 1, sendId: uuid() });
let seq = 0; const file = async (term, paid, done) => { const name = 'بیمار ' + (++seq), id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); terms(id, TERMS[term]); for (const [a, p] of paid) await pay(id, a, p);
  await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' }); const q = surgery(id); q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); await h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, dupOk: 1, finish: true, actual: ALL, planned: ALL, prs: P }));
  const rx = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx.items[0].id], by: 'منشی' }); await h.call('staff', 'fxFile', { op: 'set', id, file: String(3000 + seq), by: 'منشی' }); await h.must('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.travel(1); await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } });
  await h.travel(1); await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' }); await h.call('staff', 'fx4Allow', { id, step: 'deliv', reason: 'آزمون تحویل', sendId: uuid() });
  await sess(id, { work: 'deliv', pt: done ? pt : { LR6: 'a' }, noLabAck: 1, payAck: 'آزمون' }); await h.travel(1); return id };
const see = async id => { const g = await h.must('staff', 'get', { id }), l = ((await h.must('staff', 'queue', { ver: '', qh: '' })).settle || []).find(x => x.id === id) || {}; return { rest: g.bal.rest, now: g.owe.d, why: (g.owe.why || []).map(x => x.k), later: (g.owe.later || []).length, due: g.bal.part.due, list: l.due === undefined ? l.diff : l.due } };
const settle = (id, amount) => h.call('staff', 'settleDone', { id, pays: [{ kind: 'cash', amount }], by: 'م' });
try {
  const other = await file('cash', [[S, 's'], [P, 'p']], true);
  // what the joint payment form asks of the surgery part; the same file without a second delivery is the measure (all in cash and paid in full: the money of the file covers it)
  const jointOwed = async id => ((await h.call('staff', 'rcmJoint', { op: 'bal', ids: [id, other] })).files || [{}])[0].sOwe, plain = {}; for (const term of Object.keys(TERMS)) { const id = await file(term, [[S, 's'], [P, 'p']], true); await correct(id, 3 * M); plain[term] = await jointOwed(id); }
  ok(plain.seventy === 3 * M && plain.option3 === 3 * M && plain.cash === 0, 'without a second delivery the joint form asks as before', plain);
  for (const term of Object.keys(TERMS)) for (const done of [true, false]) for (const [split, paid] of [['all on the surgery part', [[ALL, 's']]], ['each part its own', [[S, 's'], [P, 'p']]]]) for (const part of ['s', 'p']) {
    const id = await file(term, paid, done), t = [term, done ? 'finished' : 'unfinished', split, 'second delivery paid on ' + part].join(', '); await sess(id, { work: 'deliv2', pt: { LR6: 'a' }, amt: 2 * M });
    const a = await see(id); await pay(id, 2 * M, part); const b = await see(id); await correct(id, 3 * M); const c = await see(id);
    const joint = await jointOwed(id), r = await settle(id, 3 * M), e = await see(id);
    ok(a.now === 2 * M && a.why.join() === 'redel' && b.now === 0 && b.rest === 0, t + ': 2,000,000 owed, then paid', [a, b]);
    ok(c.rest === 3 * M && c.now === 3 * M && !c.why.includes('redel') && !c.later && c.due === 3 * M && c.list === 3 * M && joint === plain[term], t + ': the whole difference is asked for everywhere, nothing for the second delivery', [c, joint]);
    ok(r.ok && e.now === 0 && e.rest === 0 && !e.later, t + ': the form takes 3,000,000 and the file is settled', [r, e]);
  }
  // ---- only the surgery part paid: the prosthesis part waits in full
  { const id = await file('cash', [[S, 's']], false); await sess(id, { work: 'deliv2', pt: { LR6: 'a' }, amt: 2 * M }); await pay(id, 2 * M, 's'); await correct(id, 3 * M); const c = await see(id), joint = await jointOwed(id), r = await settle(id, 3 * M), e = await see(id);
    ok(joint === 3 * M && c.rest === 24 * M && c.now === 3 * M && c.due === 3 * M && r.ok && e.now === 0 && e.rest === 21 * M, 'the prosthesis part not paid yet: 3,000,000 now, 21,000,000 waits', [c, joint, r, e]) }
  // ---- the second delivery not paid yet: the form takes the difference only, the second delivery stays owed under its own name
  { const id = await file('cash', [[S, 's'], [P, 'p']], true); await sess(id, { work: 'deliv2', pt: { LR6: 'a' }, amt: 2 * M }); await correct(id, 3 * M); const c = await see(id), x = await settle(id, 5 * M), r = await settle(id, 3 * M), e = await see(id);
    ok(c.now === 5 * M && c.due === 3 * M && !x.ok && r.ok && e.now === 2 * M && e.why.join() === 'redel', 'the second delivery not paid: the form takes 3,000,000 of the 5,000,000, the rest is the second delivery', [c, x, r, e]) }
} catch (e) { console.log('ERR', e.stack); bad++; }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
