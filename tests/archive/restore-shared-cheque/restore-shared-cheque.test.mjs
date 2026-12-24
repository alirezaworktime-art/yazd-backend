// restore-shared-cheque.test.mjs (server): one cheque shared by two files (a joint payment). One file is fully deleted, the cheque is cashed (or bounced)
// on the share that is still there, the file is restored: both shares of the one cheque have the same state again, the bank holds the whole cheque,
// and the change is written in the payment history of the restored share. Fake data only. Run: node scripts/run-test.mjs <this file>
import { start, uuid } from '../../harness/audit/A.mjs';
const h = await start(); let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const M = 1e6;
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const chq = id => h.sql(`select id, amount, st, cday from pays where plan='${id}' and kind='chq' and st<>'del'`)[0];
const books = async () => { await h.call('accountant', 'finSync', {}); await h.call('accountant', 'finSync', {}); return Object.fromEntries(h.sql(`select l.acc a, sum(l.dr)-sum(l.cr) b from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and d.st<>'void' group by l.acc`).map(r => [r.a, r.b])) };
const op = (o, x) => h.call('manager', 'm1Rep', { op: o, by: 'مدیر', ...x });
let n = 0; const joint = async (nm, amount) => { const a = await file(nm + ' اول'), b = await file(nm + ' دوم'); n++;
  await h.must('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid: 'jointshare000' + n, rows: [{ kind: 'chq', amount, due: h.today(), no: '123456789012340' + n, bank: 'ملی', ctype: 'sayad', payee: 'نگارین' }], by: 'م' }); return [a, b] };
try {
  // ---- cashed while the second file was deleted
  const [a, b] = await joint('نمونه چک', 50 * M), sa = chq(a).amount, sb = chq(b).amount; ok(sa + sb === 50 * M && sa > 0 && sb > 0, 'one cheque of 50,000,000, two shares', [sa, sb]);
  const B0 = await books(); const hand = Object.keys(B0).find(k => B0[k] === 50 * M); ok(!!hand, 'the whole cheque is in hand in the books', B0);
  const d = await op('ptDel', { id: b }); ok(d.ok, 'the second file is deleted', d);
  const c1 = await h.call('accountant', 'paySet', { pid: chq(a).id, st: 'ok' }); ok(c1.ok, 'the cheque is cashed', c1);
  const r = await op('ptRest', { tid: d.trash }); ok(r.ok, 'the second file is restored', r);
  ok(chq(a).st === 'ok' && chq(b).st === 'ok', 'both shares of the cheque are cashed', [chq(a), chq(b)]);
  ok(chq(b).cday === chq(a).cday, 'the restored share has the cashing day of the cheque', [chq(a).cday, chq(b).cday]);
  const B1 = await books(); ok(!(B1[hand] > 0) && Object.values(B1).includes(50 * M), 'books: nothing left in hand, the whole 50,000,000 received', B1);
  const g = await h.call('staff', 'get', { id: b }); ok(g.bal && g.bal.paid === sb && !g.bal.wait, 'second file: its share counts as paid, nothing waiting', g.bal);
  const hist = h.sql(`select act, reason from pay_hist where plan='${b}'`); ok(hist.some(x => x.act === 'ok' && /حذف بود/.test(x.reason || '')), 'the payment history of the restored share says why it changed', hist);
  ok(h.sql(`select count(*) n from events where plan='${b}' and title like '%چک مشترک%'`)[0].n === 1, 'one line in the history of the restored file');
  ok(h.sql(`select amount from pays where id='${chq(b).id}'`)[0].amount === sb, 'the amount of the share is untouched');
  // ---- bounced while the second file was deleted
  const [e, f] = await joint('نمونه برگشتی', 40 * M), sf = chq(f).amount;
  const d2 = await op('ptDel', { id: f }); await h.must('accountant', 'paySet', { pid: chq(e).id, st: 'bounce' }); const r2 = await op('ptRest', { tid: d2.trash }); ok(d2.ok && r2.ok, 'deleted, the cheque bounced, restored');
  ok(chq(e).st === 'bounce' && chq(f).st === 'bounce', 'both shares are bounced', [chq(e), chq(f)]);
  const g2 = await h.call('staff', 'get', { id: f }); ok(g2.bal && !g2.bal.wait && g2.bal.bounce === sf, 'second file: the bounced share is no longer counted as on its way', g2.bal);
  // ---- nothing happened meanwhile: restored as it was, no history line
  const [p, q] = await joint('نمونه بی‌تغییر', 45 * M); const d3 = await op('ptDel', { id: q }), r3 = await op('ptRest', { tid: d3.trash }); ok(d3.ok && r3.ok, 'deleted and restored with no change of the cheque');
  ok(chq(p).st === 'wait' && chq(q).st === 'wait' && h.sql(`select count(*) n from pay_hist where plan='${q}'`)[0].n === 0, 'both shares still waiting, nothing written', [chq(p), chq(q)]);
  const c3 = await h.call('accountant', 'paySet', { pid: chq(q).id, st: 'ok' }); ok(c3.ok && chq(p).st === 'ok' && chq(q).st === 'ok', 'cashing one share afterwards cashes both, as before', [c3, chq(p), chq(q)]);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 500)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
