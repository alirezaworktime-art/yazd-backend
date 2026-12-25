// second-delivery-billed-as-other-service.test.mjs (server): the accountant puts the line of a second delivery on a service of the category «سایر» on the
// invoice of the day. The file owes what the books say, once, as the second delivery; a corrected price, another service of «سایر» on the same invoice and
// the payment are followed. So too when the service of the delivery itself is moved to that category in the services list (the automatic invoice).
// A session of the earlier version (no mark) is owed by its line of «سایر», as before.
// Fails on the code where such a line was owed a second time as a service outside the plan, and on the code where the second delivery had no name in the file.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id, M = 1e6, pt = { LR6: 'a', UR6: 'a' };
const sess = async (id, x) => { const r = await h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x)); if (!r.ok) throw new Error(x.work + ' ' + J(r)) };
const pay = (id, amount, part) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '' }, sendId: uuid() });
const books = id => Number(h.sql(`select coalesce(sum(l.dr),0)-coalesce(sum(l.cr),0) v from fin_line l where l.live=1 and l.acc='1106' and l.party like '%${id}%'`)[0].v);
const see = async id => { const g = await h.must('staff', 'get', { id }), q = await h.must('staff', 'queue', { ver: '', qh: '' }), d = ((await h.must('accountant', 'accReport', {})).debt || []).find(x => x.id === id); return { rest: g.bal.rest, now: g.owe.d, why: (g.owe.why || []).map(x => x.k + ' ' + x.a).join(), badge: ((q.rcmBal || {})[id] || {}).d || 0, debtors: d ? d.rest : 0 } };
const owes = (s, a, why) => s.rest === a && s.now === a && s.badge === a && s.debtors === a && (why === undefined || s.why === why);
let seq = 0; const file = async () => { const name = 'بیمار ' + (++seq), id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await pay(id, Number(h.sql(`select total from plans where id='${id}'`)[0].total), 's'); await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  const rx = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx.items[0].id], by: 'منشی' }); await h.call('staff', 'fxFile', { op: 'set', id, file: String(4100 + seq), by: 'منشی' }); await h.must('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.travel(1); await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } }); await h.travel(1); await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' }); await sess(id, { work: 'deliv', pt, noLabAck: 1 }); await h.travel(1); return id };
const other = h.sql("select id from fin_svc where cat='o' and active=1 order by ord limit 2").map(s => s.id);
// the accountant saves the day's invoice: the delivery on a service of «سایر» at this price per unit; plus = one more line of «سایر» without a work
const move = async (id, day, price, plus) => { const v = h.sql(`select * from fin_inv where plan='${id}' and day='${day}' and st='ok' order by no`)[0], L = JSON.parse(v.lines).filter(l => l.wk), lines = L.map(l => ({ svc: other[0], payee: l.payee, qty: l.qty, price, init: l.init, fee0: l.fee0, why: '', wk: l.wk })).concat(plus ? [{ svc: other[1], payee: L[0].payee, qty: 1, price: plus, why: '' }] : []);
  const r = await h.call('accountant', 'finInvSave', { by: 'حسابدار', inv: { id: v.id, day, plan: id, lines, fr: [], discC: 0, discD: 0, parts: 0, pays: [], note: 'خدمت دیگر' } }); if (!r.ok) throw new Error('invoice ' + J(r)) };
try {
  { const id = await file(), day = h.today(), z = await see(id), k = books(id); await sess(id, { work: 'deliv2', pt, amt: 2 * M }); await move(id, day, M); const a = await see(id), b0 = books(id) - k; await move(id, day, 1.5 * M); const b = await see(id); await move(id, day, 1.5 * M, 700000); const c = await see(id), b1 = books(id) - k; await pay(id, 3.7 * M, 's'); const d = await see(id);
    ok(owes(z, 0) && b0 === 2 * M && owes(a, 2 * M, 'redel 2000000'), 'on a service of «سایر»: 2,000,000 in the books and once in the file, the badge and the debtors list', [b0, a]); ok(owes(b, 3 * M, 'redel 3000000'), 'its price corrected to 3,000,000', b);
    ok(b1 === 3.7 * M && c.rest === 3.7 * M && c.now === 3.7 * M && c.why.includes('redel 3000000') && c.why.includes(' 700000'), 'another service of «سایر», 700,000, is owed beside it', [b1, c]); ok(owes(d, 0), 'paid: nothing is owed', d) }
  { const id = await file(), day = h.today(); await sess(id, { work: 'deliv2', pt, amt: 2 * M }); const p = JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros); delete p.sess[p.sess.length - 1].ar; h.sql(`update plans set pros='${JSON.stringify(p).replace(/'/g, "''")}' where id='${id}'`); await move(id, day, M); const a = await see(id);
    ok(owes(a, 2 * M, 'all 2000000'), 'a session of the earlier version: owed once by its line of «سایر»', a) }
  { const s = h.sql("select * from fin_svc where name='تحویل پایه'")[0]; await h.must('accountant', 'finCatSave', { t: 'svc', x: { id: s.id, name: s.name, cat: 'o', price: s.price, rule: s.rule, ord: s.ord, active: true } });
    const id = await file(), z = await see(id); await sess(id, { work: 'deliv2', pt, amt: 2 * M }); const a = await see(id); ok(a.rest - z.rest === 2 * M && a.now - z.now === 2 * M, 'the service of the delivery itself is of «سایر»: the automatic invoice adds the 2,000,000 once', [z, a]) }
} catch (e) { console.log('ERR', e.stack); bad++; }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
