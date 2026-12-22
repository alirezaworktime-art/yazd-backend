// received-cheque-closed-period.test.mjs (server): a patient's cheque cashed (or bounced) in a period that is closed now, and bounced, set back to waiting,
// corrected or changed to another payment afterwards: the reversing voucher is on today, once, and the closed period stays as it was.
// Run: WORKER=<bundle> node received-cheque-closed-period.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const J = (x, n = 900) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start();
const row = id => h.sql(`select * from pays where id='${id}'`)[0];
const sync = async () => { for (let i = 0; i < 3; i++) await h.must('accountant', 'finSync', {}) };
const lock = d => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: d } });
const live = (src, ref) => h.sql(`select id, no, day, st, sig from fin_doc where src='${src}' and ref='${ref}' and st='ok' order by no`);
const net = (acc, ref) => Number(h.sql(`select coalesce(sum(l.dr-l.cr),0) s from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and l.acc like '${acc}%' and d.ref='${ref}'`)[0].s);
const book = to => J(h.sql(`select d.id, d.no, d.day, d.st, l.acc, l.dr, l.cr, l.live from fin_doc d join fin_line l on l.doc=d.id where d.day<='${to}' order by d.id, l.id`), 1e6);
const st = (pid, s) => h.must('accountant', 'paySet', { pid, st: s });
let sn = 0;
try {
  await sync(); const id = await h.add('نمونه چک بسته'); await h.plan(id, 'نمونه چک بسته'); await h.confirm(id, 'نمونه چک بسته', 'book');
  const chq = async amount => (await h.must('staff', 'payAdd', { id, pay: { kind: 'chq', part: 's', amount, due: h.today(), no: '22345678901234' + (10 + ++sn), bank: 'ملی', ctype: 'sayad', payee: 'نگارین', note: 'چک', by: 'م' }, sendId: uuid() })).id;
  const edit = (pid, pay) => h.must('manager', 'payEdit', { pid, reason: 'اصلاح نمونه', pay: Object.assign({ kind: 'chq', part: 's', amount: row(pid).amount, due: row(pid).due, no: row(pid).no, bank: 'ملی', ctype: 'sayad', payee: row(pid).payee, note: 'چک' }, pay), sendId: uuid() });
  const c1 = await chq(7000000), c2 = await chq(3000000), c3 = await chq(2000000), c4 = await chq(5000000), c5 = await chq(1000000), c6 = await chq(4000000);
  for (const c of [c1, c2, c4, c5]) await st(c, 'ok'); await st(c3, 'bounce'); await sync();
  const D0 = h.today(), was = c => live('pchq', c)[0].id, o1 = was(c1), o3 = was(c3); await h.travel(4); await lock(D0); await sync(); const B0 = book(D0), T = h.today();

  await st(c1, 'bounce'); await sync();
  let r = live('pchr', c1); ok(book(D0) === B0, 'bounced after closing: the closed period is exactly as it was');
  ok(r.length === 1 && r[0].day === T && r[0].id === 'rv-' + o1, 'one reversing voucher, today', r);
  ok(net('1103', c1) === 0 && net('1105', c1) === 0 && net('1106', c1) === 0 && live('pchq', c1).length === 2, 'the bank, the cheques and the patient are right (he owes it again)', live('pchq', c1));
  await st(c1, 'wait'); await sync(); ok(book(D0) === B0 && net('1105', c1) === 7000000 && net('1106', c1) === -7000000 && live('pchr', c1).length === 1, 'then set back to waiting: the open bounce is voided, no second reversal', live('pchr', c1));
  await h.travel(2); await st(c1, 'ok'); await sync(); r = live('pchq', c1);
  ok(book(D0) === B0 && r.length === 2 && r[1].day === h.today() && net('1103', c1) === 7000000 && net('1105', c1) === 0, 'collected again: a new collection on that day', r);

  await st(c2, 'wait'); await sync(); ok(book(D0) === B0 && live('pchr', c2).length === 1 && net('1103', c2) === 0 && net('1105', c2) === 3000000, 'set back to waiting after closing: reversed today', live('pchr', c2));
  await st(c3, 'ok'); await sync(); ok(book(D0) === B0 && live('pchr', c3)[0].id === 'rv-' + o3 && net('1106', c3) === -2000000 && net('1103', c3) === 2000000, 'a bounce of the closed period, collected later: the bounce is reversed today', live('pchr', c3));

  // a second closing: the new collection is reversed in its turn
  const D1 = h.today(); await lock(D1); await h.travel(1); const B1 = book(D1); await st(c1, 'bounce'); await sync();
  ok(book(D1) === B1 && live('pchr', c1).length === 2 && net('1103', c1) === 0, 'closed again and bounced again: each collection has its own reversal, once', live('pchr', c1));

  // the manager's corrections of a cheque of the closed period
  await edit(c4, { note: 'توضیح تازه' }); await sync(); ok(book(D1) === B1 && live('pchr', c4).length === 0, 'a corrected note posts nothing', live('pchr', c4));
  await edit(c4, { amount: 4500000 }); await sync(); ok(book(D1) === B1 && live('pchr', c4).length === 2 && net('1103', c4) === 4500000 && net('1105', c4) === 0 && net('1106', c4) === -4500000, 'a corrected amount: receipt and collection reversed and written again today', live('pchr', c4));
  await edit(c4, { payee: 'مائده سادات' }); await sync(); ok(book(D1) === B1 && live('pchr', c4).length === 2 && net('1103', c4) === 4500000 && live('pchq', c4).length === 2, 'a corrected payee afterwards rewrites only the open voucher', live('pchq', c4));
  await edit(c5, { kind: 'card', acct: 'K10', payee: '' }); await sync(); ok(book(D1) === B1 && live('pchr', c5).length === 2 && net('1105', c5) === 0 && net('1106', c5) === -1000000, 'changed to a card payment: both vouchers of the cheque reversed today', { r: live('pchr', c5), n: [net('1105', c5), net('1106', c5)] });
  await st(c6, 'ok'); await sync(); ok(book(D1) === B1 && live('pchr', c6).length === 0 && net('1103', c6) === 4000000, 'a cheque of the closed period cashed now has nothing to reverse', live('pchr', c6));
  await lock(''); const all = h.sql('select count(*) n from fin_doc')[0].n; await sync(); ok(h.sql('select count(*) n from fin_doc')[0].n === all && net('1103', c1) === 0 && net('1105', c4) === 0, 'the period opened again: nothing is posted twice');

  // without a closed period: voided as before
  const c7 = await chq(6000000); await st(c7, 'ok'); await sync(); await st(c7, 'bounce'); await sync(); ok(live('pchq', c7).length === 1 && live('pchr', c7).length === 0 && net('1103', c7) === 0, 'an open period: the collection is voided, no reversal', live('pchq', c7));

  // the patient is deleted completely and brought back: the reversals go and come back with the vouchers they reverse
  const c8 = await chq(8000000), c9 = await chq(9000000); await st(c8, 'ok'); await sync(); const D2 = h.today(); await h.travel(1); await lock(D2); await st(c8, 'bounce'); await edit(c9, { amount: 9500000 }); await sync();
  const bal = () => ['1103', '1105', '1106'].map(a => Number(h.sql(`select coalesce(sum(dr-cr),0) s from fin_line where live=1 and acc like '${a}%'`)[0].s)), a0 = bal(), refs = h.sql(`select id from pays where plan='${id}' and kind='chq'`).map(p => p.id);
  const t = await h.must('manager', 'm1Rep', { op: 'ptDel', id, by: 'مدیر' }); await sync(); ok(live('pchr', c8).length === 0 && refs.every(c => ['1103', '1105', '1106'].every(a => net(a, c) === 0)), 'patient deleted: no voucher of his cheques is left', bal());
  await h.must('manager', 'm1Rep', { op: 'ptRest', tid: t.trash, by: 'مدیر' }); await sync(); ok(J(bal()) === J(a0) && live('pchr', c8).length === 1, 'patient brought back: the same balances', [a0, bal()]);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
