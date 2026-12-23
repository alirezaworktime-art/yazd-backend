// uncovery-old-record-doer.test.mjs (server): td4 #8 (owner) — an uncovery record without a doctor (by reception, no appointment) pays the default
// surgeon on the invoice, never the plan's doctor; the same rule as the record (recordUncoveredTeeth). Fails on the code that fell back to the plan's doctor.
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
  const alv = PID('علوی'), sad = PID('صادقی'); let r;
  /* E: plan doctor صادقی; an uncovery record by reception (no appointment) → a re-save of that day */
  const U = SV('آنکاوری'); h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${U.id}','${alv}',200000),('${U.id}','${sad}',250000)`);
  const nE = 'بیمار آنکاوری قدیمی منشی', E = await mk(nE, d => { d.h.doc = 'دکتر صادقی'; }); const qE = body(E, nE); Object.keys(qE.session.imp).forEach(k => { qE.session.imp[k] = Object.assign({}, qE.session.imp[k], { ht: 'cover' }); });
  r = await h.call('surgery', 'surgSave', qE); ok(r.ok, 'E: surgery saved', r);
  await h.travel(1); const d1 = h.today(), at = new Date(Date.now() + h.off() * 864e5).toISOString();
  const pr = JSON.parse(h.sql(`select pros from plans where id='${E}'`)[0].pros || '{}'); pr.unc = {}; Object.keys(qE.session.imp).forEach(k => { pr.unc[k] = { at, by: 'منشی' }; });
  h.sql(`update plans set pros='${JSON.stringify(pr).replace(/'/g, "''")}' where id='${E}'`);
  h.sql('CREATE TABLE IF NOT EXISTS unc_rec (plan TEXT, tooth TEXT, life TEXT, day TEXT, by TEXT, src TEXT, at TEXT, PRIMARY KEY (plan, tooth, life))');
  Object.keys(qE.session.imp).forEach(k => h.sql(`insert or ignore into unc_rec (plan, tooth, life, day, by, src, at) values ('${E}','${k}','${qE.session.at}','${d1}','منشی','unc','${at}')`));
  r = await h.call('accountant', 'finXlWork', { op: 'add', plan: E, day: d1, svc: h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, 'E: a rebuild of the uncovery day', r);
  const SE = lines(E, d1).filter(l => l.sh); console.log('E', J(SE));
  ok(SE.length === 1 && /علوی/.test(SE[0].sp), 'E: reception, no appointment → the default surgeon (not the plan doctor صادقی)', SE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
