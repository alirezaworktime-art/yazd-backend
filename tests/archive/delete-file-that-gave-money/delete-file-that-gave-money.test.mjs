// delete-file-that-gave-money.test.mjs (server): the manager's question before a full delete says so when money of this file was moved to another, still
// existing file (a credit transfer, or a joint payment divided again): the other file keeps the amount as paid, the receipt behind it leaves the reports.
// The file that RECEIVED a credit transfer is stopped as before. Fake data only. Run: node scripts/run-test.mjs <this file>
import { start, uuid, REC } from '../../harness/audit/A.mjs';
const h = await start(); let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const M = 1e6, OLD = REC.surgSave[0].req.id, fa = s => String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٬,]/g, '');
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const cash = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const info = id => h.call('manager', 'm1Rep', { op: 'ptInfo', id, by: 'مدیر' });
try {
  // ---- a credit transfer
  const G = await file('نمونه دهنده'), R = await file('نمونه گیرنده'), N = await file('نمونه بی‌انتقال');
  const total = Number(h.sql(`select total from plans where id='${G}'`)[0].total); await cash(G, total + 9 * M); await cash(N, 2 * M);
  const mv = await h.call('staff', 'creditMove', { from: G, to: R, amount: 9 * M, mid: 'movegiver0001', note: 'آزمون', by: 'م' }); ok(mv.ok, 'credit of 9,000,000 moved from the first file to the second', mv);
  const iN = await info(N); ok(iN.ok && !iN.stop && !iN.warn, 'a file without any transfer: no stop, no warning', iN);
  const iR = await info(R); ok(iR.ok && !!iR.stop && fa(iR.stop).includes('9000000'), 'the receiver is stopped as before', iR);
  const iG = await info(G); ok(iG.ok && !iG.stop, 'the giver is not stopped', iG);
  ok(!!iG.warn && fa(iG.warn).includes('9000000') && iG.warn.includes('نمونه گیرنده'), 'the giver: the question names the 9,000,000 and the file that holds it', iG.warn);
  const u = await h.call('staff', 'creditMove', { op: 'undo', grp: 'cm-movegiver0001', reason: 'آزمون', by: 'م' }); ok(u.ok, 'the transfer is undone', u);
  const iG2 = await info(G); ok(iG2.ok && !iG2.stop && !iG2.warn, 'after the undo: no warning for the giver', iG2);
  const iR2 = await info(R); ok(iR2.ok && !iR2.stop && !iR2.warn, 'after the undo: no stop for the receiver', iR2);
  // ---- a joint payment divided again after the first file became dearer: money moves from the second file's share to the first
  const a = await file('نمونه زوج اول'), b = await file('نمونه زوج دوم'), jid = 'jointgive0001';
  await h.must('staff', 'rcmJoint', { op: 'pay', ids: [a, b], jid, rows: [{ kind: 'cash', amount: 70 * M }], by: 'م' });
  const i0 = await info(b); ok(i0.ok && !i0.stop && !i0.warn, 'joint payment not divided again: nothing to say', i0);
  await h.must('consultant', 'fx4Allow', { id: a, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id: a, reason: 'آزمون' });
  const tk = h.tasks(a).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(a, 'x', 'surg', h.today(), tk.id);
  await h.must('staff', 'toSurgery', { id: a, payAck: 'آزمون آزمون', by: 'م' });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(a)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = true;
  q.actual = Number(h.sql(`select total from plans where id='${a}'`)[0].total) + 6 * M; q.session.oth = [{ t: 'آزمون', amt: String(6 * M) }]; await h.must('surgery', 'surgSave', q);
  const g = await h.call('staff', 'get', { id: a }), ask = ((g.joint || [])[0] || {}).ask; ok(!!ask && ask.move > 0, 'the first file became dearer: the page is asked to divide again', g.joint);
  if (ask) { const rs = await h.call('staff', 'rcmJoint', { op: 'resplit', jid, yes: 1, move: ask.move, by: 'م' }); ok(rs.ok, 'divided again', rs);
    const mvd = h.sql(`select coalesce(sum(amount),0) s from pays where plan='${b}' and kind='tr' and st<>'del'`)[0].s; ok(mvd < 0, 'the second file gave ' + (-mvd), mvd);
    const ib = await info(b); ok(ib.ok && !ib.stop && !!ib.warn && fa(ib.warn).includes(String(-mvd)) && ib.warn.includes('نمونه زوج اول'), 'the giver of the divided joint payment is told the amount and the other file', ib);
    const ia = await info(a); ok(ia.ok && !ia.stop && !!ia.warn && fa(ia.warn).includes(String(-mvd)) && ia.warn.includes('نمونه زوج دوم'), 'the receiver of it is warned as before', ia); }
  const d = await h.call('manager', 'm1Rep', { op: 'ptDel', id: N, by: 'مدیر' }); ok(d.ok, 'a file without transfers is deleted as before', d);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 500)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
