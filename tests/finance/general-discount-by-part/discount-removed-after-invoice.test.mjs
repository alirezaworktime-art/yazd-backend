// discount-removed-after-invoice.test.mjs (server): the consultant gives a general discount by a new confirmation after the surgery day was invoiced, then
// takes it off again by another confirmation. A rebuild of the day's automatic invoice follows the plan both times: with the discount it holds the
// surgery share, and once the plan has no general discount nothing of it stays on the invoice or in the patient's ledger account.
// Run: WORKER=<bundle> node discount-removed-after-invoice.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
const h = await start(), OLD = REC.queueAdd[0].req.id, nm = 'بیمار تخفیف برداشته';
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const data = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
const live = id => h.sql(`select * from fin_inv where plan='${id}' and st='ok' order by day, no`).map(v => ({ total: Number(v.total), discC: Number(v.discC), discD: Number(v.discD), gdT: v.gdT == null ? null : Number(v.gdT), net: Number(v.net), note: v.note || '' }));
/* what the invoices put on the patient's ledger account (the receivable, before payments) */
const owed = id => Number(h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and l.acc='1106' and l.party='p:${id}' and d.src='inv'`)[0].b) || 0;
/* the plan is confirmed (again) as the form would send it: f changes the stored plan data, then the total and the two parts */
const confirm = async (id, f, total, parts) => { const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action;
  const cur = data(id); q.record.data = Object.assign(JSON.parse(JSON.stringify(cur)), { pay: Object.assign({}, q.record.data.pay, cur.pay) }); f(q.record.data); q.record.total = total; q.record.data.parts = parts;
  q.record.data._v = cur.updatedAt; q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5 + 5000).toISOString(); q.next = 'book'; q.sendId = uuid(); return h.call('consultant', 'confirm', q) };
try {
  const id = await h.add(nm); await h.plan(id, nm); await h.must('consultant', 'queueOpen', { id });
  let r = await confirm(id, d => { d.s.ext.price = '1,000,000' }, 52000000, { S: 31000000, P: 21000000 }); ok(r.ok, 'plan agreed without a discount: 52,000,000', r);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 31000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.planned = 52000000; q.actual = 52000000; q.pm = 1;
    r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'surgery day recorded', r) }
  const a0 = live(id); ok(a0.length === 1 && a0[0].net === 31000000 && !a0[0].gdT, 'the day\'s invoice: 31,000,000, no discount', a0);
  /* a discount of 5,200,000 by a new confirmation: 3,100,000 on the surgery part, 2,100,000 on the prosthesis part */
  r = await confirm(id, d => { Object.assign(d.pay, { gdv: '5,200,000', gdm: 'a', gdw: 'c', gdwhy: 'آزمایش', gdAmt: '5200000', gdS: '3100000', gdP: '2100000' }) }, 46800000, { S: 27900000, P: 18900000 });
  ok(r.ok && Number(h.sql(`select total from plans where id='${id}'`)[0].total) === 46800000, 'agreed again with a general discount: 46,800,000', r);
  r = await h.call('manager', 'm43Apply', { by: 'مدیر' }); const a1 = live(id);
  ok(r.ok && a1.length === 1 && a1[0].gdT === 3100000 && a1[0].net === 27900000, 'rebuilt: the invoice holds the surgery share of the discount, 27,900,000', a1);
  ok(/تخفیف کلی مشاور/.test(a1[0].note), 'the discount is named in the invoice\'s note', a1[0].note);
  /* the discount is taken off again by another confirmation */
  r = await confirm(id, d => { Object.assign(d.pay, { gdv: '', gdAmt: '', gdS: '', gdP: '' }) }, 52000000, { S: 31000000, P: 21000000 });
  ok(r.ok && Number(h.sql(`select total from plans where id='${id}'`)[0].total) === 52000000, 'agreed again without the discount: 52,000,000', r);
  r = await h.call('manager', 'm43Apply', { by: 'مدیر' }); const a2 = live(id);
  ok(r.ok && a2.length === 1 && a2[0].net === 31000000 && a2[0].discC === 0 && a2[0].discD === 0, 'rebuilt: nothing of the discount stays, 31,000,000', a2);
  ok(!a2[0].gdT && !/تخفیف کلی مشاور/.test(a2[0].note), 'the invoice records no general discount and does not name one', a2);
  ok(owed(id) === 31000000, 'the patient\'s ledger account holds the invoice\'s 31,000,000', owed(id));
  r = await h.call('manager', 'm43Apply', { by: 'مدیر' }); const a3 = live(id); ok(JSON.stringify(a3) === JSON.stringify(a2), 'another rebuild changes nothing', a3);
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
