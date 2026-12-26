// reimplant-half-tariff.test.mjs (server): re-implant session (rh: 1) → the surgery of that tooth at half tariff on the invoice and in the doctor share (GBR and GBR* units typed as re-implant, its extraction, alveoloplasty of its quadrant, sinus of its side, its uncovery unit, its ticked healing), the healing return gives back what was charged and leaves no debt, the rest of the session at full tariff, the fixture line «کاشت مجدد»; a session without rh (recorded before) bills as before
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const nidOf = b => { const s = String(b).padStart(9, '0').slice(-9); let t = 0; for (let i = 0; i < 9; i++) t += Number(s[i]) * (10 - i); const r = t % 11; return s + (r < 2 ? r : 11 - r); };
const plan = d => { d.s.gbr.price = '2,000,000'; d.s.ext.price = '1,000,000'; d.s.ext.sel = ['UR6', 'UL5']; d.s.alv.price = '3,000,000'; d.s.alv.sel = ['q1', 'q3']; d.s.sin.ip = Object.assign({}, d.s.sin.ip, { o: '8,000,000' }); d.s.sin.isel = ['o:راست']; d.s.gbr.cnt = '4'; };
const mk = async (name, nid) => { const id = await h.add(name); if (nid) h.sql(`update plans set nid='${nid}' where id='${id}'`); await h.plan(id, name); setData(id, d => { plan(d); if (nid) d.h.nid = nid; }); await h.confirm(id, name, 'book'); setData(id, d => { d.pay = Object.assign({}, d.pay, { unc: '1,000,000' }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '600,000' }); }); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, rh) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; const S = q.session; S.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.cnt = 2; /* a session by an earlier rule: refused from a page that does not know the free uncovery */
  S.imp.UR6 = Object.assign({}, S.imp.UR6, { rs: 'redo', ri: 1, rp: 0 }); if (rh) S.rh = 1;
  S.s.ext.sel = ['UR6', 'UL5']; S.s.alv.sel = ['q1', 'q3']; S.s.sin.isel = ['o:راست']; S.s.gbr = Object.assign({}, S.s.gbr, { sel: [], cnt: '4', gt: { n: 3, s: 2, r: 2, rs: 1, by: {}, sby: {} } }); S.s.gbr.cnt = '5'; S.hlk = ['UR6', 'LR6']; S.hl = 2; S.imp.UR6.ht = 'heal'; S.imp.LR6 = Object.assign({}, S.imp.LR6, { ht: 'heal' });
  const T = Number(h.sql(`select total from plans where id='${id}'`)[0].total); q.planned = T; q.actual = T; return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const lines = id => { const pn = PN(); const L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: l.name || '', q: Number(l.qty), price: Number(l.price), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '' }); return L };
const sum = (L, n, f = 'q') => L.filter(l => l.n === n).reduce((a, l) => a + l[f], 0);
try {
  const fee = (n, a) => h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${SV(n).id}', id, ${a} from fin_payee where name like '%علوی%'`);
  if (!SV('GBR ستاره‌دار')) h.sql(`insert or ignore into fin_svc (id,name,cat,price,rule,ord,active) select 'svtd1gs','GBR ستاره‌دار',cat,price,rule,ord,1 from fin_svc where name='GBR 1'`); /* as ensureStarredGbrService makes it */
  fee('GBR 1', 1000000); fee('GBR ستاره‌دار', 800000); fee('آنکاوری', 600000); fee('نسج سخت 1', 400000); fee('آلوئولوپلاستی', 1200000); fee('سینوس باز 1', 3000000);
  const nm = 'بیمار کاشت مجدد', id = await mk(nm);
  let r = await h.call('surgery', 'surgSave', body(id, nm, 1)); ok(r.ok, 'surgery session with a re-implant (UR6) saved', r);
  const P = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data).s, N = v => Number(String(v || '').replace(/[^0-9]/g, '')) || 0, half = v => Math.round(N(v) / 2);
  const L = lines(id); console.log('lines', J(L.map(l => [l.n, l.q, l.price, l.fee]), 1400));
  ok(sum(L, 'GBR 1 · کاشت مجدد') === 2 && L.find(l => l.n === 'GBR 1 · کاشت مجدد').price === half(P.gbr.price) && half(P.gbr.price) > 0, 'GBR: the 2 re-implant units at half the plan tariff', L);
  ok(sum(L, 'GBR 1') === 1, 'GBR: the other GBR at full tariff', L);
  ok(sum(L, 'GBR ستاره‌دار · کاشت مجدد') === 1 && sum(L, 'GBR ستاره‌دار') === 1 && sum(L, 'GBR ستاره‌دار · کاشت مجدد', 'fee') === 400000, 'GBR*: its own re-implant counter, 1 unit at half (share 400,000), 1 full', L);
  ok(sum(L, 'آنکاوری · کاشت مجدد') === 1 && sum(L, 'آنکاوری') === 1 && L.find(l => l.n === 'آنکاوری · کاشت مجدد').price === 500000 && sum(L, 'آنکاوری · کاشت مجدد', 'fee') === 0, 'uncovery: the re-implanted base at half (500,000), the other base full; td4 #8: clinic income, the share goes to who uncovers on that day', L);
  ok(sum(L, 'هیلینگ امانی · کاشت مجدد') === 1 && sum(L, 'هیلینگ امانی') === 1 && L.find(l => l.n === 'هیلینگ امانی · کاشت مجدد').price === 300000 && L.find(l => l.n === 'هیلینگ امانی').price === 600000, 'healing: the re-implanted base ticked → half (300,000), the other full', L);
  { const C = h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines)).filter(l => /^(هیلینگ امانی|آنکاوری)/.test(l.name)); ok(C.length === 4 && C.every(l => l.ci === 1 && l.pname === 'کلینیک' && !l.sp && !l.fee), 'healing and uncovery, full and half: the clinic\'s, no doctor and no share', C); }
  ok(sum(L, 'نسج سخت 1 · کاشت مجدد') === 1 && sum(L, 'نسج سخت 1') === 1, 'extraction: the re-implanted tooth half, the other tooth full', L);
  ok(L.find(l => l.n === 'نسج سخت 1 · کاشت مجدد').price * 2 === L.find(l => l.n === 'نسج سخت 1').price, 'extraction: half of the full extraction price', L);
  ok(sum(L, 'آلوئولوپلاستی · کاشت مجدد') === 1 && sum(L, 'آلوئولوپلاستی') === 1 && L.find(l => l.n === 'آلوئولوپلاستی · کاشت مجدد').price === half(P.alv.price) && L.find(l => l.n === 'آلوئولوپلاستی').price === N(P.alv.price), 'alveoloplasty: its quadrant half, the other quadrant full (plan tariff)', L);
  ok(sum(L, 'سینوس باز 1 · کاشت مجدد') === 1 && !sum(L, 'سینوس باز 1') && L.find(l => l.n === 'سینوس باز 1 · کاشت مجدد').price === half((P.sin.ip || {}).o), 'sinus of its side: half the plan tariff', L);
  ok(sum(L, 'کاشت مجدد') === 1, 'the fixture line «کاشت مجدد» stays', L);
  ok(sum(L, 'GBR 1 · کاشت مجدد', 'fee') === 2 * 500000 && sum(L, 'GBR 1', 'fee') === 1000000, 'doctor share: half per re-implant GBR unit, full for the other', L);
  ok(sum(L, 'نسج سخت 1 · کاشت مجدد', 'fee') === 200000 && sum(L, 'آلوئولوپلاستی · کاشت مجدد', 'fee') === 600000 && sum(L, 'سینوس باز 1 · کاشت مجدد', 'fee') === 1500000, 'doctor share: half for extraction, alveoloplasty and sinus', L);
  const H = SV('GBR 1 · کاشت مجدد'); ok(H && Number(H.price) === Math.round(Number(SV('GBR 1').price) / 2), 'the half service is in the catalog at half the list price', H);
  const day = h.today(), dr = await h.must('manager', 'm1Rep', { op: 'drRep', from: day, to: day }); const D = (dr.rows || []).filter(x => x.plan === id && /کاشت مجدد/.test(x.svc || ''));
  ok(D.reduce((a, x) => a + x.fee, 0) === 1000000 + 200000 + 600000 + 1500000 + 400000, '«گزارش پزشکان» shows the half shares (td4 #8: no uncovery share on the surgery day)', D);
  /* the invoice built again: same lines, no second bill */
  const s2 = (await h.must('accountant', 'finSuggest', { id, day })).lines; ok(s2.filter(l => l.name === 'GBR 1 · کاشت مجدد').reduce((a, l) => a + l.qty, 0) === 2, 'the suggestion again: still 2 half GBR units', s2);
  /* the healing return gives back what was charged (600,000 + 300,000), and the patient owes nothing for it */
  h.sql(`update plans set queue='done' where id='${id}'`); const BAL = () => Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party like '%${id}%'`)[0].b), bal0 = BAL();
  let hr = await h.call('staff', 'hlReturn', { id, n: 1, by: 'پذیرش' }); ok(hr.ok && hr.amount === 600000, 'return of the first healing: 600,000 (full one first)', hr);
  hr = await h.call('staff', 'hlReturn', { id, n: 1, by: 'پذیرش' }); ok(hr.ok && hr.amount === 300000, 'return of the re-implant healing: 300,000 (what was charged)', hr);
  hr = await h.call('staff', 'hlReturn', { id, n: 1, by: 'پذیرش' }); ok(!hr.ok, 'no third return', hr);
  const sgx = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg); ok(sgx.hlBack === 900000, 'the file\'s cost falls by exactly the 900,000 charged', sgx.hlBack);
  const bal = BAL(); ok(bal0 - bal === 900000, 'patient account: the returns take exactly the 900,000 charged off (never more, no new debt)', [bal0, bal]);
  /* a session recorded before this rule (no rh): bills as before */
  const nm2 = 'بیمار کاشت مجدد قدیمی', id2 = await mk(nm2, nidOf(Date.now() % 1e9));
  r = await h.call('surgery', 'surgSave', body(id2, nm2, 0)); ok(r.ok, 'an older-shape re-implant session (no rh) saved', r);
  const L2 = lines(id2); ok(!L2.some(l => /· کاشت مجدد/.test(l.n)) && sum(L2, 'GBR 1') === 3 && sum(L2, 'نسج سخت 1') === 2, 'no rh: everything at full tariff as before', L2.map(l => [l.n, l.q]));
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
