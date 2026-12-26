// surgery-day-clinic-only.test.mjs (server): owner, 2026-12-26 — pontic, healing (deposit and cost) and uncovery charged on the surgery day are the clinic's
// only: no doctor name and no share on the invoice, its work labels, the reports, the Excel sheets and the ledger, although the share table has amounts for
// them. The patient's cost stays. A session recorded before (without its mark) keeps its surgeon and his share through a correction, a day billed again and
// the manager's rebuild; in the reports by doctor its patient amount is the clinic's and only the share the doctor's, with the same grand totals.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 1500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id, day = h.today();
const q1 = s => h.sql(s)[0], esc = x => JSON.stringify(x).replace(/'/g, "''");
const T = id => Number(q1(`select total from plans where id='${id}'`).total);
const setData = (id, f) => { const d = JSON.parse(q1(`select data from plans where id='${id}'`).data); f(d); h.sql(`update plans set data='${esc(d)}' where id='${id}'`); };
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const mk = async (name, f) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); if (f) setData(id, f); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', day, tk.id); await pay(id, T(id)); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true;
  q.session.s.ext.sel = []; q.session.st = {}; q.planned = T(id); q.actual = T(id); return q };
const PID = w => q1(`select id from fin_payee where name like '%${w}%'`).id, SVC = n => q1(`select id from fin_svc where name='${n}'`).id;
const auto = id => q1(`select id, total, lines from fin_inv where plan='${id}' and st='ok' and by='خودکار'`), L = id => JSON.parse(auto(id).lines);
const base = n => String(n).split(' · کاشت مجدد')[0], THREE = l => ['پوینتیک', 'آنکاوری', 'هیلینگ', 'هیلینگ امانی'].includes(base(l.name)) && !l.shOnly;
const sum = (A, k) => A.reduce((a, x) => a + (Number(x[k]) || 0), 0);
const due = p => Number(q1(`select coalesce(sum(cr)-sum(dr),0) c from fin_line where live=1 and acc='2103' and party='d:${p}'`).c) || 0;
const ses = id => JSON.parse(q1(`select surg from plans where id='${id}'`).surg).sessions;
const BASES = ['UR3', 'UR1', 'UL1', 'UL3'];
const ovdPlan = d => { d.pay.unc = 500000; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); };
const ovdBody = (id, name) => { const q = body(id, name); q.session.s.imp.sel = []; q.session.s.ovd = Object.assign({}, q.session.s.ovd, { sel: ['U:4'].concat(BASES) }); q.session.imp = {};
  BASES.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: k === 'UL3' ? 'cover' : 'heal', hs: '', rs: 'new' }; }); q.session.hlk = ['UR3', 'UR1', 'UL1']; q.session.s.pon = Object.assign({}, q.session.s.pon, { sel: ['UR4', 'UR5'] }); q.actual = T(id) + 3000000; return q };
const reports = async () => { const p = { from: day, to: day }, xl = await h.must('accountant', 'finXl', p), sv = await h.must('manager', 'mgrReport', { kind: 'svcrev', ...p }), docs = (await h.must('accountant', 'finXlSheet', { kind: 'docs', ...p })).rows, pats = (await h.must('accountant', 'finXlSheet', { kind: 'pats', ...p })).rows, s2 = (await h.must('accountant', 'finXlSheet', { kind: 's2', ...p })).rows;
  return { xl, sv, docs, pats, s2, dr: (await h.must('manager', 'm1Rep', { op: 'drRep', ...p })).rows, st: (await h.must('accountant', 'finPayee', { pid: alv, ...p })).rows } };
const alv = PID('علوی');
try {
  for (const [n, a] of [['پوینتیک', 400000], ['آنکاوری', 200000], ['هیلینگ امانی', 100000]]) h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${n === 'هیلینگ امانی' ? 'svtd1hl' : SVC(n)}','${alv}',${a})`);
  /* 1: a new session */
  const nA = 'بیمار درآمد کلینیک', A = await mk(nA, ovdPlan); let r = await h.call('surgery', 'surgSave', ovdBody(A, nA)); ok(r.ok, 'surgery with 3 healings, 4 uncoveries and 2 pontics saved', r);
  let X = L(A).filter(THREE); console.log(J(X.map(l => [l.name, l.qty, l.amt, l.fee, l.pname, l.sp, l.wkn, l.why])));
  ok(X.length === 3 && X.every(l => l.ci === 1 && l.pname === 'کلینیک' && !l.sp && !l.spn && !l.fee && !l.feeNet), 'the three lines are the clinic\'s, no doctor, no share', X);
  ok(X.every(l => !/علوی|جراح/.test([l.why, l.wkn, l.initName].join(' '))), 'no doctor in the line\'s text or work label', X.map(l => [l.why, l.wkn, l.initName]));
  ok(X.find(l => l.name === 'هیلینگ امانی').amt === 3000000 && X.find(l => l.name === 'آنکاوری').amt === 2000000, 'the patient\'s amounts are the same', X);
  ok(due(alv) === sum(L(A).filter(l => l.payee === alv), 'feeNet'), 'the ledger owes the surgeon only his own lines', due(alv));
  { const R = await reports(), is = s => ['پوینتیک', 'آنکاوری', 'هیلینگ امانی'].includes(s);
    ok(R.docs.filter(x => is(x.svc)).length === 3 && R.docs.filter(x => is(x.svc)).every(x => x.doc === 'کلینیک' && !x.fee && !x.init), 'Excel «محاسبات پزشکان»: the clinic, no doctor', R.docs.filter(x => is(x.svc)));
    ok(R.dr.filter(x => is(x.svc)).every(x => x.clinic && !x.doc && !x.fee), '«گزارش پزشکان»: the clinic, no doctor', R.dr.filter(x => is(x.svc)));
    ok(!R.st.some(x => is(x.svc)), 'the surgeon\'s statement has none of them', R.st);
    ok(R.sv.byDoc.find(x => x.k === 'کلینیک').amt >= sum(X, 'amt') && R.xl.perDoc.find(x => x.doc === 'کلینیک').amt >= sum(X, 'amt'), 'their income is the clinic\'s', { sv: R.sv.byDoc, xl: R.xl.perDoc }); }
  /* a day billed again keeps it */
  const ws = (q1(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic') and name like '%ویزیت%'`) || q1(`select id from fin_svc where active=1 and (rule is null or rule<>'clinic')`)).id;
  const again = id => h.must('accountant', 'finXlWork', { op: 'add', plan: id, day, svc: ws, qty: 1, doc: '', by: 'حسابدار' });
  const shape = id => J(L(id).filter(THREE).map(l => [l.name, l.qty, l.amt, l.fee, l.payee, l.sp || '']).sort());
  let s0 = shape(A); await again(A); ok(shape(A) === s0, 'billed again: the same lines', shape(A));
  { const s = ses(A)[0]; ok(s.cio === 1 && s.ci === 1, 'the session carries its rule', { ci: s.ci, cio: s.cio }); }
  /* 2: a session recorded before this rule: the mark taken off, the day billed again in its shape */
  const before = await reports(), nB = 'بیمار جلسه‌ی قبلی', B = await mk(nB, ovdPlan); r = await h.call('surgery', 'surgSave', ovdBody(B, nB)); ok(r.ok, 'B: surgery saved', r);
  const sg = JSON.parse(q1(`select surg from plans where id='${B}'`).surg); sg.sessions.forEach(s => { delete s.cio; }); h.sql(`update plans set surg='${esc(sg)}' where id='${B}'`); await again(B);
  X = L(B).filter(THREE); const P = X.find(l => l.name === 'پوینتیک'), H = X.find(l => l.name === 'هیلینگ امانی'), U = X.find(l => l.name === 'آنکاوری');
  ok(P.sp === alv && P.fee === 800000 && H.sp === alv && H.fee === 300000 && !U.sp && !U.fee && X.every(l => l.pname === 'کلینیک'), 'B: the earlier shape — the surgeon\'s share on pontic and healing', X.map(l => [l.name, l.pname, l.spn, l.fee]));
  const sB = shape(B); r = await h.call('manager', 'td1Reshare', { op: 'run', by: 'مدیر' }); ok(r.ok && shape(B) === sB && shape(A) === s0, 'the manager\'s rebuild changes neither', { r, B: shape(B) });
  /* a same-day correction keeps the rule of the session, whatever the page sends */
  { const e = ses(B)[0], x = JSON.parse(JSON.stringify(e)); x.cio = 1; x.note = 'اصلاح توضیح'; const o = JSON.parse(q1(`select surg from plans where id='${B}'`).surg);
    r = await h.call('surgery', 'surgEdit', { id: B, n: e.n, session: x, actual: o.actual, planned: o.planned, brand: o.brand, by: 'دکتر علوی کیا', sendId: uuid() }); console.log('correction', J(r, 300));
    ok(r.ok && ses(B)[0].cio === undefined && shape(B) === sB, 'B corrected the same day: still the earlier shape', { r, s: ses(B)[0].cio, B: shape(B) }); }
  /* reports: the patient's amount to the clinic, the share to the surgeon */
  { const R = await reports(), I = L(B), own = I.filter(l => l.payee === alv), cl = I.filter(l => l.pname === 'کلینیک'), d = (now, was, name, k, f) => (Number((now.find(x => x[k] === name) || {})[f]) || 0) - (Number((was.find(x => x[k] === name) || {})[f]) || 0), an = q1(`select name from fin_payee where id='${alv}'`).name;
    for (const [t, now, was, k] of [['svcrev', R.sv.byDoc, before.sv.byDoc, 'k'], ['perDoc', R.xl.perDoc, before.xl.perDoc, 'doc']]) {
      ok(d(now, was, an, k, 'amt') === sum(own, 'amt') && d(now, was, 'کلینیک', k, 'amt') === sum(cl, 'amt'), t + ': the patient\'s amount of pontic and healing is the clinic\'s', { own: sum(own, 'amt'), cl: sum(cl, 'amt'), a: d(now, was, an, k, 'amt'), c: d(now, was, 'کلینیک', k, 'amt') });
      ok(d(now, was, an, k, 'fee') === sum(I, 'fee') && d(now, was, 'کلینیک', k, 'fee') === 0, t + ': the shares are the surgeon\'s'); }
    const all = h.sql(`select lines from fin_inv where st='ok' and day='${day}'`).flatMap(v => JSON.parse(v.lines));
    ok([R.sv.byDoc, R.xl.perDoc].every(z => sum(z, 'amt') === sum(all, 'amt') && sum(z, 'fee') === sum(all, 'fee')), 'the grand totals are those of the invoices', { all: sum(all, 'amt'), sv: sum(R.sv.byDoc, 'amt') });
    ok(sum(R.docs, 'bill') === sum(all, 'amt') && sum(R.docs, 'fee') === sum(all, 'fee') && sum(R.docs, 'qty') === sum(all, 'qty') && sum(R.pats, 'bill') === sum(all, 'amt') && sum(R.pats, 'qty') === sum(all, 'qty'), 'the Excel sheets keep every total');
    const D = R.docs.filter(x => x.name === nB && x.svc === 'پوینتیک'); ok(D.length === 2 && D.some(x => x.doc === an && x.fee === 800000 && x.bill === 0) && D.some(x => x.doc === 'کلینیک' && x.fee === 0 && x.bill === P.amt), 'docs sheet: the share row of the surgeon, the amount row of the clinic', D);
    ok(R.pats.filter(x => x.name === nB && x.svc === 'پوینتیک').every(x => x.doc === 'کلینیک' && x.bill === P.amt), 'patients\' sheet: the clinic\'s amount');
    const S = R.st.filter(x => x.pname === nB && x.svc === 'پوینتیک'); ok(S.length === 1 && S[0].amt === 0 && S[0].fee === 800000, 'the surgeon\'s statement: only the share', S); }
  /* 3: a person's form of the same works: saved without a doctor being asked for, no share */
  { const nC = 'بیمار فرم دستی', C = await mk(nC, ovdPlan); r = await h.call('surgery', 'surgSave', ovdBody(C, nC)); ok(r.ok, 'C: surgery saved', r);
    const a = auto(C), sug = (await h.must('accountant', 'finSuggest', { id: C, day })).lines, F = sug.filter(THREE); ok(F.length === 3 && F.every(l => l.payee === PID('کلینیک') && !l.sp && l.ci === 1 && l.init === l.payee), 'the suggested lines of the form are the clinic\'s', F);
    r = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day, plan: C, lines: sug.map(l => ({ svc: l.svc, payee: l.payee, qty: l.qty, price: l.price, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk, ...(l.sp ? { sp: l.sp } : {}), ...(l.ci ? { ci: 1 } : {}) })), discC: 0, discD: 0, parts: 0, pays: [], note: '' } }); ok(r.ok, 'the form is saved', r);
    const v = h.sql(`select total, lines from fin_inv where plan='${C}' and st='ok'`), X = v.flatMap(x => JSON.parse(x.lines)).filter(THREE); ok(X.length === 3 && X.every(l => l.pname === 'کلینیک' && !l.sp && !l.fee) && sum(v, 'total') === Number(a.total), 'on the form: no doctor, no share, the same total', { X, t: v.map(x => x.total), a: a.total }); }
  /* 4: a doctor picked on the form for such a work: the work linked to the line keeps it the clinic's; the same service without a link is the doctor's extra work */
  { const nD = 'بیمار پزشک انتخابی', D = await mk(nD, ovdPlan); r = await h.call('surgery', 'surgSave', ovdBody(D, nD)); ok(r.ok, 'D: surgery saved', r); const a = auto(D), d0 = due(alv);
    const sug = (await h.must('accountant', 'finSuggest', { id: D, day })).lines, pick = l => ({ svc: l.svc, qty: l.qty, price: l.price, fee0: l.fee0, why: l.why, wk: l.wk, ...(THREE(l) ? { payee: alv, init: alv, sp: alv } : { payee: l.payee, init: l.init, ...(l.sp ? { sp: l.sp } : {}), ...(l.ci ? { ci: 1 } : {}) }) });
    r = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day, plan: D, lines: sug.map(pick).concat({ svc: SVC('پوینتیک'), payee: alv, qty: 1, wk: '' }), discC: 0, discD: 0, parts: 0, pays: [], note: '' } }); ok(r.ok, 'D: the form is saved', r);
    const X = h.sql(`select lines from fin_inv where plan='${D}' and st='ok'`).flatMap(x => JSON.parse(x.lines)).filter(THREE), W = X.filter(l => l.wk), E = X.filter(l => !l.wk);
    ok(W.length === 3 && W.every(l => l.pname === 'کلینیک' && l.ci === 1 && !l.sp && !l.fee && !/علوی/.test(l.initName) && l.clinicOnly === undefined), 'D: the three linked lines stay the clinic\'s, no doctor, no share', W);
    ok(sum(W, 'amt') === sum(JSON.parse(a.lines).filter(THREE), 'amt'), 'D: their amounts are the same', W.map(l => l.amt));
    ok(E.length === 1 && E[0].payee === alv && E[0].fee === 400000 && due(alv) === d0 + 400000, 'D: only the extra pontic pays the doctor, in the ledger too', { E, d: due(alv) - d0 }); }
  /* 5: the same pick on a session recorded before: as the person wrote it */
  { const X = (await h.must('accountant', 'finSuggest', { id: B, day })).lines, sad = PID('صادقی'), P = X.find(l => l.name === 'پوینتیک'); ok(P && !P.clinicOnly, 'B: its pontic is not held for the clinic', P); const a = auto(B);
    r = await h.call('accountant', 'finInvSave', { by: 'حسابدار تست', inv: { id: a.id, day, plan: B, lines: X.map(l => ({ svc: l.svc, payee: l === P ? sad : l.payee || sad, qty: l.qty, price: l.price, init: l === P ? sad : l.init, fee0: l.fee0, why: l.why, wk: l.wk, ...(l !== P && l.sp ? { sp: l.sp } : {}), ...(l !== P && l.ci ? { ci: 1 } : {}) })), discC: 0, discD: 0, parts: 0, pays: [], note: '' } });
    const Q = h.sql(`select lines from fin_inv where plan='${B}' and st='ok'`).flatMap(x => JSON.parse(x.lines)).filter(l => l.name === 'پوینتیک'); ok(r.ok && Q.length === 1 && Q[0].payee === sad, 'B: the doctor picked on it stays', { r, Q }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
