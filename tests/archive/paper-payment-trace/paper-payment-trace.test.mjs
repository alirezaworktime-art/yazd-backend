// paper-payment-trace.test.mjs (server): an earlier payment of a paper file that is changed or removed in the paper form leaves what it was:
// the amounts in the history line of the file, the earlier version in the payment history (who, when, before, after) and the sum in the change log.
// Fake data only. Run: WORKER=dist/worker.mjs node scripts/run-test.mjs tests/archive/paper-payment-trace/paper-payment-trace.test.mjs
import { open, M } from '../paper-file-stated-balance/setup.mjs';
const T = await open(), { h, ok, paper, resave, bal, pay } = T;
try {
  const f = await paper('نمونه سابقه', 12 * M, [[5 * M, -30], [2 * M, -20]]);
  const rows = () => h.sql(`select id, amount, st, at from pays where plan='${f.id}' order by at`);
  const hist = () => { try { return h.sql(`select pid, by, role, act, reason, old, nw from pay_hist where plan='${f.id}' order by at, rowid`).map(x => Object.assign(x, { old: JSON.parse(x.old), nw: JSON.parse(x.nw) })) } catch (e) { return [] } };
  const line = () => { const e = h.sql(`select title, detail, user from events where plan='${f.id}' order by at desc, rowid desc limit 1`)[0]; return e || {} };
  const p5 = rows().find(x => x.amount === 5 * M), p2 = rows().find(x => x.amount === 2 * M);
  ok(!!p5 && !!p2 && hist().length === 0, 'a paper file with earlier payments of 5 and 2 million; nothing corrected yet', rows());

  // the form saved again with nothing changed: no trace is invented
  let r = await resave(f); ok(r.ok && hist().length === 0, 'the form saved again unchanged writes no payment history', [r, hist()]);

  // 1) the 5 million becomes 9 million
  const g = await h.call('staff', 'get', { id: f.id }), P = g.pays.filter(p => p.kind === 'arc' && p.st !== 'del');
  const sent = P.map(p => ({ id: p.id, amount: p.amount, day: String(p.at).slice(0, 10), meth: 'cash', note: '' })), pays0 = sent.map((p, i) => Object.assign({}, p, { upd: P[i].upd }));
  r = await resave(f, { pays: sent.map(p => p.id === p5.id ? Object.assign({}, p, { amount: 9 * M }) : p), pays0 }, { req: { by: 'کاربر نمونه' } });
  ok(r.ok && rows().find(x => x.id === p5.id).amount === 9 * M, 'earlier payment 5 → 9 million saved', r);
  let H = hist(), e = H.find(x => x.pid === p5.id && x.act === 'edit');
  ok(H.length === 1 && !!e && e.old.amount === 5 * M && e.nw.amount === 9 * M && e.by === 'کاربر نمونه' && e.role === 'staff', 'the payment history keeps the version before (5 million), the one after (9 million), who and which role', H);
  let L = line(); ok(/5000000 ← 9000000/.test(L.detail || ''), 'the history line of the file says 5,000,000 ← 9,000,000', L);
  let b = await bal(f.id); ok(b.rest === 1 * M, 'the balance follows the new amount: 12 − 9 − 2 = 1 million', b);
  const seen = await h.call('accountant', 'get', { id: f.id });
  ok((seen.payHist || []).some(x => x.pid === p5.id && x.act === 'edit' && x.old && x.old.amount === 5 * M), 'the file shows the correction in its list of payment corrections', (seen.payHist || []).length);
  const log = h.sql(`select info from audit where action='fxArc' order by n desc limit 1`)[0] || {}, info = JSON.parse(log.info || '{}');
  ok(!!info.pays && info.pays.n === 2 && info.pays.sum === 11 * M, 'the change log carries the earlier payments of the saved form: 2 payments, 11 million', log);

  // 2) the 2 million is taken out of the form
  const g2 = await h.call('staff', 'get', { id: f.id }), P2 = g2.pays.filter(p => p.kind === 'arc' && p.st !== 'del');
  const sent2 = P2.map(p => ({ id: p.id, amount: p.amount, day: String(p.at).slice(0, 10), meth: 'cash', note: '' })), pays02 = sent2.map((p, i) => Object.assign({}, p, { upd: P2[i].upd }));
  r = await resave(f, { pays: sent2.filter(p => p.id !== p2.id), pays0: pays02 }, { role: 'accountant', req: { by: 'حسابدار نمونه' } });
  ok(r.ok && rows().find(x => x.id === p2.id).st === 'del', 'earlier payment of 2 million removed in the form', r);
  H = hist(); e = H.find(x => x.pid === p2.id && x.act === 'del');
  ok(H.length === 2 && !!e && e.old.amount === 2 * M && e.nw === null && /حسابدار/.test(e.by) && e.role === 'accountant', 'the payment history keeps the removed payment (2 million), who and which role', [H.length, e]);
  L = line(); ok(/حذف \(2000000\)/.test(L.detail || ''), 'the history line of the file names the removed amount', L);
  b = await bal(f.id); ok(b.rest === 3 * M, 'the balance: 12 − 9 = 3 million', b);

  // 3) a payment added in the form: its amount is in the history line (the payment itself is the record)
  const g3 = await h.call('staff', 'get', { id: f.id }), P3 = g3.pays.filter(p => p.kind === 'arc' && p.st !== 'del');
  const sent3 = P3.map(p => ({ id: p.id, amount: p.amount, day: String(p.at).slice(0, 10), meth: 'cash', note: '' })), pays03 = sent3.map((p, i) => Object.assign({}, p, { upd: P3[i].upd }));
  r = await resave(f, { pays: sent3.concat([pay(1 * M, -10)]), pays0: pays03 });
  L = line(); ok(r.ok && /افزوده \(1000000\)/.test(L.detail || '') && hist().length === 2, 'an added earlier payment: its amount in the history line, no correction row', [r, L]);

  // 4) only the day of a payment changes: the trace says the amount stayed
  const g4 = await h.call('staff', 'get', { id: f.id }), P4 = g4.pays.filter(p => p.kind === 'arc' && p.st !== 'del');
  const sent4 = P4.map(p => ({ id: p.id, amount: p.amount, day: String(p.at).slice(0, 10), meth: 'cash', note: '' })), pays04 = sent4.map((p, i) => Object.assign({}, p, { upd: P4[i].upd }));
  r = await resave(f, { pays: sent4.map(p => p.id === p5.id ? Object.assign({}, p, { day: T.day(-40) }) : p), pays0: pays04 });
  H = hist(); e = H.filter(x => x.pid === p5.id && x.act === 'edit').pop();
  ok(r.ok && H.length === 3 && e.old.amount === 9 * M && e.nw.amount === 9 * M && e.old.day !== e.nw.day && e.nw.day === T.day(-40), 'a changed day: before and after day kept, amount the same', [r, e]);

  // the doctor does not read amounts in the history of the file
  const ev = await h.call('doctor', 'events', { id: f.id }), txt = JSON.stringify(ev);
  ok(!/9000000|5000000|2000000/.test(txt), 'the doctor reads no amounts in the history of the file');
} catch (e) { T.fail(e) }
T.end();
