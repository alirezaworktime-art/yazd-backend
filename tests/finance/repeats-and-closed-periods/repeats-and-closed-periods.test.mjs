// repeats-and-closed-periods.test.mjs (server): a form sent twice records money once (day work, issued cheque, payment added to an invoice, payment);
// closing a period or correcting a note leaves the voucher of a cashed cheque alone; an issued cheque undone after closing is reversed today;
// a lowered card-to-card deposit keeps its method and account. Run: WORKER=<bundle> node repeats-and-closed-periods.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start();
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const row = id => h.sql(`select * from pays where id='${id}'`)[0];
const sync = () => h.must('accountant', 'finSync', {});
const lock = d => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: d } });
const docs = (src, ref) => h.sql(`select id, no, day, st, sig from fin_doc where src='${src}' and ref='${ref}' order by no`);
const live = (src, ref) => docs(src, ref).filter(d => d.st === 'ok');
const lines = id => h.sql(`select acc, dr, cr, party from fin_line where doc='${id}' and live=1 order by dr desc`);
const net = to => J(h.sql(`select acc, sum(dr) - sum(cr) s from fin_line where live=1 and day<='${to}' group by acc having s<>0 order by acc`), 5000);
let sn = 0; const chq = async (id, amount, payee) => (await h.must('staff', 'payAdd', { id, pay: { kind: 'chq', part: 's', amount, due: h.today(), no: '12345678901234' + (10 + ++sn), bank: 'ملی', ctype: 'sayad', payee, note: 'چک', by: 'م' }, sendId: uuid() })).id;
const edit = (role, pid, pay, reason = 'اصلاح نمونه') => h.call(role, 'payEdit', { pid, reason, pay: Object.assign({ kind: 'chq', part: 's', amount: row(pid).amount, due: row(pid).due, no: row(pid).no, bank: 'ملی', ctype: 'sayad', payee: row(pid).payee, note: 'چک' }, pay), sendId: uuid() });
try {
  await h.call('accountant', 'finSync', {}); const p = await pre('نمونه بیمار یک'); let r;
  const accOf = n => h.sql(`select acc from fin_bank where kind='bank' and name='${n}'`)[0].acc, NG = accOf('نگارین'), KA = accOf('مائده سادات');

  // ---------- 1.2 / 3.4: the day a cheque was cashed
  const c1 = await chq(p, 7000000, 'نگارین'), c2 = await chq(p, 3000000, 'نگارین'), c3 = await chq(p, 2000000, 'نگارین');
  for (const c of [c1, c2]) await h.must('accountant', 'paySet', { pid: c, st: 'ok' }); await h.must('accountant', 'paySet', { pid: c3, st: 'bounce' });
  await sync(); const D0 = h.today(), v1 = live('pchq', c1), v2 = live('pchq', c2), v3 = live('pchq', c3);
  ok(v1.length === 1 && v1[0].day === D0 && lines(v1[0].id)[0].acc === NG, 'a cashed cheque goes to the account of its payee', v1);
  await h.travel(5);
  r = await edit('staff', c2, { note: 'توضیح تازه' }); await sync();
  ok(r.ok && !r.same && J(live('pchq', c2)) === J(v2), '1.2 a corrected note leaves the collection voucher (same number, same day)', docs('pchq', c2));
  r = await edit('staff', c3, { note: 'توضیح تازه' }); await sync();
  ok(r.ok && J(live('pchq', c3)) === J(v3), '1.2 the voucher of a bounced cheque does not move either', docs('pchq', c3));
  await h.must('accountant', 'paySet', { pid: c2, st: 'ok', note: 'دوباره' }); await sync();
  ok(J(live('pchq', c2)) === J(v2), '1.2 «وصول شد» pressed again on a cashed cheque does not move it', docs('pchq', c2));
  r = await edit('staff', c2, { amount: 3500000 }); await sync(); let v = live('pchq', c2);
  ok(r.ok && v.length === 1 && v[0].day === D0 && lines(v[0].id)[0].dr === 3500000 && lines(v[0].id)[0].acc === NG, '1.2 a corrected amount reaches the collection voucher, on the day it was cashed', { v, l: v[0] && lines(v[0].id) });
  r = await edit('staff', c2, { payee: 'مائده سادات' }); await sync(); v = live('pchq', c2);
  ok(r.ok && v.length === 1 && v[0].day === D0 && lines(v[0].id)[0].acc === KA, '1.2 a corrected payee moves it to that account, same day', v);
  await h.must('accountant', 'paySet', { pid: c3, st: 'ok' }); await sync(); v = live('pchq', c3);
  ok(v.length === 1 && v[0].day === h.today(), '1.2 a cheque cashed later has the day it was cashed', v);

  // ---------- 1.1: closing a period
  await lock(D0); const n0 = net(D0), all0 = J(h.sql(`select id, st from fin_doc where day<='${D0}' order by id`), 1e6);
  await h.must('consultant', 'payAdd', { id: p, pay: { kind: 'cash', part: 's', amount: 200000, by: 'م', note: '' }, sendId: uuid() }); await sync();
  ok(net(D0) === n0 && J(h.sql(`select id, st from fin_doc where day<='${D0}' order by id`), 1e6) === all0, '1.1 closing the period changes no voucher in it', { was: n0, now: net(D0) });
  ok(J(live('pchq', c1)) === J(v1), '1.1 the cashed cheque stays in the account of its payee', docs('pchq', c1));
  r = await edit('manager', c1, { note: 'توضیح مدیر' }); await sync();
  ok(r.ok && J(live('pchq', c1)) === J(v1), '1.1 a note corrected by the manager after closing leaves it too', docs('pchq', c1));
  r = await edit('manager', c1, { payee: 'مائده سادات' }); await sync(); await sync(); v = live('pchq', c1);
  ok(r.ok && net(D0) === n0 && v.length === 2 && v[1].day === h.today() && lines(v[1].id)[0].acc === KA && live('pchr', c1).length === 1, '1.1 a payee corrected by the manager after closing is followed today, once; the closed period stays', docs('pchq', c1));
  await lock('');

  // ---------- 1.3: «کار امروز» twice
  const svc = h.sql(`select id from fin_svc where name='معاینه'`)[0].id, w = { plan: p, op: 'add', svc, qty: '1', sendId: uuid() };
  const W = await Promise.all([h.call('staff', 'finXlWork', w), h.call('staff', 'finXlWork', w)]); await h.call('staff', 'finXlWork', w);
  const auto = () => JSON.parse(h.sql(`select lines from fin_inv where plan='${p}' and st='ok'`)[0].lines).filter(l => l.svc === svc).reduce((s, l) => s + Number(l.qty), 0);
  ok(W.every(x => x.ok) && W.every(x => x.works.length === 1) && h.sql(`select count(*) n from xl_work where plan='${p}'`)[0].n === 1 && auto() === 1, '1.3 one work and one invoice line for a repeated form', W);
  await h.must('staff', 'finXlWork', Object.assign({}, w, { sendId: uuid() })); ok(auto() === 2, '1.3 a second form is a second work');

  // ---------- 1.6: a lowered card-to-card deposit
  { const q = await pre('نمونه بیمار بیعانه');
    await h.must('consultant', 'payAdd', { id: q, pid: 'dep-' + q.slice(0, 36) + '-f', pay: { kind: 'card', pos: '', acct: 'K10', part: 's', amount: 10000000, by: 'مشاور', note: 'بیعانه' }, sendId: uuid() });
    const a = h.sql(`select * from pays where plan='${q}'`)[0];
    r = await h.call('consultant', 'depEdit', { id: q, amount: 6000000, prev: 10000000, pay: { kind: 'cash', by: 'مشاور' }, sendId: uuid() });
    const L = h.sql(`select * from pays where plan='${q}' and st<>'del'`), b = L[0] || {};
    ok(r.ok && L.length === 1 && b.amount === 6000000 && a.meth === 'xfer' && b.meth === 'xfer' && b.acct === 'K10' && b.pos === a.pos && b.note === a.note && b.at === a.at, '1.6 only the amount changes: card-to-card, K10, the note and the day stay', { r, a, b });
    r = await h.call('consultant', 'depEdit', { id: q, amount: 5000000, prev: 6000000, pay: { kind: 'cash', by: 'مشاور' }, sendId: uuid() }); const c = h.sql(`select * from pays where plan='${q}' and st<>'del'`);
    ok(r.ok && c.length === 1 && c[0].amount === 5000000 && c[0].note === a.note && c[0].acct === 'K10', '1.6 also when it is lowered again', c); }

  // ---------- 3.8: one cheque issued twice
  const bk = h.sql(`select id from fin_bank where kind='bank' and name='نگارین'`)[0].id, bk2 = h.sql(`select id from fin_bank where kind='bank' and name='مائده سادات'`)[0].id;
  const iss = (no, o = {}, sendId = uuid()) => h.call('accountant', 'finChqo', { op: 'new', c: Object.assign({ no, bank: bk, amount: 1000000, day: h.today(), due: h.today(), acc: '2101', party: 'v:نمونه', pname: 'نمونه', note: '' }, o), sendId });
  const sid = uuid(), I = [await iss('77', {}, sid), await iss('77', {}, sid)], cnt = no => h.sql(`select count(*) n from fin_chqo where no='${no}'`)[0].n;
  ok(I[0].ok && I[1].ok && I[0].id === I[1].id && cnt('77') === 1 && live('chqo', I[0].id).length === 1, '3.8 the same form twice issues one cheque and one voucher', I);
  r = await iss('۷۷'); ok(r.ok === false && /۷۷|77/.test(r.error) && cnt('77') === 1 && cnt('۷۷') === 0, '3.8 the same number of the same bank is refused', r);
  r = await iss('77', { bank: bk2 }); ok(r.ok, '3.8 the same number of another bank is another cheque', r);
  await h.must('accountant', 'finChqo', { op: 'void', id: r.id }); r = await iss('77', { bank: bk2 }); ok(r.ok, '3.8 a voided number can be issued again', r);
  const e1 = await iss(''), e2 = await iss(''); ok(e1.ok && e2.ok, '3.8 cheques without a number are not compared', [e1, e2]);

  // ---------- 3.6: undo / void after closing
  const x1 = (await iss('81')).id, x2 = (await iss('82')).id, x3 = (await iss('83')).id; for (const x of [x1, x3]) await h.must('accountant', 'finChqo', { op: 'paid', id: x, day: h.today() });
  const D1 = h.today(); await sync(); await lock(D1);
  r = await h.call('accountant', 'finChqo', { op: 'undo', id: x1 }); ok(r.ok === false && /بسته/.test(r.error) && h.sql(`select st from fin_chqo where id='${x1}'`)[0].st === 'paid', '3.6 no open day yet: refused, nothing changed', r);
  await h.travel(3); const n1 = net(D1), T = h.today(), nT = net(T);
  const chst = x => h.sql(`select st from fin_chqo where id='${x}'`)[0].st;
  r = await h.call('accountant', 'finChqo', { op: 'undo', id: x1 }); ok(r.ok && chst(x1) === 'wait' && net(D1) === n1 && live('chqp', x1).length === 1, '3.6 undo: the closed period keeps its voucher', r);
  v = live('chqr', x1); ok(v.length === 1 && v[0].day === T && lines(v[0].id).length === 2 && lines(v[0].id)[0].acc === accOf('نگارین') && lines(v[0].id)[0].dr === 1000000, '3.6 the reversing voucher is on today', v);
  r = await h.call('accountant', 'finChqo', { op: 'paid', id: x1, day: T }); ok(r.ok && net(T) === nT, '3.6 paid again: the totals are as before the undo', r);
  r = await h.call('accountant', 'finChqo', { op: 'undo', id: x1 }); ok(r.ok && live('chqr', x1).length === 1 && live('chqp', x1).length === 1, '3.6 an undo inside the open period voids that voucher', docs('chqp', x1));
  for (const [x, op, st] of [[x1, 'void', 'void'], [x2, 'bounce', 'bounce']]) { r = await h.call('accountant', 'finChqo', { op, id: x }); ok(r.ok && chst(x) === st && net(D1) === n1, '3.6 ' + op + ': the closed period does not change', r); }
  ok(h.sql(`select coalesce(sum(dr)-sum(cr),0) s from fin_line where live=1 and party in ('c:${x1}','c:${x2}')`)[0].s === 0, '3.6 nothing is left owed on the two cheques');
  await lock('');

  // ---------- 3.7: a payment added while editing an invoice
  { const day = h.today(), S2 = h.sql(`select id from fin_svc where name='خرید ژل'`)[0].id, inv = { id: '', sendId: uuid(), day, plan: '', pname: 'نمونه آزاد', phone: '09130000000', lines: [{ svc: S2, payee: 'py0', qty: 1, price: '3000000' }], discC: 0, discD: 0, parts: 0, note: '', pays: [{ kind: 'cash', amount: 500000, part: 's' }] };
    r = await h.call('accountant', 'finInvSave', { inv }); const id = r.id, P = () => h.sql(`select id, amount from pays where id like 'iv-${String(id).slice(0, 36)}-%' and st<>'del' order by id`), sum = () => P().reduce((s, x) => s + x.amount, 0);
    ok(r.ok && sum() === 500000, '3.7 a new invoice with a payment', r);
    r = await h.call('accountant', 'finInvSave', { inv }); ok(r.ok && r.dup && sum() === 500000, '3.7 the new form again adds nothing', r);
    r = await h.call('accountant', 'finInvSave', { inv: Object.assign({}, inv, { pays: [{ kind: 'cash', amount: 900000, part: 's' }] }) }); ok(r.ok === false && /۵۰۰/.test(r.error) && sum() === 500000, '3.7 the new form again with another payment is told, not silently dropped', r);
    r = await h.call('accountant', 'finInvSave', { inv: Object.assign({}, inv, { pays: inv.pays.concat([{ kind: 'cash', amount: 900000, part: 's' }]) }) }); ok(r.ok === false && sum() === 500000, '3.7 and with one more payment', r);
    const e = Object.assign({}, inv, { id, sendId: uuid(), pays: [{ kind: 'cash', amount: 1000000, part: 's' }] });
    r = await h.call('accountant', 'finInvSave', { inv: e }); await h.travel(0); const r2 = await h.call('accountant', 'finInvSave', { inv: e });
    ok(r.ok && r2.ok && sum() === 1500000, '3.7 the edit sent twice adds its payment once', { r, r2, P: P() });
    r = await h.call('accountant', 'finInvSave', { inv: Object.assign({}, e, { pays: [{ kind: 'cash', amount: 2000000, part: 's' }] }) }); ok(r.ok === false && /۱٬۰۰۰٬۰۰۰/.test(r.error) && sum() === 1500000, '3.7 the same edit with another amount is told the first is recorded', r);
    r = await h.call('accountant', 'finInvSave', { inv: Object.assign({}, e, { sendId: uuid() }) }); ok(r.ok && sum() === 2500000, '3.7 a newly opened form adds its own payment', P());
    // the payment changed in another field, taken out, or voided between the two sends
    const mk = (pname, pays) => Object.assign({}, inv, { sendId: uuid(), pname, pays }), PL = i => h.sql(`select id, amount, no, st from pays where id like 'iv-${i.slice(0, 36)}-%' order by id`), send = inv => h.call('accountant', 'finInvSave', { inv });
    const cq = no => [{ kind: 'chq', amount: 700000, part: 's', due: day, no, bank: 'ملی' }], n1 = mk('نمونه چک', cq('11')), i1 = (await send(n1)).id, e1 = Object.assign({}, n1, { id: i1, sendId: uuid(), pays: cq('33') });
    r = await send(Object.assign({}, n1, { pays: cq('22') })); ok(r.ok === false && PL(i1).length === 1, '3.7 a new form again with another cheque number is told', r);
    r = await send(e1); const r3 = await send(e1), r4 = await send(Object.assign({}, e1, { pays: cq('44') })); ok(r.ok && r3.ok && r4.ok === false && PL(i1).length === 2, '3.7 an edit again with another cheque number is told', { r3, r4, P: PL(i1) });
    r = await send(Object.assign({}, e1, { pays: [] })); ok(r.ok === false && PL(i1).length === 2, '3.7 an edit again without its payment is told that it is recorded', r);
    r = await send(Object.assign({}, n1, { pays: [] })); ok(r.ok === false && PL(i1).length === 2, '3.7 a new form again without its payment too', r);
    r = await send(Object.assign({}, n1, { id: i1, sendId: uuid(), pays: [] })); ok(r.ok && PL(i1).length === 2, '3.7 a newly opened form without a payment is saved', r);
    const kp = h.sql(`select id from fin_bank where kind='pos' limit 1`)[0].id, n2 = mk('نمونه کارت', [{ kind: 'card', amount: 300000, part: 's', pos: kp }, { kind: 'card', acct: 'K10', amount: 400000, part: 's' }]), i2 = (await send(n2)).id; r = await send(n2); ok(r.ok && r.dup && PL(i2).length === 2, '3.7 card payments: the same form again is a repeat', r);
    const e2 = Object.assign({}, n2, { id: i2, sendId: uuid(), pays: [{ kind: 'cash', amount: 100000, part: 's' }] }); await send(e2); const pv = PL(i2).find(z => z.amount === 100000).id; await h.must('accountant', 'paySet', { pid: pv, st: 'del', note: 'نمونه' });
    r = await send(e2); ok(r.ok === false && /باطل/.test(r.error) && PL(i2).length === 3, '3.7 the payment voided in between: told, not answered as recorded', r); }

  // ---------- 5.2: the amount changed between two sends
  { const s = uuid(), add = (amount, o = {}) => h.call('staff', 'payAdd', { id: p, pay: Object.assign({ kind: 'cash', part: 's', amount, by: 'م', note: '' }, o), sendId: s }), n = () => h.sql(`select count(*) n, sum(amount) s from pays where plan='${p}' and st<>'del'`)[0], a = n();
    r = await add(1000000); const same = await add('۱٬۰۰۰٬۰۰۰'); ok(r.ok && same.ok && same.id === r.id && r.sent === undefined && n().s === a.s + 1000000, '5.2 the same payment again is one payment', { r, same });
    const o = await add(5000000); ok(o.ok === false && /۱٬۰۰۰٬۰۰۰/.test(o.error) && n().n === a.n + 1 && n().s === a.s + 1000000, '5.2 another amount: told that 1,000,000 is recorded, nothing written', o);
    const k = await add(1000000, { kind: 'card', acct: 'K10' }); ok(k.ok === false && n().n === a.n + 1, '5.2 another method is told too', k); }
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
