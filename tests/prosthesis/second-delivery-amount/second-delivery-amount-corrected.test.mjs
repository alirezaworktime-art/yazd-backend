// second-delivery-amount-corrected.test.mjs (server): the amount of a second delivery typed wrong (20,000,000 for 2,000,000) is put right by the accountant
// on the invoice of the day: the file, the reception badge and the debtors list owe what the books say; paying it settles the file. A discount written
// on that invoice, the free mark and the voiding of that invoice are followed too. The automatic invoice alone changes nothing: the typed amount is owed.
// A session of the earlier version (no mark) stays out of the file, also when its invoice is corrected.
// Fails on the code where the file kept the typed amount for ever, and on the code where the typed amount never reached the file.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id, M = 1e6, pt = { LR6: 'a', UR6: 'a' };
const sess = async (id, x) => { const r = await h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x)); if (!r.ok) throw new Error(x.work + ' ' + J(r)) };
const pay = (id, amount, part) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '' }, sendId: uuid() });
const see = async id => { const g = await h.must('staff', 'get', { id }), q = await h.must('staff', 'queue', { ver: '', qh: '' }), d = ((await h.must('accountant', 'accReport', {})).debt || []).find(x => x.id === id); return { rest: g.bal.rest, credit: g.bal.credit, now: g.owe.d, badge: ((q.rcmBal || {})[id] || {}).d || 0, debtors: d ? d.rest : 0 } };
const owes = (s, a) => s.rest === a && s.now === a && s.badge === a && s.debtors === a;
let seq = 0; const file = async () => { const name = 'بیمار ' + (++seq), id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await pay(id, Number(h.sql(`select total from plans where id='${id}'`)[0].total), 's'); await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  const rx = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx.items[0].id], by: 'منشی' }); await h.call('staff', 'fxFile', { op: 'set', id, file: String(4000 + seq), by: 'منشی' }); await h.must('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.travel(1); await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } }); await h.travel(1); await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' }); await sess(id, { work: 'deliv', pt, noLabAck: 1 }); await h.travel(1); return id };
const invoice = (id, day) => h.sql(`select * from fin_inv where plan='${id}' and day='${day}' and st='ok' order by no`)[0];
// the accountant saves the day's invoice with another price per unit; opt: discount, free = the lines marked free
const correct = async (id, day, price, opt = {}) => { const v = invoice(id, day), L = JSON.parse(v.lines), lines = opt.free ? [] : L.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, price, init: l.init, fee0: l.fee0, why: '', wk: l.wk })), r = await h.call('accountant', 'finInvSave', { by: 'حسابدار', inv: { id: v.id, day, plan: id, lines, fr: opt.free ? L.map(l => ({ wk: l.wk, qty: l.qty })) : [], discC: opt.disc || 0, discD: 0, parts: 0, pays: [], note: 'اصلاح مبلغ' } }); if (!r.ok) throw new Error('invoice ' + J(r)); return r };
try {
  { const id = await file(), z = await see(id), day = h.today(); await sess(id, { work: 'deliv2', pt, amt: 20 * M }); const a = await see(id); await correct(id, day, M); const b = await see(id); await pay(id, 2 * M, 's'); const c = await see(id);
    ok(owes(z, 0) && owes(a, 20 * M), 'the typed 20,000,000 is owed while only the automatic invoice holds it', [z, a]); ok(owes(b, 2 * M), 'the accountant corrects the invoice to 2,000,000: the file, the badge and the debtors list say 2,000,000', b); ok(owes(c, 0) && !c.credit, 'paying 2,000,000 settles the file', c) }
  { const id = await file(), day = h.today(); await sess(id, { work: 'deliv2', pt, amt: 20 * M }); await pay(id, 20 * M, 'p'); await correct(id, day, M); const b = await see(id); ok(owes(Object.assign({}, b, { rest: b.now }), 0) && b.credit === 18 * M && b.rest === -18 * M, 'the wrong amount was paid already: 18,000,000 is the credit of the patient', b) }
  { const id = await file(), day = h.today(); await sess(id, { work: 'deliv2', pt, amt: 2 * M }); await correct(id, day, M, { disc: M / 2 }); const a = await see(id), v = invoice(id, day), r = await h.call('accountant', 'finInvVoid', { iid: v.id, note: 'آزمون ابطال', by: 'حسابدار' }), b = await see(id);
    ok(owes(a, 1.5 * M), 'a discount of 500,000 on that invoice is taken off the debt', a); ok(r.ok && owes(b, 2 * M), 'that invoice voided: the typed amount is back', [r, b]) }
  { const id = await file(), day = h.today(); await sess(id, { work: 'deliv2', pt, amt: 2 * M }); await correct(id, day, 0, { free: 1 }); const a = await see(id); ok(owes(a, 0), 'marked free by the accountant: nothing is owed', a) }
  { const id = await file(), day = h.today(); await sess(id, { work: 'deliv2', pt, amt: 2 * M }); const p = JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros); delete p.sess[p.sess.length - 1].ar; h.sql(`update plans set pros='${JSON.stringify(p).replace(/'/g, "''")}' where id='${id}'`); await correct(id, day, M / 2); const a = await see(id);
    ok(owes(a, 0), 'a session of the earlier version stays out of the file', a) }
} catch (e) { console.log('ERR', e.stack); bad++; }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
