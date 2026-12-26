// invoice-file-number.test.mjs (server): reception gives the file number at discharge, after the automatic invoice of the surgery day was made (owner, 2026-12-26). Every
// accounting list, form and report shows the number of the file then; the stored invoices, vouchers and amounts stay as they were. A number written on the invoice wins.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/invoice-file-number/invoice-file-number.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const books = () => JSON.stringify([h.sql('select * from fin_inv order by id'), h.sql('select * from fin_doc order by id'), h.sql('select * from fin_line order by doc, acc, party, dr, cr')]);
const surgery = async (name, nid) => { const a = await h.add(name, { nid, phone: '0913' + nid.slice(0, 7) }); await h.plan(a, name); await h.confirm(a, name, 'book'); await h.appt(a, name, 'surg', h.today(), h.tasks(a).find(t => t.kind === 'book').id); await h.must('staff', 'q9Allow', { id: a, reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id: a }); await h.surg(a, name, false); return a };
try {
  const N1 = 'بیمار شماره‌دار', N2 = 'بیمار بی‌شماره', a = await surgery(N1, '4430000000'), b = await surgery(N2, '4430000018'), day = h.today(), P = { from: day, to: day };
  /* a paper number only (no site number): an empty h.file must not hide it */
  h.sql(`update plans set data=json_set(data,'$.h.file','','$.h.pfile','P-55') where id='${b}'`);
  const all = async () => { const o = {}, n = rows => rows.filter(r => [N1, N2].includes(r.name || r.pname || r.pat));
    for (const role of ['accountant', 'manager', 'staff']) o['invoices ' + role] = n((await h.must(role, 'finInvList', P)).items).map(r => [r.pname, r.file]);
    for (const [i, id] of [a, b].entries()) o['one invoice ' + i] = (await h.must('staff', 'finInvList', { party: 'p:' + id })).items.map(r => [r.pname, r.file]);
    for (const kind of ['docs', 'pats', 's2', 'bank']) o['sheet ' + kind] = n((await h.must('accountant', 'finXlSheet', { kind, ...P })).rows).map(r => [r.name, r.file]);
    for (const role of ['accountant', 'manager']) for (const id of [a, b]) { const f = (await h.must(role, 'finXlForm', { id, day })).patient; o['form ' + role + ' ' + f.name] = [[f.name, f.file]] }
    const m = await h.must('manager', 'm1Rep', P); o['doctor shares'] = n(m.docs.rows).map(r => [r.pat, r.file]); o.implants = n(m.imp.rows).map(r => [r.pat, r.file]); o['services of doctors'] = n((await h.must('manager', 'm1Rep', { op: 'drRep', ...P })).rows).map(r => [r.pat, r.file]); return o };
  const money = async () => { const m = await h.must('manager', 'm1Rep', P), d = await h.must('manager', 'm1Rep', { op: 'drRep', ...P }); return JSON.stringify([m.docs.total, m.rcv.total, m.profit, m.docs.rows.map(r => [r.no, r.amt, r.fee]), d.rows.map(r => [r.no, r.qty, r.amt, r.net, r.fee, r.pay]), (await h.must('accountant', 'finInvList', P)).items.map(r => [r.no, r.total, r.net, r.fees, r.pfile])]) };
  let x = await all(); const i0 = h.sql(`select * from fin_inv where plan='${a}'`); ok(i0.length === 1 && i0[0].by === 'خودکار' && !i0[0].pfile, 'the automatic invoice was made before the file has a number', i0.map(v => [v.by, v.pfile]));
  ok(Object.entries(x).every(([k, L]) => L.length && L.filter(r => r[0] === N1).every(r => r[1] === '')), 'a file without a number has none in any list', x);
  const b0 = books(), m0 = await money(); await h.must('staff', 'fxFile', { op: 'set', id: a, file: '70015', by: 'منشی' }); x = await all();
  for (const [k, L] of Object.entries(x)) ok(L.length && L.every(r => String(r[1]) === (r[0] === N1 ? '70015' : 'P-55')), k + ': every row shows the number of its file', L);
  ok(books() === b0, 'invoices, vouchers and ledger lines are stored as they were'); ok(await money() === m0, 'the amounts of the reports are the same');
  /* the invoice saved as it was opened keeps an empty number; a number written on it wins over the file's */
  const v = (await h.must('accountant', 'finInvList', P)).items.find(r => r.plan === a), form = n => ({ inv: { id: v.id, at: h.sql(`select at from fin_inv where id='${v.id}'`)[0].at, sendId: A.uuid(), day: v.day, plan: v.plan, pname: v.pname, nid: v.nid, phone: v.phone, pfile: n, discC: v.discC, discD: v.discD, parts: v.parts, note: v.note, pays: [], fr: [], lines: v.lines.map(l => ({ svc: l.svc, payee: l.payee, sp: l.sp, ci: l.ci, shOnly: l.shOnly, qty: l.qty, price: l.price, amtFix: l.amt, init: l.init, fee0: l.fee0, why: l.why, wk: l.wk, wkl: l.wkl })) } });
  ok(v.pfile === '' && v.file === '70015', 'the shown number is beside the stored one, not in its place', [v.pfile, v.file]);
  await h.must('accountant', 'finInvSave', form(v.pfile)); x = h.sql(`select pfile, net, total, fees from fin_inv where id='${v.id}'`)[0]; ok(!x.pfile && x.net === v.net && x.total === v.total && x.fees === v.fees, 'saved untouched: no number is written on it and no amount changes', x);
  await h.must('accountant', 'finInvSave', form('88')); x = await all(); ok(x['invoices accountant'].find(r => r[0] === N1)[1] === '88' && x['services of doctors'].filter(r => r[0] === N1).every(r => r[1] === '88'), 'a number written on the invoice is the one shown', x);
  /* a patient without a file */
  const s = h.sql(`select id from fin_svc where name='CT scan' or cat='o' limit 1`)[0].id; await h.must('accountant', 'finInvSave', { inv: { id: '', sendId: A.uuid(), day, plan: '', pname: 'مراجع آزاد', nid: '', phone: '', pfile: '', lines: [{ svc: s, payee: 'py0', qty: 1, price: 1000000 }], discC: 0, discD: 0, parts: 0, pays: [], note: '' } });
  ok((await h.must('accountant', 'finInvList', P)).items.find(r => r.pname === 'مراجع آزاد').file === '', 'a patient without a file: the list still answers, without a number');
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
