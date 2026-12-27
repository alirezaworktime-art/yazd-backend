// referral-after-any-payment.test.mjs (server): the referral to surgery asks a reason only of a patient who has paid nothing for the surgery; any recorded money (cash or a cheque
// in hand) makes it free for reception and the consultant (the manager sees reports only), in every way of referring; the rest stays a debt and is asked for, with its reason, at the discharge.
// Run: node scripts/run-test.mjs tests/plans/referral-after-any-payment/referral-after-any-payment.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 600))); if (!c) bad++; };
const h = await start(), OLD = REC.queueAdd[0].req.id;
const plan = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); return id; };
const pay = (id, amount, x = {}) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '', ...x }, sendId: uuid() });
const chq = { kind: 'chq', due: h.today(), no: '7001', bank: 'ملی', ctype: 'sayad', payee: 'نگارین' };
const refer = (id, role = 'staff', x = {}) => h.call(role, 'toSurgery', { id, ...x }), sent = id => h.sql(`select queue from plans where id='${id}'`)[0].queue === 'surgery';
const tasks = id => h.sql(`select kind from tasks where plan='${id}' and kind in ('collect','payok') and done=0`).map(x => x.kind);
const owed = async id => { const w = (await h.must('staff', 'get', { id })).owe || {}; return w.d + ((w.later || []).find(x => x.k === 'pre') || { a: 0 }).a; } /* today, or before the surgery */, bal = async id => (await h.must('staff', 'get', { id })).bal;
const asks = r => r.ok === false && /هنوز هیچ پولی ثبت نشده/.test(r.error || '');
const surg = async id => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q); };
try {
  // nothing paid
  const a = await plan('بیمار بی‌پرداخت'); let r = await refer(a);
  ok(asks(r) && /^تسویه‌ی مالی بیمار انجام نشده/.test(r.error) && !sent(a), 'nothing paid: reception is asked (the first words open the sheet of a 2.7.0 page too)', r);
  r = await refer(a, 'consultant'); ok(asks(r) && r.needAck && /^ACK\|\d+\|surg\|/.test(r.error), 'nothing paid: the consultant is asked for the reason', r);
  r = await h.call('staff', 'sendDoc', { id: a, kind: 'surg', by: 'م' }); ok(asks(r) && !sent(a), 'nothing paid: «ارجاع به پزشک» asks too', r);
  ok((await bal(a)).surgPaid === 0, 'the file says that nothing is paid');
  // money that does not count
  const v = await pay(a, 5e6); await h.must('staff', 'paySet', { pid: v.id, st: 'del', note: 'اشتباه' }); ok(asks(await refer(a)), 'a voided payment does not count');
  const c = await pay(a, 5e6, chq); h.sql(`update pays set st='bounce' where id='${c.id}'`); ok(asks(await refer(a)), 'a bounced cheque does not count');
  await pay(a, 2e6, { part: 'p' }); ok(asks(await refer(a)), 'money of the prosthesis part is separate and does not count');
  r = await h.must('staff', 'q9Allow', { id: a, reason: 'با تأیید مدیر آزمون', sendId: uuid() }); ok(r.short > 0, 'the written reason is stored', r); r = await refer(a); ok(r.ok && sent(a) && tasks(a).includes('collect'), 'with the reason he is referred and «وصول» stays for reception', { r, t: tasks(a) });
  // any payment
  const b = await plan('بیمار پرداخت اندک'), d0 = await owed(b); await pay(b, 1000000); const d1 = await owed(b);
  ok(d0 - d1 === 1000000 && d1 > 0, 'one million paid: the rest is still owed, exactly', { d0, d1 }); ok((await bal(b)).surgPaid === 1, 'the file says that he has paid');
  r = await refer(b); ok(r.ok && sent(b) && !tasks(b).length, 'reception refers without any question', { r, t: tasks(b) }); ok(await owed(b) === d1, 'the debt has not changed by the referral', await owed(b));
  const e = await plan('بیمار فقط یک چک'); await pay(e, 5e6, chq); r = await refer(e, 'consultant'); ok(r.ok && sent(e), 'a cheque in hand counts; the consultant refers', r);
  const f = await plan('بیمار یک تومان'); await pay(f, 1); r = await refer(f); ok(r.ok && sent(f), 'the smallest payment counts', r);
  const g = await plan('بیمار ارجاع مستقیم'); await pay(g, 1000000); r = await h.call('staff', 'sendDoc', { id: g, kind: 'surg', by: 'م' }); ok(r.ok && sent(g), '«ارجاع به پزشک» is free too', r);
  // a full refund: nothing is paid again
  const k = await plan('بیمار پول برگشته'); await pay(k, 3e6); h.sql(`insert into refunds (id,plan,name,amount,st,at) values ('rf-${uuid().slice(0, 8)}','${k}','x',3000000,'paid','${new Date().toISOString()}')`); ok(asks(await refer(k)), 'money given back does not count');
  // after the surgery the debt is asked for at the discharge
  await surg(b); h.sql(`update plans set data=json_set(data,'$.h.file','8811') where id='${b}'`); h.sql(`insert into rxlog (id,plan,at,by) values ('rx-${uuid().slice(0, 6)}','${b}','${new Date().toISOString()}','x')`);
  const due = await owed(b); r = await h.call('staff', 'discharge', { id: b, care: true, note: '', by: 'م' }); const m = /^ACK\|(\d+)\|dis\|/.exec(r.error || '');
  ok(r.ok === false && r.needAck && m && Number(m[1]) === due, 'discharge with surgery money owed: the reason is asked, with exactly the debt of the file', { r, due });
  r = await h.call('staff', 'discharge', { id: b, care: true, note: '', by: 'م', payAck: 'بقیه را هفته‌ی بعد می‌دهد' }); ok(r.ok && tasks(b).includes('collect') && await owed(b) === due, 'discharged with the reason; the debt and «وصول» stay', { r, t: tasks(b) });
} catch (x) { bad++; console.log('ERR', String(x && x.stack || x).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
