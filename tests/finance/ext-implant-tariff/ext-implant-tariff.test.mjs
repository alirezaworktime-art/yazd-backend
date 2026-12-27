// ext-implant-tariff.test.mjs (server): EXT IMPLANT (extraction + immediate implant) per tooth: surgery day → invoice line «EXT IMPLANT» × teeth at the plan tariff (the implant its own line) → doctor share (another doctor for marked teeth) → «گزارش پزشکان»; a plain extraction the same day stays «نسج سخت 1»; the settings tariff exi_start (the start of a new plan) syncs the EXT IMPLANT service price, the extraction tariff no longer does
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const mk = async (name, f) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); if (f) setData(id, f); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  const T = Number(h.sql(`select total from plans where id='${id}'`)[0].total); q.planned = T; q.actual = T; return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const lines = id => { const pn = PN(); const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: l.name || '', q: Number(l.qty), price: Number(l.price), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', why: l.why || '' }); return L };
try {
  const E = SV('EXT IMPLANT'); ok(!!E, 'the service «EXT IMPLANT» is in the catalog', E);
  h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${E.id}', id, 2000000 from fin_payee where name like '%علوی%'`);
  h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${E.id}', id, 1500000 from fin_payee where name like '%صادقی%'`);
  /* the plan prices EXT IMPLANT per tooth (tariff 6,000,000) and two plain extractions at 700,000 */
  const nm = 'بیمار اکست ایمپلنت', id = await mk(nm, d => { d.s.exi = { sel: ['UR6', 'UR5', 'UL6'], price: '6,000,000' }; d.s.ext = Object.assign({}, d.s.ext, { sel: ['LL8'], price: '700,000' }); });
  const q = body(id, nm); q.session.s.exi = { sel: ['UR6', 'UR5', 'UL6'] }; q.session.s.ext = Object.assign({}, q.session.s.ext, { sel: ['LL8'] });
  q.session.st = Object.assign({}, q.session.st || {}, { exi: { UL6: 'دکتر صادقی' } });
  let r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'surgery session with 3 EXT IMPLANT teeth and an extraction saved', r);
  const L = lines(id); console.log('lines', J(L.map(l => [l.n, l.q, l.price, l.fee, l.p]), 900));
  const X = L.filter(l => l.n === 'EXT IMPLANT');
  ok(X.reduce((a, l) => a + l.q, 0) === 3 && X.every(l => l.price === 6000000), 'invoice: «EXT IMPLANT» × 3 at the plan tariff 6,000,000', X);
  ok(X.reduce((a, l) => a + l.amt, 0) === 18000000, 'invoice amount 18,000,000', X);
  const ex = L.filter(l => l.n === 'نسج سخت 1'); ok(ex.reduce((a, l) => a + l.q, 0) === 1 && ex[0].price === 700000, 'the plain extraction the same day is still «نسج سخت 1» (not EXT IMPLANT)', ex);
  ok(L.some(l => /هزینه جراحی/.test(l.n)), 'the implants are billed on their own lines', L.map(l => l.n));
  const fees = X.reduce((a, l) => a + l.fee, 0), sad = X.filter(l => /صادقی/.test(l.p)).reduce((a, l) => a + l.q, 0);
  ok(sad === 1 && fees === 2 * 2000000 + 1500000, 'doctor shares: 2 teeth the surgeon (2 × 2,000,000), 1 tooth دکتر صادقی (1,500,000)', X);
  const from = h.today(), dr = await h.must('manager', 'm1Rep', { op: 'drRep', from, to: from }); const D = (dr.rows || []).filter(x => x.plan === id && x.svc === 'EXT IMPLANT');
  ok(D.reduce((a, x) => a + x.fee, 0) === fees, '«گزارش پزشکان» shows the same EXT IMPLANT shares', D);
  /* invoice built again (same day): no second bill */
  await h.must('accountant', 'finSuggest', { id, day: h.today() }); const s2 = (await h.must('accountant', 'finSuggest', { id, day: h.today() })).lines.filter(l => l.name === 'EXT IMPLANT');
  ok(s2.reduce((a, l) => a + l.qty, 0) === 3, 'the suggestion again: still 3 units', s2);
  /* settings: «EXT IMPLANT · هر دندان» → the EXT IMPLANT service; the extraction tariff no longer writes it */
  const st = JSON.parse((h.sql(`select v from kv where k='settings'`)[0] || {}).v || '{}'); st.prices = st.prices || {}; st.prices.exi_start = { price: '6,500,000' }; st.prices.exi = { price: '500,000' }; st.prices.ext = { price: '900,000' };
  await h.call('manager', 'settings', { settings: st }); await h.call('manager', 'm14Cat', {});
  ok(Number(SV('EXT IMPLANT').price) === 6500000, 'settings «EXT IMPLANT · هر دندان» sets the service price, the amount kept from before does not', SV('EXT IMPLANT'));
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
