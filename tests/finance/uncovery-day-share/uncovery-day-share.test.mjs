// uncovery-day-share.test.mjs (server): td4 #8 review — the uncovery share on the uncovery day: one share per uncovered base (a surgery day kept in the
// old shape, where the surgeon was already paid, gives none again); a re-implanted base takes the half service's share; a base uncovered with no doctor
// recorded (reception closed the task) is the uncovery appointment's doctor, else the default surgeon — never «منشی». Run: WORKER=<bundle> node …
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.session.s.ext.sel = []; q.session.st = {}; Object.keys(q.session.imp).forEach(k => { q.session.imp[k] = Object.assign({}, q.session.imp[k], { ht: 'cover' }); }); q.planned = T(id); q.actual = T(id); return q };
const PN = () => Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name]));
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const PID = w => h.sql(`select id from fin_payee where name like '%${w}%'`)[0].id;
const lines = (id, day) => { const pn = PN(), L = []; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'${day ? ` and day='${day}'` : ''}`)) for (const l of JSON.parse(v.lines || '[]'))
  L.push({ n: l.name || '', q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', sp: pn[l.sp] || '', sh: !!l.shOnly }); return L };
const uncover = async (id, doc) => { for (const tk of h.tasks(id).filter(t => t.kind === 'uncover' && !t.done)) {
  if (doc) await h.must('staff', 'apptSave', { appt: { plan: id, name: 'x', phone: '09131234567', day: h.today(), time: '12:00', dur: '30', kind: 'uncover', doc, note: '', by: 'منشی', onl: '0' }, aid: '', task: tk.id, sendId: uuid() });
  const r = await h.call('staff', 'taskDone', { id: tk.id, how: 'did', note: '', by: 'منشی' }); if (!r.ok) return r; } return { ok: true } };
const unc = id => (JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}').unc) || {};
try {
  const alv = PID('علوی'), sad = PID('صادقی'), U = SV('بستن هیلینگ');
  h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${U.id}','${alv}',200000),('${U.id}','${sad}',250000)`);
  /* E: the surgery day kept in the old shape (a hand invoice paying the surgeon the uncovery share) */
  const nE = 'بیمار آنکاوری فاکتور قدیمی', E = await mk(nE); let r = await h.call('surgery', 'surgSave', body(E, nE)); ok(r.ok, 'E: surgery saved, every base covered', r);
  const dE = h.today(), iv = h.sql(`select id, lines from fin_inv where plan='${E}' and st='ok'`)[0], L0 = JSON.parse(iv.lines); let nU = 0;
  L0.forEach(l => { if (l.name === 'آنکاوری') { nU = Number(l.qty); l.payee = alv; l.pname = 'د.علوی کیا'; l.fee = l.feeNet = nU * 200000; delete l.ci; delete l.sp; delete l.spn; } });
  h.sql(`update fin_inv set by='حسابدار', lines='${JSON.stringify(L0).replace(/'/g, "''")}' where id='${iv.id}'`); ok(nU === 2, 'E: the kept day paid the surgeon 2 uncovery shares', L0.map(l => [l.name, l.qty, l.fee]));
  /* td4 (owner): E's surgery was recorded before the release: its session without the server's mark (ses.ci) — a base placed then had its share paid with the surgery */
  { const sg = JSON.parse(h.sql(`select surg from plans where id='${E}'`)[0].surg); sg.sessions.forEach(s => { s.at = new Date(Date.parse(s.at) - 3 * 864e5).toISOString(); delete s.ci; /* recorded before the release: without the server's mark */ }); h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${E}'`); }
  /* F: a re-implant session (rh) with the re-implanted base UR6 and LR6, both covered */
  const nF = 'بیمار آنکاوری کاشت مجدد', F = await mk(nF); const qF = body(F, nF); qF.session.rh = 1; qF.cnt = 2; qF.session.imp.UR6 = Object.assign({}, qF.session.imp.UR6, { rs: 'redo', ri: 1, rp: 0 });
  r = await h.call('surgery', 'surgSave', qF); ok(r.ok, 'F: re-implant surgery saved', r);
  const RH = SV('بستن هیلینگ · کاشت مجدد'), rf = RH && h.sql(`select amount from fin_fee where svc='${RH.id}' and payee='${sad}'`)[0]; ok(rf && Number(rf.amount) === 125000, 'F: the half uncovery service gives صادقی half his share', rf);
  await h.travel(1); const d1 = h.today(); ok(d1 !== dE, 'a day later');
  /* E uncovered by reception, no appointment: the doctor is the default surgeon (6) — and no second share (3) */
  r = await uncover(E, ''); ok(r.ok, 'E: uncovered (reception closes the task, no appointment)', r);
  const uE = unc(E); ok(Object.keys(uE).length === 2 && Object.values(uE).every(u => /علوی/.test(u.by)), '6: no doctor recorded → the default surgeon, never «منشی»', uE);
  const LE = lines(E, d1).filter(l => l.sh || l.n.startsWith('آنکاوری')); ok(!LE.some(l => l.fee > 0), '3: a base placed before the release (its share paid with the surgery): no uncovery share again', LE);
  /* F uncovered by صادقی (appointment): the re-implanted base at the half share, the other full */
  r = await uncover(F, 'دکتر صادقی'); ok(r.ok, 'F: uncovered by دکتر صادقی', r);
  const LF = lines(F, d1).filter(l => l.sh); console.log('F', J(LF));
  ok(LF.length === 2 && LF.some(l => l.n === 'بستن هیلینگ · کاشت مجدد' && l.q === 1 && l.fee === 125000 && /صادقی/.test(l.sp)) && LF.some(l => l.n === 'بستن هیلینگ' && l.q === 1 && l.fee === 250000 && /صادقی/.test(l.sp)), '4: the re-implanted base 125,000 (half), the other 250,000', LF);
  const dr = await h.must('manager', 'm1Rep', { op: 'drRep', from: d1, to: d1 }), D = (dr.rows || []).filter(x => x.plan === F); ok(D.reduce((a, x) => a + x.fee, 0) === 375000, '«گزارش پزشکان» the same 375,000', D);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
