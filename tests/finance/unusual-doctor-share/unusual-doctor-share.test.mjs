// unusual-doctor-share.test.mjs (server), owner 2026-12-28: an invoice of a person whose doctor share is ten times the share table or more, a tenth of it or less, or above the amount of its own
// row is refused with both figures until he says yes (feeOk); nothing is written before that; ordinary changes of amounts, quantities and shares go through; a row answered once is not asked again;
// reception gets no share figures; the automatic invoice is never stopped. Run: WORKER=<bundle> node unusual-doctor-share.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n), M = 1e6;
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const data = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data), surg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const setData = (id, f) => { const d = data(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
/* a confirmed plan with its own rows (mut), surgery part S and prosthesis part P, paid and sent to surgery */
const mk = async (name, mut, S, P) => { const id = await h.add(name); await h.plan(id, name); setData(id, mut);
  const q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.record.data.s = data(id).s; mut(q.record.data); q.record.total = S + P; q.record.data.parts = { S, P };
  q.record.data.updatedAt = new Date(Date.now() + h.off() * 864e5 + 1000).toISOString(); q.next = 'book'; q.sendId = uuid(); await h.must('consultant', 'queueOpen', { id }); q.record.data._v = h.sql(`select json_extract(data,'$.updatedAt') v from plans where id='${id}'`)[0].v; await h.must('consultant', 'confirm', q);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: S + P, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, mut, sesMut, S, P) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.planned = S + P; q.actual = S + P; q.prs = P; q.pm = 1; mut({ s: q.session.s, pay: {} }); if (sesMut) sesMut(q.session); return q };
const S = 31 * M, P0 = 21 * M, live = id => h.sql(`select * from fin_inv where plan='${id}' and st='ok' and by<>'خودکار' order by no`), lines = v => JSON.parse(v.lines), nInv = () => h.sql('select count(*) n from fin_inv')[0].n + '|' + h.sql('select count(*) n from fin_doc')[0].n;
const patient = async nm => { const mut = d => { d.s.ext.price = '1,000,000'; }, id = await mk(nm, mut, S, P0), r = await h.call('surgery', 'surgSave', body(id, nm, mut, null, S, P0)); if (!r.ok) throw new Error(J(r)); return id };
/* the accountant's own invoice: one extra service without a link; f changes the line */
const EXT = () => h.sql("select id, price from fin_svc where name='نسج سخت 1'")[0], doctor = () => h.sql(`select payee, amount from fin_fee where svc='${EXT().id}' and amount>0`)[0];
try {
  await h.must('accountant', 'finSync', {}); const id = await patient('نمونه سهم غیرعادی'), e = EXT(), d = doctor(), fee = Number(d.amount), price = 2 * M;
  const save = (role, f, iv, x) => h.call(role, 'finInvSave', { by: role === 'staff' ? 'منشی' : 'حسابدار', ...x, inv: { id: iv ? iv.id : '', at: iv ? iv.at : undefined, sendId: uuid(), day: h.today(), plan: id, pname: 'نمونه', lines: [{ svc: e.id, payee: d.payee, init: d.payee, qty: 1, price, why: '', wk: '', ...f }], discC: 0, discD: 0, parts: 0, note: '', pays: [] } });
  let r = await save('accountant', {}); ok(r.ok && live(id)[0].fees === fee, 'the share of the table: saved without a question', r); const v = () => live(id)[0];
  r = await save('accountant', { qty: 3, price: 1.5 * M }, v()); ok(r.ok && v().fees === 3 * fee, 'another quantity and price: no question', r); r = await save('accountant', { feeFix: fee * 1.5 }, v()); ok(r.ok && v().fees === fee * 1.5, 'a share typed by hand, half more than the table: no question', r);
  const b = J(v(), 1e5), n = nInv(); r = await save('accountant', { price: 40 * M, feeFix: 10 * fee }, v()); let u = (r.unusualShares || [])[0] || {};
  ok(!r.ok && u.share === 10 * fee && u.table === fee && !u.over && /غیرعادی/.test(r.error), 'ten times the table: refused with both figures', r); ok(J(v(), 1e5) === b && nInv() === n, 'and nothing is written');
  r = await save('accountant', { price: 40 * M, feeFix: 10 * fee }, v(), { feeOk: 1 }); ok(r.ok && v().fees === 10 * fee, 'saved after a yes', r); r = await save('accountant', { price: 40 * M, feeFix: 10 * fee }, v()); ok(r.ok, 'the same row saved again: not asked twice', r);
  r = await save('accountant', { price, feeFix: fee / 10 }, v()); ok(!r.ok && (r.unusualShares || [])[0].share === fee / 10, 'a tenth of the table: refused', r);
  r = await save('accountant', { price: fee / 2 }, v()); u = (r.unusualShares || [])[0] || {}; ok(!r.ok && u.over === 1 && u.amt === fee / 2 && u.share === fee, 'a share above the amount of the row: refused with both figures', r);
  /* a tariff below the share of the table (reception cannot type a price) */
  { h.sql(`update fin_svc set price=${fee / 2} where id='${e.id}'`); const w = await patient('نمونه پذیرش'), q = { by: 'منشی', inv: { id: '', sendId: uuid(), day: h.today(), plan: w, pname: 'نمونه', lines: [{ svc: e.id, payee: d.payee, init: d.payee, qty: 1, why: '', wk: '' }], discC: 0, discD: 0, parts: 0, note: '', pays: [] } }, a = await h.call('staff', 'finInvSave', q);
    ok(!a.ok && !!a.unusualShares && !/سهم|\d{4}|[۰-۹]{3}/.test(a.error) && a.unusualShares.every(z => z.share === undefined && z.table === undefined), 'reception is asked without a share figure', a); }
  ok(h.sql(`select count(*) n from fin_inv where plan='${id}' and by='خودکار' and st='ok'`)[0].n === 1, 'the automatic invoice of the day is there');
} catch (z) { console.log('ERR', String(z.stack).slice(0, 900)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
