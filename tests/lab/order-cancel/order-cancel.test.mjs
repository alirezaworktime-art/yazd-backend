// order-cancel.test.mjs: cancelling a lab order without / with an invoice, its amounts, and taking the cancel back. Fake orders only.
import { start, uuid } from '../../harness/audit/A.mjs';
const h = await start(); let bad = 0; const P = { S: 'sup-cancel-1', R: 'rec-cancel-1', D: 'des-cancel-1' };
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const raw = async (pw, action, body = {}) => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: pw, ...body }) })).json();
const M5 = (op, b = {}) => h.must('lab', 'lab5', Object.assign({ op }, b)), S5 = (op, b = {}) => raw(P.S, 'lab5', Object.assign({ op }, op === 'cancelOrder' ? { sendId: uuid() } : {}, b));
try {
  for (const [name, pw, lab] of [['سرپرست آزمون', P.S, { depts: [], sup: 1 }], ['پذیرش آزمون', P.R, { depts: [], recep: 1 }], ['طراح آزمون', P.D, { depts: [], designer: 1 }]]) await h.must('manager', 'userSave', { u: { name, role: 'lab', pw, lab } });
  const D = await h.must('lab', 'labDefs', {}), dep = D.depts.filter(d => !/طراح|اسکن|ارسال|خروج|scan|design/i.test(d.name) && !((d.flags || {}).upload || (d.flags || {}).test || (d.flags || {}).single)).slice(0, 2).map(d => ({ d: d.id }));
  const proc = (await h.must('lab', 'labDefs', { op: 'proc', x: { name: 'پروسه آزمون', steps: dep } })).id, w1 = (await h.must('lab', 'labDefs', { op: 'wt', x: { name: 'کار یک', proc } })).id, w3 = (await h.must('lab', 'labDefs', { op: 'wt', x: { name: 'کار سه', proc } })).id, w0 = (await h.must('lab', 'labDefs', { op: 'wt', x: { name: 'کار بی‌قیمت', proc } })).id;
  const pl = (await M5('plistSave', { x: { name: 'لیست آزمون', items: [{ n: 'یک', u: 'tooth', p: 1000001, w: [w1] }, { n: 'سه', u: 'tooth', p: 3000000, w: [w3] }] } })).id, acct = (await M5('acctSave', { x: { name: 'مرکز آزمون', kind: 'clinic', plist: pl } })).id;
  const mk = async (o = {}) => { const r = await h.must('lab', 'lab4New', { name: 'سفارش آزمون', clinic: 'مرکز آزمون', acct, lid: uuid(), order: { for: 'tryin', teeth: ['UR5', 'UR4', 'LL1'], note: '' } }); if (o.start !== 0) await h.must('lab', 'labStart', Object.assign({ lid: r.id, wt: o.wt || w1, proc }, o.parts ? { parts: o.parts } : {})); return r.id };
  const rows = lid => h.sql(`select * from lab_inv where lab='${lid}' and st<>'void' order by no`), L = lid => { const r = h.sql(`select st, data, log from labs where id='${lid}'`)[0]; return { st: r.st, d: JSON.parse(r.data), log: JSON.parse(r.log) } }, bal = () => h.sql(`select coalesce(sum(total),0) s from lab_inv where acct='${acct}' and st<>'void'`)[0].s;
  let r, a = await mk(), b0 = bal();
  // who may, and what must be there
  for (const [n, pw] of [['reception', P.R], ['designer', P.D]]) { r = await raw(pw, 'lab5', { op: 'cancelOrder', lid: a, reason: 'آزمون', inv: 0 }); ok(!r.ok && L(a).st === 'making', n + ' may not cancel', r); r = await raw(pw, 'lab5', { op: 'cancelInfo', lid: a }); ok(!r.ok && !r.rows, n + ' does not get the amounts', r) }
  r = await S5('cancelOrder', { lid: a, reason: ' ', inv: 0 }); ok(!r.ok && /دلیل/.test(r.error), 'a reason is needed', r);
  // without an invoice
  r = await S5('cancelOrder', { lid: a, reason: 'انصراف بیمار', inv: 0 }); ok(r.ok && L(a).st === 'cancel' && !rows(a).length && bal() === b0, 'without an invoice: cancelled, no amount', r);
  r = await S5('list', { stat: 'cancelNo' }); ok(r.ok && r.items.some(x => x.id === a), 'it is in «کنسل شده بدون فاکتور»', r);
  r = await S5('uncancel', { lid: a }); ok(r.ok && L(a).st === 'making' && !L(a).d.cancel, 'taken back: goes on where it was', r);
  // an order that already has a row: the row goes and comes back
  await M5('inv', { lid: a }); const i0 = rows(a)[0]; ok(i0.total === 3000003, 'setup: list price exact', i0);
  await S5('cancelOrder', { lid: a, reason: 'آزمون', inv: 0 }); ok(!rows(a).length && bal() === b0, 'without an invoice the row of the order is void'); await S5('uncancel', { lid: a }); ok(rows(a).length === 1 && rows(a)[0].id === i0.id && rows(a)[0].total === i0.total, 'the same row is back', rows(a));
  // with an invoice, amount changed
  r = await S5('cancelInfo', { lid: a }); ok(r.ok && r.rows.length === 1 && r.rows[0].sum === 3000003, 'the dialog gets the present amount', r);
  r = await S5('cancelOrder', { lid: a, reason: 'آزمون', inv: 1, amounts: { [i0.id]: '۱٬۲۳۴٬۵۶۷' } }); ok(r.ok && r.total === 1234567 && rows(a)[0].total === 1234567 && rows(a)[0].id === i0.id && bal() === b0 + 1234567, 'the typed amount is in the ledger, to the last unit', [r, rows(a)]);
  ok(!/3000003|1234567/.test(JSON.stringify(L(a))), 'the amounts are not in the order itself', L(a));
  r = await S5('list', { stat: 'cancelInv' }); ok(r.ok && r.items.some(x => x.id === a), 'it is in «کنسل شده با فاکتور»', r);
  r = await S5('uncancel', { lid: a }); ok(r.ok && rows(a)[0].total === 3000003 && rows(a)[0].lines === i0.lines && rows(a)[0].note === i0.note, 'taken back: the amount is as before', rows(a));
  // parts, no row yet: list price per part, one changed
  const p = await mk({ parts: [{ wt: w1, teeth: ['UR5', 'UR4'] }, { wt: w3, teeth: ['LL1'] }] }), b1 = bal(); r = await S5('cancelInfo', { lid: p }); ok(r.rows.length === 2 && r.rows[0].sum === 2000002 && r.rows[1].sum === 3000000 && !rows(p).length, 'parts: each with its list price; looking writes nothing', r);
  const sid = uuid(), again = () => raw(P.S, 'lab5', { op: 'cancelOrder', lid: p, reason: 'آزمون', inv: 1, amounts: { 'new:p2': 500000 }, sendId: sid }); r = await again(); ok(r.ok && r.total === 2500002 && bal() === b1 + 2500002, 'unchanged part = list price, the other = typed', [r, rows(p)]);
  r = await again(); ok(r.ok && rows(p).length === 2 && bal() === b1 + 2500002, 'sent twice: counted once', r);
  // in an issued invoice
  await M5('facMake', { acct, ids: rows(p).map(x => x.id), title: 'فاکتور' }); r = await S5('uncancel', { lid: p }); ok(!r.ok && /فاکتور/.test(r.error) && L(p).st === 'cancel' && bal() === b1 + 2500002, 'in an issued invoice the cancel is not taken back', r);
  const f = await mk(); await M5('inv', { lid: f }); await M5('facMake', { acct, ids: rows(f).map(x => x.id), title: 'فاکتور ۲' }); const b2 = bal();
  r = await S5('cancelOrder', { lid: f, reason: 'آزمون', inv: 0 }); ok(!r.ok && L(f).st === 'making' && bal() === b2, 'an issued row is not dropped silently', r);
  r = await S5('cancelOrder', { lid: f, reason: 'آزمون', inv: 1, amounts: { [rows(f)[0].id]: 5 } }); ok(r.ok && r.total === 3000003 && bal() === b2, 'an issued row keeps its amount', r);
  // no price / not started / no account
  const z = await mk({ wt: w0 }); r = await S5('cancelOrder', { lid: z, reason: 'آزمون', inv: 1 }); ok(!r.ok && /مبلغ/.test(r.error) && L(z).st === 'making' && !rows(z).length, 'no price and nothing typed: refused, nothing written', r);
  r = await S5('cancelOrder', { lid: z, reason: 'آزمون', inv: 1, amounts: { 'new:': 700001 } }); ok(r.ok && rows(z)[0].total === 700001 && JSON.parse(rows(z)[0].lines)[0].amt === 700001, 'no price, amount typed: stored with its line', rows(z)); r = await S5('uncancel', { lid: z }); ok(r.ok && !rows(z).length, 'and gone when taken back', r);
  const n = await mk({ start: 0 }); r = await S5('cancelOrder', { lid: n, reason: 'آزمون', inv: 0 }); ok(r.ok && L(n).st === 'cancel', 'a new order may be cancelled', r); await S5('uncancel', { lid: n }); ok(L(n).st === 'new', 'and is new again', L(n).st);
  // reopened and cancelled again by the clinic: not the lab's cancel any more
  const q = await mk(); await M5('inv', { lid: q }); await S5('cancelOrder', { lid: q, reason: 'آزمون', inv: 0 }); await h.must('surgery', 'labSet', { lid: q, st: 'new' }); await h.must('surgery', 'labSet', { lid: q, st: 'cancel' }); r = await S5('uncancel', { lid: q }); ok(!r.ok && !rows(q).length, 'a later cancel by the clinic is not taken back here', r);
  // billed in parts, returned, then started again as one piece: the agreed rows stay, nothing is counted twice
  const two = async () => { const id = await mk({ parts: [{ wt: w1, teeth: ['UR5', 'UR4'] }, { wt: w1, teeth: ['LL1'] }] }); await M5('inv', { lid: id }); return id }, whole = async id => { h.sql(`update labs set st='redo' where id='${id}'`); await h.must('lab', 'labStart', { lid: id, wt: w1, proc }) };
  const s1 = await two(); await M5('mset', { id: rows(s1)[0].id, sum: 1500000, dpct: 0 }); await whole(s1); const b3 = bal(), r3 = JSON.stringify(rows(s1)); r = await S5('cancelInfo', { lid: s1 }); ok(r.rows.length === 2 && r.rows.every(x => x.id) && !L(s1).d.parts, 'the two agreed rows, no third one for the whole', r);
  r = await S5('cancelOrder', { lid: s1, reason: 'آزمون', inv: 1, amounts: { [rows(s1)[1].id]: 900000 } }); ok(r.ok && r.total === 2400000 && rows(s1).length === 2 && bal() === b3 - 100001, 'both rows kept, one changed', [r, rows(s1)]); r = await S5('uncancel', { lid: s1 }); ok(r.ok && bal() === b3 && JSON.stringify(rows(s1).map(x => [x.id, x.total, x.note])) === JSON.stringify(JSON.parse(r3).map(x => [x.id, x.total, x.note])), 'taken back: both as before', rows(s1));
  const s2 = await two(); await M5('facMake', { acct, ids: [rows(s2)[0].id], title: 'فاکتور ۳' }); await M5('invSet', { id: rows(s2)[1].id, void: 1 }); await whole(s2); const b4 = bal(); r = await S5('cancelInfo', { lid: s2 }); ok(r.rows.length === 2 && r.rows[0].fixed === 1 && r.rows[1].sum === 1000001, 'an issued part: only the other tooth is priced', r); r = await S5('cancelOrder', { lid: s2, reason: 'آزمون', inv: 1, amounts: { 'new:': 1000001 } }); ok(r.ok && bal() === b4 + 1000001, 'the issued teeth are not charged again', rows(s2));
  // while it is cancelled
  const c1 = await mk(); await M5('inv', { lid: c1 }); await S5('cancelOrder', { lid: c1, reason: 'آزمون', inv: 1, amounts: { [rows(c1)[0].id]: 500000 } }); r = await S5('edit', { lid: c1, x: { teeth: ['UR5'] } }); ok(!r.ok && rows(c1)[0].total === 500000, 'the teeth of a cancelled order are not changed, the typed amount stays', r); r = await S5('edit', { lid: c1, x: { note: 'یادداشت' } }); ok(r.ok && rows(c1)[0].total === 500000, 'a note may be', r);
  const c2 = await mk(); await M5('inv', { lid: c2 }); await S5('cancelOrder', { lid: c2, reason: 'آزمون', inv: 0 }); r = await S5('inv', { lid: c2 }); ok(!r.ok && !rows(c2).length, 'no new row for a cancelled order', r);
  const c3 = await mk(); await M5('inv', { lid: c3 }); await M5('invSet', { id: rows(c3)[0].id, lines: JSON.parse(rows(c3)[0].lines), disc: 500000, note: '' }); r = await S5('cancelOrder', { lid: c3, reason: 'آزمون', inv: 1, amounts: { [rows(c3)[0].id]: 400000 } }); ok(!r.ok && /تخفیف/.test(r.error) && L(c3).st === 'making' && rows(c3)[0].total === 2500003, 'an amount the discount eats up is refused, nothing written', [r, rows(c3)]);
  r = await S5('cancelOrder', { lid: c3, reason: 'آزمون', inv: 1, amounts: { 'new:': 5 } }); ok(!r.ok && L(c3).st === 'making', 'rows changed meanwhile: the window must be opened again', r);
  // a renewed work of the clinic: its «کار لابراتوار آماده است» task is closed with the cancel
  const pid = await h.add('بیمار آزمون'), w = (await h.must('lab', 'lab4New', { id: pid, name: 'نمونه', lid: uuid(), sendId: uuid(), order: { for: 'tryin', teeth: ['UR6'], crown: ['PFM'] } })).id; h.sql(`update labs set data=json_remove(data,'$.byLab'), st='making' where id='${w}'`); h.sql(`insert into tasks (id,plan,kind,due,done,created) values ('t-ready','${pid}','labready','2026-01-01',0,'2026-01-01T00:00:00.000Z')`);
  r = await S5('cancelOrder', { lid: w, reason: 'آزمون', inv: 0 }); ok(r.ok && h.sql("select done from tasks where id='t-ready'")[0].done === 1, 'the clinic is not told any more that the work is ready', r);
  // sent work
  h.sql(`update labs set st='ready' where id='${n}'`); r = await S5('cancelOrder', { lid: n, reason: 'آزمون', inv: 0 }); ok(!r.ok && /مرجوع/.test(r.error), 'a sent work is not cancelled', r);
  ok(L(a).log.filter(e => /کنسل سفارش/.test(e.note)).length === 2 + 1 && h.sql(`select count(*) n from lab_ev where lab='${a}' and act='labCancel'`)[0].n === 3, 'every cancel is in the history and in «نظارت»', L(a).log);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
