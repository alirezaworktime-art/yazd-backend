// the steps of a file (payments, sessions, discount, refund, transfer) and the check that every place of the site says the same about its balance.
// The plan of these files: 51,000,000 = surgery part 30,000,000 + prosthesis part 21,000,000 (two implants)
import { start, uuid, REC } from '../../harness/audit/A.mjs';
export const M = 1e6, S0 = 30 * M, P0 = 21 * M;
export async function openClinic() {
  const h = await start(), OLD = REC.surgSave[0].req.id, T = { bad: 0 }, J = x => String(JSON.stringify(x)).slice(0, 1200);
  T.h = h; T.ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) T.bad++; };
  T.part = async (t, f) => { try { await f(); } catch (e) { T.ok(false, t + ' stopped: ' + String(e.stack).slice(0, 600)); } };
  T.file = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); h.sql(`update plans set data=json_set(data,'$.pay.exact',1) where id='${id}'`); return id; };
  T.refer = async id => { await h.call('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', h.today(), tk.id); return h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'منشی' }); };
  /* a session of the surgery work `work` (without the crowns): x = { teeth, finish, n, hl: healings of the session at 1,000,000, hlm: 'c' cost / 'd' deposit } */
  const session = (id, work, x = {}) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)), L = x.teeth || ['UR6', 'LR6'], s = q.session; delete q.action; s.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.pm = 1; q.dupOk = 1; q.exact = 1;
    q.finish = x.finish !== false; if (!q.finish) { s.last = 0; q.last = 0; } s.s.imp.sel = L; s.s.crw.sel = L; s.s.ext.sel = []; s.st = {}; s.imp = Object.fromEntries(L.map(t => [t, { ...REC.surgSave[0].req.session.imp.UR6, ht: 'cover' }]));
    q.planned = 51 * M; q.prs = x.prs != null ? x.prs : P0; q.actual = work + q.prs; if (x.n) q.n = x.n; if (x.hl != null) { Object.assign(s, { ucv: 1, hlr: 1, hlm: x.hlm || 'c', hl: x.hl }); Object.assign(q, { cnt: 1, exact: 2, hp: M }); q.actual += x.hl * M; } return q; };
  T.save = (id, work, x) => h.must('surgery', 'surgSave', session(id, work, x)); T.edit = (id, work, x) => h.must('surgery', 'surgEdit', session(id, work, { n: 1, ...x }));
  T.fix = (id, work, x) => h.must('manager', 'surgFix', { ...session(id, work, { n: 1, ...x }), at0: 1, by: 'مدیر' });
  let no = 0; T.pay = async (id, amount, part = 's', kind = 'cash') => (await h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind, pos: '', acct: '', part, amount, ...(kind === 'chq' ? { due: h.today(), no: '12345678901234' + (10 + ++no), bank: 'ملی', ctype: 'sayad' } : {}), by: 'م', note: '' }, sendId: uuid() })).id;
  T.discount = (id, op = 'on') => h.must('staff', 'm52SurgDisc', { id, op, by: 'منشی' }); T.allCash = id => h.must('staff', 'm50PayMode', { id, mode: 'cash', total: 49.5 * M, parts: { S: S0, P: P0 } });
  /* a payment corrected to another day; voided and entered again (the new one first when a refund rests on the old one) */
  const edit = (pid, x, more) => { const p = h.sql(`select * from pays where id='${pid}'`)[0]; return h.must('manager', 'payEdit', { pid, reason: 'اشتباه ثبت شده', pay: { kind: p.kind, part: p.part, amount: p.amount, due: p.due, no: p.no, bank: p.bank, ctype: p.ctype, payee: p.payee, note: '', ...x }, ...more, sendId: uuid() }); };
  T.moveDay = (pid, day) => edit(pid, {}, { day }); T.correct = (pid, x) => edit(pid, x);
  T.enterAgain = async pid => { const p = h.sql(`select * from pays where id='${pid}'`)[0], off = () => h.call('staff', 'paySet', { pid, st: 'del', note: 'اشتباه ثبت شده', by: 'م' }), r = await off(), id = await T.pay(p.plan, p.amount, p.part); if (!r.ok) { const y = await off(); if (!y.ok) throw new Error('void ' + y.error); } return id; };
  /* reception changes the treatment type; the consultant opens the agreed plan and confirms it again with total, parts and pay */
  T.type = async (id, nx, type) => { const o = h.sql(`select name, data from plans where id='${id}'`)[0], d = JSON.parse(o.data).h || {}; h.sql(`update plans set nid='', data=json_set(data,'$.h.nid','') where id<>'${id}' and json_valid(data)`); /* the files of the test have one national id */ return h.must('staff', 'queueUpdate', { id, patient: { name: o.name, nid: d.nid || '', phone: d.phone || '', age: d.age || '40', date: d.date || '', city: d.city || 'یزد', asst: '', ref: d.ref || '', nophone: d.nophone, ...nx }, type, by: 'م' }); };
  T.confirm = async (id, total, parts, more = {}, payMore = {}) => { await h.travel(1); await h.must('consultant', 'queueOpen', { id }); const o = h.sql(`select * from plans where id='${id}'`)[0], data = JSON.parse(o.data); data._v = data.updatedAt; data.updatedAt = new Date(Date.now() + h.off() * 864e5 + 1000).toISOString();
    Object.assign(data, { parts }, more); data.pay = { ...data.pay, ...payMore }; return h.must('consultant', 'confirm', { record: { id, data, name: o.name, nid: o.nid || '', status: 'planned', total, jalali: o.jalali || '', exact: 2 }, fileName: 'x.pdf', mail: null, sign: null, next: 'book', sendId: uuid() }); };
  /* the consultant only saves the changed plan: it waits for a new confirm */
  T.savePlan = async (id, total, parts) => { const o = h.sql(`select * from plans where id='${id}'`)[0], data = JSON.parse(o.data); data._v = data.updatedAt; data.updatedAt = new Date(Date.now() + h.off() * 864e5 + 1000).toISOString(); data.parts = parts;
    return h.must('consultant', 'save', { record: { id, data, name: o.name, nid: o.nid || '', status: o.status, total, jalali: o.jalali || '', exact: 2 }, sendId: uuid() }); };
  T.void = (pid, note = 'اشتباه ثبت شده') => h.must('staff', 'paySet', { pid, st: 'del', note, by: 'م' });
  T.refund = (id, amount) => h.call('consultant', 'fx4Refund', { id, amount, note: 'آزمون', by: 'م' }); T.payRefund = rid => h.call('accountant', 'refundPay', { rid, method: 'cash', by: 'ح' }); T.cancelRefund = rid => h.call('consultant', 'fx4RefundCancel', { rid, note: 'آزمون', by: 'م' });
  T.move = (from, to, amount) => h.call('staff', 'creditMove', { from, to, amount, mid: uuid().replace(/-/g, '').slice(0, 16), note: 'آزمون' }); T.undo = grp => h.call('staff', 'creditMove', { op: 'undo', grp, reason: 'آزمون' });
  T.settle = (id, refund) => h.call('staff', 'settleDone', { id, refund: refund ? { amount: refund, note: 'آزمون' } : null, pays: [], by: 'منشی', sendId: uuid() });
  T.surg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}'); T.get = async id => { const j = await h.must('consultant', 'get', { id }); return { ...j.bal, owe: j.owe }; };
  /* every place says the same; the credit and what is owed beside it are together the balance of the file */
  T.same = async (id, t, want) => {
    const b = await T.get(id), rf = h.sql(`select st, sum(amount) a from refunds where plan='${id}' group by st`), of = st => Number((rf.find(x => x.st === st) || {}).a) || 0, w = b.owe, R = await h.must('accountant', 'accReport', { from: h.today(), to: h.today() }), D = (R.debt || []).find(x => x.id === id), C = (R.cred || []).find(x => x.id === id), sum = L => (L || []).reduce((s, x) => s + x.a, 0);
    const got = Number(h.sql(`select coalesce(sum(amount),0) a from pays where plan='${id}' and st='ok'`)[0].a) - of('paid'), wait = Number(h.sql(`select coalesce(sum(amount),0) a from pays where plan='${id}' and st='wait' and kind in ('chq','tr')`)[0].a);
    const c = { rest: b.rest === b.total - got - wait, balance: b.owed - b.credit - b.creditW - b.rfHeld === b.rest, held: b.rfHeld >= 0 && b.rfHeld <= of('open') && b.rfOpen === of('open'), header: w.c === b.credit + b.creditW && w.d + sum(w.later) === b.owed && w.d === sum(w.why) && !(w.c > 0 && w.d > 0),
      debt: ((D || {}).rest || 0) === b.owed, credit: ((C || {}).credit || 0) === b.credit && ((C || {}).creditW || 0) === b.creditW, inCash: b.credit <= Math.max(0, got - of('open')), sums: R.debtSum >= b.owed && R.credSum >= b.credit, want: !want || Object.entries(want).every(([k, v]) => (k === 'later' ? sum(w.later) : k === 'now' ? w.d : b[k]) === v) };
    const y = Object.values(c).every(Boolean); if (!y || !T.quiet) T.ok(y, t, { c, want, b, D, C }); return y; };
  return T;
}
