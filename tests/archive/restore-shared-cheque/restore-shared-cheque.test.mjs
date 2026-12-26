// restore-shared-cheque.test.mjs (server): one cheque shared by two files (a joint payment). One file is fully deleted, the cheque is cashed (or bounced)
// on the share that is still there, the file is restored: both shares of the one cheque have the same state again, the bank holds the whole cheque,
// and the change is written in the payment history of the restored share. When both files were deleted, the share whose state changed last is the cheque,
// whichever file is restored first; a cheque voided meanwhile is voided on the restored share too. Fake data only. Run: node scripts/run-test.mjs <this file>
import { start, uuid } from '../../harness/audit/A.mjs';
const h = await start(); let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const M = 1e6;
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const chq = id => h.sql(`select id, amount, st, cday from pays where plan='${id}' and kind='chq' and st<>'del'`)[0];
const share = id => h.sql(`select id, amount, st from pays where plan='${id}' and kind='chq'`)[0];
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
  // ---- both files deleted: the second first, the cheque cashed on the first, then the first; restored in either order the cashed cheque stays cashed
  for (const firstBack of [1, 0]) { const F = await joint('نمونه هر دو ' + firstBack, 50 * M), amt = F.map(x => chq(x).amount), B2 = await books(), bank = Object.keys(B2).find(k => /^1103/.test(k)), had = B2[bank] || 0;
    const t1 = await op('ptDel', { id: F[1] }); await h.must('accountant', 'paySet', { pid: chq(F[0]).id, st: 'ok' }); const t0 = await op('ptDel', { id: F[0] }), T = [t0, t1]; ok(t0.ok && t1.ok, 'second file deleted, cheque cashed, first file deleted');
    const ra = await op('ptRest', { tid: T[firstBack].trash }), rb = await op('ptRest', { tid: T[1 - firstBack].trash }); ok(ra.ok && rb.ok, 'both restored, the ' + (firstBack ? 'second' : 'first') + ' file first');
    ok(chq(F[0]).st === 'ok' && chq(F[1]).st === 'ok', 'both shares are cashed (the cashed share did not go back to waiting)', [chq(F[0]), chq(F[1])]);
    const ga = await h.call('staff', 'get', { id: F[0] }), gb = await h.call('staff', 'get', { id: F[1] }); ok(ga.bal.paid === amt[0] && !ga.bal.wait && gb.bal.paid === amt[1] && !gb.bal.wait, 'each file: its share is paid, nothing waiting', [ga.bal, gb.bal]);
    const B3 = await books(); ok((B3[bank] || 0) - had === 50 * M && !(B3[hand] > 0), 'books: the whole 50,000,000 in the bank, nothing in hand', B3);
    ok(h.sql(`select count(*) n from pay_hist where plan='${F[0]}' and act='wait'`)[0].n === 0, 'nothing says the cashed share went back to waiting'); }
  // ---- voided while the second file was deleted: the restored share is voided too
  const [u, v] = await joint('نمونه باطل', 50 * M), sv = chq(v).amount, d4 = await op('ptDel', { id: v });
  const c4 = await h.call('accountant', 'paySet', { pid: chq(u).id, st: 'del', note: 'ثبت اشتباه', by: 'ح' }), r4 = await op('ptRest', { tid: d4.trash }); ok(d4.ok && c4.ok && r4.ok, 'deleted, the cheque voided, restored', [d4, c4, r4]);
  ok(share(u).st === 'del' && share(v).st === 'del' && share(v).amount === sv, 'both shares are voided, the amount untouched', [share(u), share(v)]);
  const g4 = await h.call('staff', 'get', { id: v }); ok(g4.bal && !g4.bal.wait && !g4.bal.paid && g4.bal.rest === g4.bal.total, 'second file: no cheque on its way, the whole cost is owed', g4.bal);
  ok(h.sql(`select count(*) n from pay_hist where plan='${v}' and act='del' and reason like '%حذف بود%'`)[0].n === 1, 'the payment history of the restored share says why it was voided');
  // ---- voided, then the first file deleted too and restored last: the share that was restored first is voided when the cheque comes back
  const [w, z] = await joint('نمونه باطل دو', 50 * M), d5 = await op('ptDel', { id: z }); await h.must('accountant', 'paySet', { pid: chq(w).id, st: 'del', note: 'ثبت اشتباه', by: 'ح' });
  const d6 = await op('ptDel', { id: w }), r5 = await op('ptRest', { tid: d5.trash }); ok(d6.ok && r5.ok && share(z).st === 'wait', 'second file restored alone: its share is as it was', share(z));
  const r6 = await op('ptRest', { tid: d6.trash }); ok(r6.ok && share(w).st === 'del' && share(z).st === 'del', 'first file restored: the voided cheque is voided on both', [share(w), share(z)]);
  ok(h.sql(`select count(*) n from events where plan='${z}' and title like '%چک مشترک%'`)[0].n === 1, 'one line in the history of the file whose share followed');
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 500)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
