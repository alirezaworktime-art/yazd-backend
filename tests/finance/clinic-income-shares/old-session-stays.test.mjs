// old-session-stays.test.mjs (server): td4 (owner: no rebuild of the past) — a surgery session recorded before the release (no ses.ci, the server's
// own mark) and its automatic invoice in the old shape (pontic and surgery-day uncovery to the surgeon with his share, the healing deposit the
// clinic's without a share) stay exactly as billed when the day is billed again (a day work added, the manager's «بازسازی سهم هر پزشک»): no new
// share, no false «… غیرفعال شده …» warning, the rebuild's dry run counts no change, and the base's uncovery pays no second share.
// Fails on the code that told old from new by time / gave every clinic-income line a share on every day (healing 300,000, warnings, «change»).
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 1500) => JSON.stringify(x).slice(0, n);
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
const inv = id => h.sql(`select id, day, by, total, fees, lines from fin_inv where plan='${id}' and st='ok' order by no`);
const lines = id => { const pn = PN(), L = []; for (const v of inv(id)) for (const l of JSON.parse(v.lines || '[]'))
  L.push({ d: v.day, by: v.by, n: l.name || '', q: Number(l.qty), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '', sp: pn[l.sp] || '', sh: !!l.shOnly }); return L };
const due = pid => Number(h.sql(`select coalesce(sum(cr)-sum(dr),0) c from fin_line where live=1 and acc='2103' and party='d:${pid}'`)[0].c) || 0;
/* the old shape, as the code before the release recorded it: each clinic-income line back to its doctor (fee from the table × qty; the surgery-day
   uncovery to the surgeon), the healing deposit the clinic's with no share; its recorded units the same; the session without the server's mark */
const FEE = (svc, p) => Number((h.sql(`select amount from fin_fee where svc='${svc}' and payee='${p}'`)[0] || {}).amount) || 0;
const makeOld = (id, surgeon) => { const sg = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg); sg.sessions.forEach(s => { delete s.ci; delete s.cio; });
  h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${id}'`);
  for (const v of h.sql(`select id, lines from fin_inv where plan='${id}' and st='ok' and by='خودکار'`)) { const L = JSON.parse(v.lines);
    for (const l of L) { if (!l.ci) continue; const hl = /^هیلینگ امانی/.test(l.name), p = hl ? l.payee : (l.sp || surgeon), f = hl ? 0 : FEE(l.svc, p) * Number(l.qty);
      if (!hl) { l.payee = p; l.pname = PN()[p] || ''; } delete l.sp; delete l.spn; delete l.ci; l.fee = f; l.feeNet = f;
      if (l.wk) h.sql(`update wk_unit set payee='${p}', sp=null, fee=${hl ? 0 : FEE(l.svc, p)} where plan='${id}' and wk='${String(l.wk).replace(/'/g, "''")}'`); }
    h.sql(`update fin_inv set lines='${JSON.stringify(L).replace(/'/g, "''")}', fees=${L.reduce((a, l) => a + (Number(l.fee) || 0), 0)}, wkw=null where id='${v.id}'`); } };
try {
  const alv = PID('علوی'), U = SV('آنکاوری'), PON = SV('پوینتیک');
  h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${U.id}','${alv}',200000),('${PON.id}','${alv}',400000),('svtd1hl','${alv}',100000)`);
  /* A: 2 implants (cover) + 1 pontic */
  const nA = 'بیمار روز قدیمی', A = await mk(nA); const q = body(A, nA); q.session.s.pon = Object.assign({}, q.session.s.pon, { sel: ['UR4'] });
  let r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'A: surgery saved', r);
  ok(JSON.parse(h.sql(`select surg from plans where id='${A}'`)[0].surg).sessions.every(s => s.ci === 1), 'a session recorded by this server carries its mark (ses.ci)');
  /* B: overdenture 4 bases, 3 healings ticked */
  const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
  const BASES = ['UR3', 'UR1', 'UL1', 'UL3'], nB = 'بیمار هیلینگ قدیمی', B = await h.add(nB); await h.plan(B, nB); await h.confirm(B, nB, 'book');
  setData(B, d => { d.pay.unc = 500000; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); });
  { const tk = h.tasks(B).find(t => t.kind === 'book'); await h.appt(B, nB, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id: B, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(B), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id: B }); }
  const qB = body(B, nB); qB.session.s.imp.sel = []; qB.session.s.ovd = Object.assign({}, qB.session.s.ovd, { sel: ['U:4'].concat(BASES) }); qB.session.imp = {};
  BASES.forEach(k => { qB.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: k === 'UL3' ? 'cover' : 'heal', hs: '', rs: 'new' }; }); qB.session.hlk = ['UR3', 'UR1', 'UL1']; qB.actual = T(B) + 3000000;
  r = await h.call('surgery', 'surgSave', qB); ok(r.ok, 'B: surgery with 3 healings saved', r);
  makeOld(A, alv); makeOld(B, alv);
  const d0 = h.today(), L0 = lines(A), LB0 = lines(B); console.log('OLD A', J(L0.map(l => [l.n, l.q, l.amt, l.fee, l.p, l.sp]))); console.log('OLD B', J(LB0.map(l => [l.n, l.q, l.amt, l.fee, l.p, l.sp])));
  const fu0 = L0.filter(l => l.n === 'آنکاوری').reduce((a, l) => a + l.fee, 0); ok(fu0 > 0, 'old shape: the surgeon has the uncovery share on the surgery day', L0);
  const fB = L => L.filter(l => /^(هیلینگ|آنکاوری|پوینتیک)/.test(l.n)).map(l => [l.n, l.q, l.amt, l.fee, l.p, l.sp]);
  /* 1 and 3: the old days billed again */
  const ws = h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic') and name like '%ویزیت%'`)[0]?.id || h.sql(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)[0].id;
  for (const [X, L, n] of [[A, L0, 'A'], [B, LB0, 'B']]) { r = await h.call('accountant', 'finXlWork', { op: 'add', plan: X, day: d0, svc: ws, qty: 1, doc: '', by: 'حسابدار' }); ok(r.ok, n + ': old day billed again (a day work added)', r);
    ok(J(fB(lines(X))) === J(fB(L)), n + ': the pontic / uncovery / healing lines stay exactly as billed (no new share)', { before: fB(L), after: fB(lines(X)) });
    const w = h.sql(`select wkw from fin_inv where plan='${X}' and st='ok' and by='خودکار'`)[0]; ok(!w.wkw, n + ': no new warning on the old automatic invoice', w); }
  const due0 = due(alv); /* the journal of the old days (the SQL above made their lines old without posting) */
  const dry = await h.call('manager', 'td1Reshare', { op: 'dry', by: 'مدیر' }); ok(dry.ok && dry.change === 0, 'the rebuild\'s dry run counts no change for the old days', dry);
  r = await h.call('manager', 'td1Reshare', { op: 'run', by: 'مدیر' });
  ok(J(fB(lines(A))) === J(fB(L0)) && J(fB(lines(B))) === J(fB(LB0)), 'after the rebuild button the old lines are unchanged', { A: fB(lines(A)), B: fB(lines(B)) });
  ok(due(alv) === due0, `after the rebuild button the journal owes the surgeon the same (${due0} expected, ${due(alv)} actual)`);
  /* 2: the old base uncovered later: no second share */
  await h.travel(1); const d1 = h.today();
  for (const tk of h.tasks(A).filter(t => t.kind === 'uncover' && !t.done)) { r = await h.call('staff', 'taskDone', { id: tk.id, how: 'did', note: '', by: 'منشی' }); ok(r.ok, 'A: uncovered', r); }
  ok(!lines(A).some(l => l.d === d1 && /^آنکاوری/.test(l.n) && l.fee > 0), 'A: no second uncovery share on the uncovery day', lines(A).filter(l => l.d === d1));
  ok(due(alv) === due0, `after the uncovery the journal owes the surgeon the same (${due0} expected, ${due(alv)} actual)`);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
