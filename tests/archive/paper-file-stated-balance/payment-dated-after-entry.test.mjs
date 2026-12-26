// payment-dated-after-entry.test.mjs (server): a paper file that says «حساب تسویه است» or gives a remaining debt. Days after it was entered the patient
// pays and the payment is recorded with an earlier date (yesterday): it lowers the debt like the same payment recorded on its own day, and it is cash of
// that day in the books. Money dated before the day the file was entered is still an «earlier payment». Run: node scripts/run-test.mjs <this file>
import { open, M, uuid } from './setup.mjs';
const { h, ok, day, pay, paper, resave, bal, payAdd, end, fail } = await open();
try {
  const A = await paper('نمونه مانده‌دار', 10 * M, [[5 * M, -30]], { rem: '2000000' }), B = await paper('نمونه مانده‌دار دو', 10 * M, [[5 * M, -30]], { rem: '2000000' });
  const C = await paper('نمونه تسویه', 10 * M, [[5 * M, -30]], { settled: true }), E = await paper('نمونه بی‌علامت', 10 * M, [[5 * M, -30]]), F = await paper('نمونه قبل از ورود', 10 * M, [[5 * M, -30]], { rem: '2000000' });
  let b = await bal(A.id); ok(b.rest === 2 * M && b.listDebt === 2 * M, 'entered: the file states a remaining debt of 2,000,000', b);
  b = await bal(C.id); ok(b.rest === 0 && b.credit === 0, 'entered: the settled file owes nothing', b);
  const entry = h.today(); await h.travel(5); const yd = day(-1);
  // ---- paid 2,000,000 five days after the file was entered, recorded with yesterday's date
  let r = await payAdd(A.id, 2 * M, { day: yd }); ok(r.ok && r.past === yd, 'remaining-debt file: payment recorded with yesterday\'s date', r);
  b = await bal(A.id); ok(b.rest === 0 && b.listDebt === 0 && b.credit === 0, 'the debt of 2,000,000 is paid', b);
  r = await payAdd(B.id, 2 * M); const b2 = await bal(B.id); ok(r.ok && b2.rest === b.rest && b2.total === b.total && b2.paid === b.paid, 'the same as when it is recorded on its own day', [b, b2]);
  r = await payAdd(C.id, 2 * M, { day: yd }, 'accountant'); b = await bal(C.id); ok(r.ok && b.credit === 2 * M && b.listCredit === 2 * M, 'settled file: the payment is a credit of 2,000,000', b);
  r = await payAdd(E.id, 2 * M, { day: yd }); b = await bal(E.id); ok(r.ok && b.rest === 3 * M, 'file that states nothing: debt 3,000,000 as before', b);
  const row = h.sql(`select id, kind, st, note from pays where plan='${A.id}' and at like '${yd}%'`)[0]; ok(row && row.kind === 'cash' && row.st === 'ok', 'it is stored as cash of that day, not as an earlier payment', row);
  await h.call('accountant', 'finSync', {}); const L = h.sql(`select l.acc, l.dr, d.day from fin_line l join fin_doc d on d.id=l.doc where d.ref='${row.id}' and l.live=1 and l.dr>0`);
  ok(L.length === 1 && L[0].acc === '1101' && L[0].dr === 2 * M && L[0].day === yd, 'books: cash account of that day', L);
  // ---- money dated on the day the file was entered counts the same way; money dated before that day is an earlier payment as before
  const G = await paper('نمونه روز ورود', 10 * M, [[5 * M, -30]], { rem: '2000000' }); await h.travel(2);
  r = await payAdd(G.id, 1 * M, { day: day(-2) }); b = await bal(G.id); ok(r.ok && b.rest === 1 * M, 'dated on the entry day itself: lowers the debt', b);
  r = await payAdd(F.id, 1 * M, { day: day(-20) }); b = await bal(F.id); ok(r.ok && b.rest === 2 * M, 'dated before the file was entered: an earlier payment, the stated debt stays 2,000,000', b);
  ok(h.sql(`select kind from pays where plan='${F.id}' and at like '${day(-20)}%'`)[0].kind === 'arc', 'and it is stored as an earlier payment');
  // ---- the paper form: its «earlier payments» are those made before the file was entered
  const late = pay(1 * M, -1), g = await h.call('staff', 'get', { id: E.id });
  const cur = (g.pays || []).filter(p => p.kind === 'arc' && p.st !== 'del').map(p => ({ id: p.id, amount: p.amount, day: String(p.at).slice(0, 10), meth: p.meth || 'cash', note: '', upd: p.upd }));
  const send = pays => resave(E, { pays: pays.map(p => ({ id: p.id, amount: p.amount, day: p.day, meth: p.meth, note: '' })), pays0: cur });
  r = await send(cur.concat(late)); ok(r.ok === false && /مالی بیماران/.test(r.error || ''), 'form: a new «earlier payment» dated after the entry day is refused and sent to the payments tab', r);
  ok(h.sql(`select count(*) n from pays where id='${late.id}'`)[0].n === 0, 'nothing of it is stored');
  r = await send([Object.assign({}, cur[0], { day: day(-1) })]); ok(r.ok === false && /مالی بیماران/.test(r.error || ''), 'form: moving an earlier payment to a date after the entry day is refused', r);
  const early = pay(1 * M, -40); r = await send(cur.concat(early)); ok(r.ok, 'form: an earlier payment dated before the entry day is saved as before', r);
  b = await bal(E.id); ok(b.rest === 2 * M, 'and it lowers the debt of the file that states nothing (10 − 5 − 2 − 1)', b);
  // ---- a payment that an earlier version stored as an «earlier payment» with a date after the entry day keeps its place: nothing recorded is recounted
  const O = await paper('نمونه ثبت قدیم', 10 * M, [[5 * M, -30]], { rem: '2000000' }); await h.travel(3);
  h.sql(`insert into pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos,meth) values ('old-${uuid().slice(0, 8)}','${O.id}','نمونه ثبت قدیم','arc','s',1000000,'','','','ok','${day(-1)}T08:30:00.000Z','منشی','پرداخت قبلی (نقد)','${new Date().toISOString()}','','cash')`);
  r = await payAdd(O.id, 500000); b = await bal(O.id); ok(r.ok && b.rest === 1500000, 'a row stored that way before stays counted as it was (2,000,000 stated − 500,000 paid today)', b);
} catch (e) { fail(e) }
end();
