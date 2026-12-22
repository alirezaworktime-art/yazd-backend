// bank-rename-and-invoice-guards.test.mjs (server): renaming or deactivating a bank account moves no collected cheque; editing an account does not change
// the default bank; an invoice whose receipt backs a refund is not voided; an invoice saved by someone else since the form was opened is not overwritten.
// Run: WORKER=<bundle> node bank-rename-and-invoice-guards.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start();
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const row = id => h.sql(`select * from pays where id='${id}'`)[0];
const sync = () => h.must('accountant', 'finSync', {});
const docs = ref => h.sql(`select id, no, day, st, sig from fin_doc where src='pchq' and ref='${ref}' order by no`), live = ref => docs(ref).filter(d => d.st === 'ok');
const accs = ref => live(ref).map(d => h.sql(`select acc from fin_line where doc='${d.id}' and live=1 and dr>0`)[0].acc).join();
const bank = n => h.sql(`select * from fin_bank where kind='bank' and name='${n}'`)[0];
const save = (b, x) => h.must('accountant', 'finCatSave', { t: 'bank', x: Object.assign({ id: b.id, name: b.name, kind: 'bank', accno: b.accno, active: !!b.active }, x) });
let sn = 0; const chq = async (id, amount, payee) => (await h.must('staff', 'payAdd', { id, pay: { kind: 'chq', part: 's', amount, due: h.today(), no: '12345678901234' + (10 + ++sn), bank: 'ملی', ctype: 'sayad', payee, note: 'چک', by: 'م' }, sendId: uuid() })).id;
const cashed = async (...a) => { const c = await chq(...a); await h.must('accountant', 'paySet', { pid: c, st: 'ok' }); return c };
const edit = (pid, pay) => h.must('accountant', 'payEdit', { pid, reason: 'اصلاح نمونه', pay: Object.assign({ kind: 'chq', part: 's', amount: row(pid).amount, due: row(pid).due, no: row(pid).no, bank: 'ملی', ctype: 'sayad', payee: row(pid).payee, note: 'چک' }, pay), sendId: uuid() });
const N = 'نگارین', M = 'مائده سادات';
try {
  await h.call('accountant', 'finSync', {}); const p = await pre('نمونه بیمار یک'); let r;
  const NG = bank(N).acc, KA = bank(M).acc;

  // ---------- 9.1: renamed / deactivated
  const c1 = await cashed(p, 5000000, N), c2 = await cashed(p, 4000000, M); await sync(); const v1 = J(live(c1)), v2 = J(live(c2));
  ok(accs(c1) === NG && accs(c2) === KA, 'collected cheques are on the accounts of their payees', [accs(c1), accs(c2)]);
  await save(bank(N), { name: 'نگارین تازه' }); await sync(); ok(J(live(c1)) === v1 && docs(c1).length === 1, '9.1 a renamed account keeps the voucher', docs(c1));
  await save(bank(M), { active: false }); await sync(); ok(J(live(c2)) === v2 && docs(c2).length === 1, '9.1 a deactivated account keeps it too', docs(c2));
  await edit(c1, { amount: 5500000 }); await edit(c2, { amount: 4500000 }); await sync(); await sync();
  ok(accs(c1) === NG && accs(c2) === KA && docs(c1).length === 2 && docs(c2).length === 2, '9.1 a corrected amount is posted again on the same account', [docs(c1), docs(c2)]);
  const c3 = await cashed(p, 1000000, N); await sync(); ok(accs(c3) === NG, '9.1 a later cheque in the old name goes to the renamed account', accs(c3));
  const c4 = await cashed(p, 1100000, M); await sync(); ok(accs(c4) === '110301', '9.1 a new cheque does not go to a deactivated account', accs(c4));
  await save(bank(M), { active: true }); await sync(); ok(accs(c4) === '110301' && docs(c4).length === 1 && accs(c2) === KA, '9.1 activating it again moves nothing', docs(c4));
  await h.must('accountant', 'finCatSave', { t: 'bank', x: { name: N, kind: 'bank' } }); const N2 = bank(N).acc;
  await edit(c3, { amount: 1200000 }); const c5 = await cashed(p, 1300000, N); await sync();
  ok(N2 !== NG && accs(c3) === NG && accs(c5) === N2, '9.1 a new account with the old name takes new cheques only', [accs(c3), accs(c5)]);
  await edit(c3, { payee: M }); await sync(); ok(accs(c3) === KA, '9.1 a corrected payee still moves the cheque', accs(c3));

  // ---------- 9.2: the default bank
  const main = h.sql(`select rowid r, * from fin_bank where id='bank-main'`)[0]; await save(main, { accno: '123' });
  const m2 = h.sql(`select rowid r, * from fin_bank where id='bank-main'`)[0]; ok(m2.r === main.r && m2.accno === '123' && m2.acc === '110301' && m2.active === 1, '9.2 the edited row keeps its place', m2);
  const d1 = await cashed(p, 8000000, ''); await sync(); ok(accs(d1) === '110301', '9.2 a cheque with no payee still goes to the first bank', accs(d1));
  const pos = await h.must('staff', 'posList', {}), k0 = pos.items[0]; await h.must('manager', 'posSave', { x: { id: k0.id, name: k0.name } }); ok(J((await h.must('staff', 'posList', {})).items) === J(pos.items), '9.2 the card readers keep their order');

  const BM = () => h.sql(`select * from fin_bank where id='bank-main'`)[0]; await save(BM(), { active: false }); await edit(d1, { amount: 8100000 }); await sync();
  ok(accs(d1) === '110301' && docs(d1).length === 2, '9.1 a corrected amount stays on the default bank it was collected into, though another bank is the default now', docs(d1));
  await edit(d1, { payee: M }); await sync(); ok(accs(d1) === KA, '9.1 with a payee it goes to the account of that payee', accs(d1));
  await save(BM(), { active: true }); await edit(d1, { payee: '' }); await sync(); ok(accs(d1) === '110301', '9.1 and without one back to the default bank', accs(d1));

  // ---------- 9.1: an account given to another payee of the list
  const X = 'مبینا سادات', XA = bank(X).acc, e1 = await cashed(p, 2000000, X); await sync(); await save(bank(M), { active: false }); await save(bank(X), { name: M });
  const e2 = await cashed(p, 2100000, X), e3 = await cashed(p, 2200000, M); await edit(e1, { amount: 2050000 }); await sync();
  ok(accs(e1) === XA && accs(e2) === '110301' && accs(e3) === XA, '9.1 an account now in the name of another payee takes no new cheque in its old name', [accs(e1), accs(e2), accs(e3)]);

  // ---------- 9.10: voiding an invoice whose receipt was refunded
  const svc = h.sql(`select id from fin_svc where name='معاینه'`)[0].id, day = h.today();
  const inv = (plan, o) => Object.assign({ id: '', sendId: uuid(), day, plan, lines: [{ svc, payee: 'py0', qty: 1, price: 1000000 }], discC: 0, discD: 0, parts: 0, note: '', pays: [] }, o);
  const sinv = (x, role = 'accountant') => h.call(role, 'finInvSave', { inv: x }), I = id => h.sql(`select * from fin_inv where id='${id}'`)[0], paid = q => h.sql(`select coalesce(sum(amount),0) s from pays where plan='${q}' and st='ok'`)[0].s;
  const q = await pre('نمونه بیمار دو'), T = Number(h.sql(`select total from plans where id='${q}'`)[0].total);
  r = await sinv(inv(q, { pays: [{ kind: 'cash', amount: T + 10000000, part: 's' }] })); const i1 = r.id; ok(r.ok, 'an invoice with a receipt', r);
  const i0 = (await sinv(inv(q, { lines: [{ svc, payee: 'py0', qty: 1, price: 200000 }], note: 'بی‌دریافت' }))).id;
  r = await h.must('accountant', 'fx4Refund', { id: q, amount: 8000000, note: 'اضافه پرداخت', sendId: uuid() }); const rid = h.sql(`select id from refunds where plan='${q}'`)[0].id;
  const st = () => J([I(i1), h.sql(`select id, st, amount from pays where plan='${q}'`), h.sql(`select id, st from fin_doc where ref='${i1}'`)], 1e5), s0 = st();
  r = await h.call('accountant', 'finInvVoid', { iid: i1, note: 'اشتباه' }); ok(r.ok === false && /استرداد/.test(r.error) && st() === s0, '9.10 refused while an open refund relies on its receipt; nothing changes', r);
  await h.must('accountant', 'refundPay', { rid, method: 'cash' }); ok(h.sql(`select st from refunds where id='${rid}'`)[0].st === 'paid', 'the refund is paid');
  r = await h.call('accountant', 'finInvVoid', { iid: i1, note: 'اشتباه' }); ok(r.ok === false && /استرداد/.test(r.error) && st() === s0 && paid(q) === T + 10000000, '9.10 refused after the refund was paid', r);
  r = await h.call('accountant', 'finInvVoid', { iid: i0, note: 'اشتباه' }); ok(r.ok && I(i0).st === 'void', '9.10 an invoice without a receipt of the same file is voided', r);
  await h.must('accountant', 'payAdd', { id: q, pay: { kind: 'cash', part: 's', amount: 8000000, by: 'م', note: '' }, sendId: uuid() });
  r = await h.call('accountant', 'finInvVoid', { iid: i1, note: 'اشتباه' }); ok(r.ok && r.pays === 1 && I(i1).st === 'void' && paid(q) === 8000000, '9.10 voided with its receipt when other money covers the refund', r);

  // ---------- 9.11: two forms open on one invoice
  const u = await pre('نمونه بیمار سه'), i2 = (await sinv(inv(u, {}))).id, at0 = I(i2).at, form = o => inv(u, Object.assign({ id: i2, at: at0 }, o));
  const a = form({ discC: 200000 }); r = await sinv(a); ok(r.ok && r.net === 800000, 'the first form saves its discount', r); const w1 = J(I(i2), 1e5);
  r = await sinv(form({ note: 'یادداشت', pays: [{ kind: 'cash', amount: 100000, part: 's' }] })); ok(r.ok === false && /عوض شده/.test(r.error) && J(I(i2), 1e5) === w1 && paid(u) === 0, '9.11 the older form is refused and records nothing', r);
  r = await sinv(a); ok(r.ok && I(i2).net === 800000, '9.11 the first form sent again (its answer was lost) is accepted', r);
  r = await sinv(form({ at: I(i2).at, discC: 200000, note: 'یادداشت' })); ok(r.ok && I(i2).net === 800000 && I(i2).note === 'یادداشت', '9.11 a form opened now is saved', r);
  r = await sinv(a); ok(r.ok === false && I(i2).note === 'یادداشت', '9.11 the first form is refused once another one was saved after it', r);
  const L = await h.must('accountant', 'finXlForm', { id: u, day }); ok(L.inv.length === 1 && L.inv[0].at === I(i2).at, 'the form «1» gets the same stamp', L.inv);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
