// clinic-income-form-resave.test.mjs (server): td4 review (audit2 W20) — an accountant's form re-saved unchanged keeps its recorded share, a
// clinic-income line (td4 #8: payee the clinic, the share in sp) too, even when the share table changed meanwhile. Fails on the code that priced the
// share again for a clinic-payee line (1,000,000 for 800,000).
// appointment, rebuilt: the doctor should be the default surgeon, not the plan's doctor.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 900) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const mk = async (name, f) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); if (f) setData(id, f); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.session.s.ext.sel = []; q.session.st = {}; q.planned = T(id); q.actual = T(id); return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const PID = w => h.sql(`select id from fin_payee where name like '%${w}%'`)[0].id;
const lines = (id, day) => { const pn = PN(), L = []; for (const v of h.sql(`select day, by, lines from fin_inv where plan='${id}' and st='ok'${day ? ` and day='${day}'` : ''}`)) for (const l of JSON.parse(v.lines || '[]'))
  L.push({ d: v.day, by: v.by, n: l.name || '', q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', sp: pn[l.sp] || '', sh: !!l.shOnly }); return L };
const lnF = L => L.map(l => Object.assign({ svc: l.svc, payee: l.payee, qty: l.qty, price: l.price, amtFix: l.amt, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk || '' }, l.wkl ? { wkl: l.wkl } : {}, l.sp ? { sp: l.sp } : {}, l.ci ? { ci: 1 } : {}, l.shOnly ? { shOnly: 1 } : {}));
try {
  const alv = PID('علوی'), sad = PID('صادقی'), PON = SV('پوینتیک');
  h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${PON.id}','${alv}',400000)`);
  const nA = 'بیمار فرم پونتیک', A = await mk(nA); const qA = body(A, nA); qA.session.s.pon = Object.assign({}, qA.session.s.pon, { sel: ['UR4', 'UR5'] });
  let r = await h.call('surgery', 'surgSave', qA); ok(r.ok, 'D: surgery with 2 pontics', r);
  { /* recorded before 2026-12-26 (no ses.cio): its pontic pays the surgeon a share; the day billed again gives the invoice that shape */
    const sg = JSON.parse(h.sql(`select surg from plans where id='${A}'`)[0].surg); sg.sessions.forEach(s => { delete s.cio; }); h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${A}'`);
    const ws = h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id; r = await h.call('accountant', 'finXlWork', { op: 'add', plan: A, day: h.today(), svc: ws, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, 'D: an earlier session, its day billed again', r); }
  const a = h.sql(`select * from fin_inv where plan='${A}' and st='ok' and by='خودکار'`)[0], La = JSON.parse(a.lines);
  r = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day: a.day, plan: A, lines: lnF(La), discC: 0, discD: 0, parts: 0, pays: [], note: 'فرم حسابدار' } }); ok(r.ok, 'D: the accountant saves the form in place', r);
  const P1 = lines(A).filter(l => l.n === 'پوینتیک'); console.log('D form 1', J(P1)); ok(P1.length && P1.every(l => l.by !== 'خودکار') && P1.reduce((s, l) => s + l.fee, 0) === 800000, 'D: form share 2 × 400,000', P1);
  h.sql(`update fin_fee set amount=500000 where svc='${PON.id}' and payee='${alv}'`);
  const f = h.sql(`select * from fin_inv where plan='${A}' and st='ok'`)[0], Lf = JSON.parse(f.lines);
  r = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: f.id, day: f.day, plan: A, lines: lnF(Lf), discC: 0, discD: 0, parts: 0, pays: [], note: 'فرم حسابدار' } }); ok(r.ok, 'D: the same form re-saved unchanged (share table changed meanwhile)', r);
  const P2 = lines(A).filter(l => l.n === 'پوینتیک'); console.log('D form 2', J(P2));
  ok(P2.reduce((s, l) => s + l.fee, 0) === 800000, 'D: unchanged line keeps its stored share 800,000 (W20)', P2);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
