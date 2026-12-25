// cheque-clearing-day.test.mjs (server): a cleared cheque counts in every receipts and profit report on the day it was cleared, a waiting or bounced one on its
// due day; a cheque cleared before its day was stored has the day of its last change, as in the ledger.
// Run: WORKER=<bundle> node cheque-clearing-day.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href);
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const h = await A.start(); let sn = 0;
try {
  const id = await h.add('نمونه روز وصول'); await h.plan(id, 'نمونه روز وصول'); await h.confirm(id, 'نمونه روز وصول', 'book');
  const shift = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) };
  const chq = async (amount, due) => (await h.must('staff', 'payAdd', { id, pay: { kind: 'chq', part: 's', amount, due, no: '33345678901234' + (10 + ++sn), bank: 'ملی', ctype: 'sayad', payee: 'نگارین', note: '' } })).pid || h.sql(`select id from pays where amount=${amount}`)[0].id;
  const T0 = h.today(), DUE = shift(T0, 3), c1 = await chq(7000000, DUE), c2 = await chq(3000000, DUE), c3 = await chq(2000000, DUE), c4 = await chq(5000000, DUE), c5 = await chq(1500000, DUE);
  await h.must('staff', 'payAdd', { id, pay: { kind: 'cash', part: 's', amount: 400000, note: '' } });
  await h.travel(10); const CL = h.today(), st = (pid, s) => h.must('accountant', 'paySet', { pid, st: s });
  await st(c1, 'ok'); await st(c2, 'bounce'); await st(c4, 'ok'); await st(c5, 'ok'); for (let i = 0; i < 2; i++) await h.must('accountant', 'finSync', {});
  // a row as an old version left it: no stored day, only the day of its last change
  await h.travel(5); h.sql(`update pays set cday=NULL where id='${c5}'`);
  const all = 7000000 + 5000000 + 1500000;
  const R = (f, t) => ({ rep: k => h.must('manager', 'mgrReport', { kind: k, from: f, to: t }), fin: () => h.must('manager', 'm1Rep', { op: 'fin', from: f, to: t }), acc: () => h.must('accountant', 'accReport', { from: f, to: t }) });
  const d = R(DUE, DUE), c = R(CL, CL), sum = (r, k) => (r.rows || []).reduce((a, x) => a + (Number(x[k]) || 0), 0);
  let a = await d.rep('rev'), b = await c.rep('rev'); ok(sum(a, 'chq') === 0 && sum(a, 'chqw') === 2000000 && sum(a, 'bounce') === 3000000, 'monthly receipts, the due day: only the waiting and the bounced cheque', a.rows);
  ok(sum(b, 'chq') === all && !sum(b, 'chqw') && !sum(b, 'bounce') && b.rows.every(x => x.day === CL), 'monthly receipts, the clearing day: the cleared cheques (also the one without a stored day)', b.rows);
  a = await d.rep('pl'); b = await c.rep('pl'); ok(sum(a, 'got') === 0 && sum(b, 'got') === all, 'profit: on the clearing day', [a.rows, b.rows]);
  a = await d.rep('paym'); b = await c.rep('paym'); ok(!a.kinds.length && b.kinds[0].sum === all && b.kinds[0].n === 3, 'payment methods', [a.kinds, b.kinds]);
  a = await d.rep('monthly'); b = await c.rep('monthly'); ok(sum(a, 'got') === 0 && sum(b, 'got') === all, 'monthly report', [a.rows, b.rows]);
  a = await d.fin(); b = await c.fin(); ok(a.rcv.by.chq === 0 && a.rcv.wait === 2000000 && a.rcv.bounce === 3000000 && b.rcv.by.chq === all && b.rcv.total === all && b.rcv.rows.length === 3 && b.rcv.rows.every(x => x.day === CL), 'the finance page and its table (printed and exported from these rows)', [a.rcv, b.rcv]);
  a = await d.acc(); b = await c.acc(); ok(a.inc.chq === 0 && a.inc.chqWait === 2000000 && a.inc.chqBounce === 3000000 && b.inc.chq === all, "the accountant's summary", [a.inc, b.inc]);
  const s = await h.must('manager', 'stats', {}), k = s.okd.filter(x => x[0]); ok(k.length === 1 && k[0][1] === CL && k[0][2] === all, 'the dashboard', s.okd);
  const w = R(T0, CL), f = await w.fin(), r = await w.rep('rev'), p = await w.rep('pl'), q = await w.acc(); ok(f.rcv.total === all + 400000 && sum(r, 'chq') + sum(r, 'cash') === f.rcv.total && sum(p, 'got') === f.rcv.total && q.inc.chq + q.inc.cash === f.rcv.total, 'the whole period: every report has the same total', [f.rcv.total, sum(p, 'got'), q.inc]);
  a = await d.rep('chq'); ok(sum(a, 'n') === 5 && sum(a, 'okn') === 3, 'the report of the cheques by due month still lists all of them on their due day', a.rows);
  await h.must('accountant', 'finSync', {}); const led = h.sql(`select distinct day from fin_doc where src='pchq' and ref in ('${c1}','${c4}','${c5}') and st='ok'`); ok(led.length === 1 && led[0].day === CL, 'the ledger has the same day', led);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
