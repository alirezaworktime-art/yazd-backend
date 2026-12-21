// other-services-unit-price.test.mjs (server): td4 #5 «سایر خدمات» — the typed amount is ONE unit; count × amount in the patient balance, the invoice line (qty / unit price), the doctor's share and «گزارش پزشکان»; a manager correction keeps the unit rule; a row saved before td4 (no u) keeps its old total. Run: WORKER=<bundle> node other-services-unit-price.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = false; q.session.last = 0; q.last = 0;
  const T = Number(h.sql(`select total from plans where id='${id}'`)[0].total); q.planned = T; q.actual = T; q.session.s.ext.sel = []; q.session.st = {}; return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const lines = id => { const pn = PN(); const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: l.name || '', q: Number(l.qty), price: Number(l.price), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', why: l.why || '' }); return L };
const bal = async id => (await h.must('consultant', 'get', { id })).bal || {};
const ses = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).sessions;
try {
  const M = h.sql(`select * from fin_svc where name='متفرقه'`)[0]; h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${M.id}', id, 100000 from fin_payee where name like '%صادقی%'`);
  /* a new session: two unit-priced rows (3 × 500,000 and 3 × 700,000 — the second does not divide a total, so the old rule would have billed it once) */
  const n1 = 'بیمار سایر واحدی', id1 = await mk(n1); const b0 = await bal(id1);
  const q1 = body(id1, n1); q1.session.oth = [{ t: 'خدمت واحدی', amt: '500,000', u: 1 }, { t: 'خدمت دوم', amt: '700,000', u: 1 }]; q1.session.othx = [{ teeth: ['UR1', 'UR2', 'UR3'], n: 3, doc: 'دکتر صادقی' }, { teeth: [], n: 3, doc: 'دکتر صادقی' }]; q1.actual = q1.planned + 3600000;
  let r = await h.call('surgery', 'surgSave', q1); ok(r.ok, 'session with two unit-priced «سایر خدمات» rows saved', r);
  let S = ses(id1); ok(S[0].oth.every(o => o.u === 1) && S[0].oth[0].amt === 500000 && S[0].othx[0].n === 3, 'the rows are stored with the unit mark and the unit amount', S[0].oth);
  const b1 = await bal(id1); ok(b1.total === b0.total + 3600000, 'balance: the patient owes 3 × 500,000 + 3 × 700,000 = 3,600,000 before the finish', { b0: b0.total, b1: b1.total });
  let L = lines(id1).filter(l => /سایر خدمات/.test(l.why)); console.log('oth lines', J(L));
  const a = L.find(l => /خدمت واحدی/.test(l.why)), c = L.find(l => /خدمت دوم/.test(l.why));
  ok(a && a.n === 'متفرقه' && a.q === 3 && a.price === 500000 && a.amt === 1500000 && /صادقی/.test(a.p) && a.fee === 300000, 'invoice: «متفرقه» × 3 at 500,000 = 1,500,000, share 3 × 100,000', a);
  ok(c && c.q === 3 && c.price === 700000 && c.amt === 2100000 && c.fee === 300000, 'invoice: the second row × 3 at 700,000 = 2,100,000 (qty = count, never a split total)', c);
  const dr = await h.must('manager', 'm1Rep', { op: 'drRep', from: h.today(), to: h.today() }); const D = (dr.rows || []).filter(x => x.plan === id1 && x.svc === 'متفرقه');
  ok(D.reduce((t, x) => t + x.fee, 0) === 600000 && D.reduce((t, x) => t + x.amt, 0) === 3600000, '«گزارش پزشکان»: the same amounts and shares', D);
  /* the manager corrects the session (count 3 → 2 on the first row): the unit stays, the cost follows */
  const fx = JSON.parse(JSON.stringify(S[0])); fx.othx[0].n = 2; fx.othx[0].teeth = ['UR1', 'UR2'];
  r = await h.call('manager', 'surgFix', { id: id1, n: 1, session: fx, actual: q1.planned + 3100000, by: 'مدیر', sendId: uuid() }); ok(r.ok, 'manager correction saved', r);
  S = ses(id1); ok(S[0].oth[0].u === 1 && S[0].oth[0].amt === 500000, 'the correction keeps the unit mark', S[0].oth);
  const b2 = await bal(id1); ok(b2.total === b0.total + 3100000, 'balance after the correction: 2 × 500,000 + 3 × 700,000 = 3,100,000', { b0: b0.total, b2: b2.total });
  L = lines(id1).filter(l => /خدمت واحدی/.test(l.why)); ok(L.length === 1 && L[0].q === 2 && L[0].amt === 1000000 && L[0].fee === 200000, 'invoice after the correction: × 2 = 1,000,000, share 200,000', L);
  /* a row saved before td4 (no unit mark): its amount stays the whole cost */
  const n2 = 'بیمار سایر قدیمی', id2 = await mk(n2); const c0 = await bal(id2);
  const q2 = body(id2, n2); q2.session.oth = [{ t: 'خدمت قدیمی', amt: '3,000,000' }]; q2.session.othx = [{ teeth: ['UR1', 'UR2', 'UR3'], n: 3, doc: 'دکتر صادقی' }]; q2.actual = q2.planned + 3000000;
  r = await h.call('surgery', 'surgSave', q2); ok(r.ok, 'old-shape row saved', r);
  ok(!ses(id2)[0].oth[0].u, 'an old-shape row gets no unit mark', ses(id2)[0].oth);
  const c1 = await bal(id2); ok(c1.total === c0.total + 3000000, 'old row: the patient owes its 3,000,000 (not 3 × 3,000,000)', { c0: c0.total, c1: c1.total });
  L = lines(id2).filter(l => /سایر خدمات/.test(l.why)); ok(L.length === 1 && L[0].amt === 3000000 && L[0].q === 3 && L[0].price === 1000000, 'old row: invoice 3 × 1,000,000 = 3,000,000 as before', L);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
