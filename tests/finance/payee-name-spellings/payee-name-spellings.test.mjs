// payee-name-spellings.test.mjs (server): a doctor's name written with «ئ» or «ی», a half space or two spaces is one person in accounting. A work marked
// with the second spelling goes to the payee that has the share table, with his share; neither the settings nor the accountant can add the second row; two rows
// that are already there count as one: new works, the statement, the balances and the reports show the doctor once, a recorded invoice keeps its own numbers
// and its work keys. Fails on the code that knew only one spelling (share 0, a second payee).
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
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const inv = id => h.sql(`select id, by, net, fees, lines from fin_inv where plan='${id}' and st='ok' order by no`).map(v => Object.assign(v, { L: JSON.parse(v.lines || '[]') }));
const net = id => inv(id).reduce((a, v) => a + Number(v.net), 0), all = id => { const pn = PN(); return inv(id).flatMap(v => v.L).map(l => [l.name, Number(l.qty), Number(l.price), pn[l.payee] || '']) };
const imp = id => all(id).filter(l => l[0] === 'دندان نهفته').map(l => l.slice(1)).sort((a, b) => b[1] - a[1] || b[0] - a[0]), BASE = 31 * M, P0 = 21 * M, IP = { c: '6,000,000', w: '5,000,000' };
const run = async (tag, mut, sesMut, add) => { const name = 'بیمار ' + tag, m = d => { d.s.ext.price = '1,000,000'; mut(d); }, id = await mk(name, m, BASE + add, P0);
  const r = await h.call('surgery', 'surgSave', body(id, name, mut, sesMut, BASE + add, P0)); ok(r.ok, tag + ': surgery saved', r); return id };
const line = id => inv(id).flatMap(v => v.L).filter(l => l.name === 'دندان نهفته'), W = id => h.sql(`select wk, n, payee, amt, fee, wkp from wk_unit where plan='${id}' order by wk, n`);
const one = 'د. نمونه‌ئیان فرد', two = 'دکتر  نمونه یيان  فرد', other = 'دکتر دیگری';
const PLAN = d => { d.s.surg.isel = ['c:UR', 'cn:UR3', 'cn:UR4']; d.s.surg.ip = IP; }, MARK = nm => ses => { ses.st = Object.assign({}, ses.st, { surg: { 'cn:UR4': nm } }); };
const payees = () => h.sql("select id, name, active from fin_payee where name like '%نمونه%'");
try {
  let r = await h.call('accountant', 'finCatSave', { t: 'payee', x: { name: one, kind: 'doctor' } }); ok(r.ok, 'the doctor is added', r);
  const A = payees()[0].id, svc = h.sql("select id from fin_svc where name='دندان نهفته'")[0].id, SH = 700000;
  r = await h.call('accountant', 'finCatSave', { t: 'fees', x: { rows: [{ svc, payee: A, amount: SH }] } }); ok(r.ok, 'his share', r);
  /* no second row */
  r = await h.call('accountant', 'finCatSave', { t: 'payee', x: { name: two, kind: 'doctor' } }); ok(r.ok === false && payees().length === 1, 'the accountant cannot add the second spelling', r);
  r = await h.call('manager', 'm14Save', { t: 'payee', x: { name: two, kind: 'doctor' } }); ok(r.ok && r.dup === 1 && r.id === A && payees().length === 1, 'the manager gets the payee that is there', r);
  r = await h.call('accountant', 'finCatSave', { t: 'payee', x: { id: A, name: 'د. نمونه‌ئیان  فرد', kind: 'doctor' } }); ok(r.ok && payees().length === 1, 'the same payee may be written differently', r);
  r = await h.call('accountant', 'finCatSave', { t: 'payee', x: { id: A, name: one, kind: 'doctor' } }); ok(r.ok, 'and back', r);
  r = await h.call('accountant', 'finCatSave', { t: 'payee', x: { name: other, kind: 'doctor' } }); ok(r.ok, 'another doctor is added', r);
  { const st = (await h.must('manager', 'settings', {})).settings, docs = [].concat(st.docs || []).concat(two); r = await h.call('manager', 'settings', { settings: { docs } }); ok(r.ok && r.settings.docs.includes(two) && payees().length === 1, 'the settings list with the second spelling adds no payee', { r: J(r, 300), p: payees() }); }
  /* a work marked with the second spelling */
  const id1 = await run('نام دوم', PLAN, MARK(two), 12 * M), L1 = line(id1); ok(L1.length === 2 && L1.some(l => l.payee === A && l.fee === SH && l.qty === 1), 'the tooth marked with the second spelling is his, with his share', L1);
  /* a second row that is already there (from before) */
  h.sql(`insert into fin_payee (id,name,kind,ord,active) values ('pytwin','${two}','doctor',900,1)`);
  const id2 = await run('دو ردیف', PLAN, MARK(two), 12 * M), L2 = line(id2), w2 = W(id2); ok(L2.some(l => l.payee === A && l.fee === SH) && !L2.some(l => l.payee === 'pytwin'), 'two rows: the work goes to the one with the share table', L2);
  /* an invoice recorded for the second row stays: rebuilt, nothing moves */
  const v = inv(id2)[0], LX = v.L.map(l => l.payee === A ? Object.assign({}, l, { payee: 'pytwin', pname: two, init: 'pytwin', fee: 0, feeNet: 0 }) : l);
  h.sql(`update fin_inv set lines='${JSON.stringify(LX).replace(/'/g, "''")}', fees=fees-${SH} where id='${v.id}'`); h.sql(`update wk_unit set payee='pytwin', init='pytwin', fee=0 where plan='${id2}' and payee='${A}'`);
  const his = () => J([line(id2).filter(l => l.payee === 'pytwin' || l.payee === A).map(l => [l.payee, l.qty, l.amt, l.fee]), W(id2).filter(x => x.payee === 'pytwin' || x.payee === A)], 1e5), before = his(), g = surg(id2);
  /* the manager takes the surgeon's own tooth off: the day is billed again */
  const ses = JSON.parse(JSON.stringify(g.sessions[0])); ses.s.surg.isel = ['c:UR', 'cn:UR4']; ses.st = Object.assign({}, ses.st, { surg: { 'cn:UR4': two } });
  r = await h.call('manager', 'surgFix', { id: id2, n: 1, session: ses, actual: g.actual - 6 * M, by: 'مدیر', sendId: uuid() }); ok(r.ok && net(id2) === BASE + 6 * M, 'the day is billed again', { r, net: net(id2) });
  ok(his() === before && w2.some(x => x.payee === A), 'a recorded work of the second row keeps its payee, amount, share and key', { before, now: his() });
  ok(!inv(id2).some(x => /غیرفعال شده/.test(J(h.sql(`select wkw from fin_inv where id='${x.id}'`), 5000))), 'no warning about another payee');
  /* the reports show him once */
  const td = h.today(), names = L => (L || []).filter(n => String(n).includes('نمونه'));
  r = await h.call('accountant', 'finPayee', { pid: 'pytwin', from: '2020-01-01', to: td }); ok(r.ok && r.payee.id === A && r.rows.filter(x => x.svc === 'دندان نهفته').length === 2, 'his statement has the works of both rows', r);
  r = await h.call('accountant', 'finParties', { acc: '2103', all: 1 }); ok(r.ok && r.rows.filter(x => names([x.pname]).length).length === 1, 'one account in the list of balances', r.rows);
  r = await h.call('manager', 'm1Rep', { op: 'drRep', from: td, to: td }); ok(r.ok && new Set(names(r.rows.map(x => x.doc))).size === 1 && names(r.docs).length === 1, '«گزارش پزشکان»: one name', { d: names(r.docs), n: names((r.rows || []).map(x => x.doc)) });
  r = await h.call('accountant', 'finProfit', { from: td, to: td }); ok(r.ok && names((r.docs || r.byDoc || []).map(x => x.name)).length === 1, 'profit by doctor: one name', J(r, 500));
  /* the catalog of the forms, and what a person saves for the second row */
  r = await h.must('accountant', 'finCatalog', {}); const same = L => (L || []).filter(f => f.payee === 'pytwin' && f.svc === svc).map(f => f.amount); ok(r.payees.find(p => p.id === 'pytwin').one === A && !r.payees.find(p => p.id === A).one && J(same(r.feesSame)) === J([SH]) && !same(r.fees).length, 'the catalog: whose spelling it is and his share; the table itself as it was typed', same(r.feesSame));
  r = await h.must('staff', 'finCatalog', {}); ok(!r.feesSame.length && !r.fees.length, 'reception gets no shares');
  { const id = await h.add('بیمار فرم دستی'), q = await h.call('accountant', 'finInvSave', { by: 'حسابدار', inv: { id: '', sendId: uuid(), day: td, plan: id, pname: 'x', lines: [{ svc, payee: 'pytwin', init: 'pytwin', qty: 2, price: 5 * M, why: '', wk: '' }], discC: 0, discD: 0, parts: 0, note: '', pays: [] } }), l = line(id)[0] || {};
    ok(q.ok && l.payee === A && l.init === A && l.fee === 2 * SH, 'a row a person saves for the second spelling is the one payee\'s', { q, l }); ok(J(h.sql(`select distinct party from fin_line where live=1 and acc in ('5101','2103') and doc=(select doc from fin_inv where plan='${id}' and st='ok')`)) === J([{ party: 'd:' + A }]), 'and so in the ledger');
    const w = await h.call('accountant', 'finXlWork', { op: 'add', plan: id, day: td, svc, qty: 1, doc: 'pytwin', init: '', by: 'حسابدار' }); ok(w.ok && h.sql(`select doc from xl_work where plan='${id}'`)[0].doc === A, 'a typed work of the day too', w); }
  /* «پزشک کلینیک» is no person: the clinic's, also when a doctor row has that name */
  { h.sql("insert into fin_payee (id,name,kind,ord,active) values ('pyunnamed','پزشک کلینیک','doctor',901,1)"); const cl = h.sql("select id from fin_payee where kind='clinic'")[0].id, id = await run('پزشک کلینیک', PLAN, MARK('پزشک کلینیک'), 12 * M), L = line(id); ok(L.length === 2 && L.some(l => l.payee === cl && !l.fee) && !L.some(l => l.payee === 'pyunnamed'), 'a work of «پزشک کلینیک» stays the clinic\'s', L); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
