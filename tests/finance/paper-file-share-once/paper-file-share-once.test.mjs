// paper-file-share-once.test.mjs (server), work item fa1 N-paper-share-twice — cross-review: a paper file's treatment (sessions s.arc, written by the paper form) already
// carries its doctor share on the paper line (fa1 E, listPaperFileShareRows). A «کار امروز» on that day made xlAuto → finSuggest rebuild the automatic invoice from
// the paper sessions too («هزینه جراحی <brand>» with the share, the re-implant line), so «مالی» and «گزارش پزشکان» counted the share twice; the
// stage marker the paper form writes in the prosthesis log («ورود از پرونده‌ی کاغذی…»: the NEXT stage, not work done) became an impression line.
// Now invoice suggestions (automatic and the accountant's form) never read paper-course sessions or those marker rows; work on the site still counts.
// Run: node scripts/run-test.mjs tests/finance/paper-file-share-once/paper-file-share-once.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const J = (x, n = 900) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start().catch(async () => { await W(3000); return A.start() }); const M = 1e6; const sum = (r, k) => (r || []).reduce((a, x) => a + (Number(x[k]) || 0), 0);
const D0 = h.today(), dd = n => new Date(Date.parse(D0) + n * 864e5).toISOString().slice(0, 10), OLD = dd(-40), AK = 'د. اکبر پور';
try {
  await h.call('manager', 'm1Rep', {}); await h.call('manager', 'm43Get', {});
  const sid = n => h.sql(`select id from fin_svc where name='${n}'`)[0].id, ak = h.sql(`select id from fin_payee where name='${AK}'`)[0].id;
  const sv = sid('معاینه');
  ok((await h.call('manager', 'm43Save', { rows: [{ svc: sid('هزینه جراحی رووت'), payee: ak, mode: 'a', val: '2000000' }, { svc: sv, payee: ak, mode: 'a', val: '300000' }], by: 'مدیر' })).ok, 'manager sets the shares (Root surgery 2M, exam 0.3M)');
  const arc = (name, lines, extra) => h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, sendId: uuid(), arc: Object.assign({ v6: 1, name, phone: '0913' + String(1000000 + Math.floor(Math.random() * 8999999)), nid: '', age: '40', city: 'یزد', doc: AK, pfile: '', disc: {}, settled: false, rem: '', open: false, pays: [], lines }, extra || {}) });
  const imp = (day, t, price, x) => Object.assign({ id: 'l' + uuid().slice(0, 10), k: 'imp', day, doc: AK, teeth: [t], n: 1, price, imp: { [t]: { b: 'Root', d: '4', l: '10' } } }, x || {});
  const rep = async (from, to) => { const m = await h.must('manager', 'm1Rep', { from, to }), d = await h.must('manager', 'm1Rep', { op: 'drRep', from, to }); return { m1: m.docs.total, dr: sum(d.rows, 'pay'), rows: d.rows.map(r => [r.src, r.svc, r.qty, r.pay]) }; };
  const inv = (P, day) => h.sql(`select by, day, lines from fin_inv where plan='${P}' and st='ok'` + (day ? ` and day='${day}'` : '')).map(x => ({ by: x.by, day: x.day, lines: JSON.parse(x.lines).map(l => ({ name: l.name, qty: l.qty, fee: l.fee, why: l.why })) }));
  const work = (P, day) => h.call('accountant', 'finXlWork', { op: 'add', plan: P, day, svc: sv, qty: 1, doc: ak, init: '', note: 'x', by: 'حسابدار' });

  /* 1) a finished paper file: Root implant UR6 + a re-implant UL6 (ri 1) on OLD; the accountant adds an exam («کار امروز») on that day */
  const P = (await arc('کاغذی یک', [imp(OLD, 'UR6', 10 * M), imp(OLD, 'UL6', 6 * M, { ri: 1 })])).id;
  const sg = JSON.parse(h.sql(`select surg from plans where id='${P}'`)[0].surg);
  ok((sg.sessions || []).length === 1 && sg.sessions[0].arc && Object.keys(sg.sessions[0].imp || {}).length === 2, 'the paper form wrote one paper session (arc) with two implants', sg.sessions);
  ok(Object.values(sg.sessions[0].imp || {}).some(m => m.rs === 'redo'), 'one of them is a re-implant (rs redo)', sg.sessions[0].imp);
  const b0 = await rep(OLD, OLD);
  ok(b0.rows.filter(r => r[0] === 'arc').length >= 1 && b0.dr > 0, 'before: «گزارش پزشکان» shows the paper share from the paper lines (fa1 E)', b0);
  const sgA = await h.must('accountant', 'finSuggest', { id: P, day: OLD });
  ok(!(sgA.lines || []).some(l => /جراحی|کاشت مجدد|GBR/.test(l.name)), 'the accountant\'s invoice form suggests nothing from the paper course', sgA.lines);
  const dbt0 = (await h.must('manager', 'm1Rep', {})).debt.total;
  const r1 = await work(P, OLD); ok(r1.ok, 'accountant adds a day work on the paper day', r1);
  const v1 = inv(P, OLD), b1 = await rep(OLD, OLD);
  ok(v1.length === 1 && v1[0].by === 'خودکار', 'one automatic invoice on that day', v1);
  ok(v1.length === 1 && v1[0].lines.length === 1 && v1[0].lines[0].name === 'معاینه' && v1[0].lines[0].fee === 300000, 'it holds only the day work (exam, share 0.3M) — no surgery / re-implant line of the paper course', v1);
  ok(b1.dr - b0.dr === 300000, '«گزارش پزشکان»: the paper share once + the exam share (+0.3M only)', { b0, b1 });
  ok(b1.m1 - b0.m1 === 300000, '«مالی»: same number (+0.3M only)', { b0: b0.m1, b1: b1.m1 });
  ok(b1.rows.filter(r => r[0] === 'inv' && /جراحی|کاشت مجدد/.test(r[1])).length === 0, 'no invoice row of the paper treatment in the doctors\' report', b1.rows);
  /* the day work is removed again: the automatic invoice is voided, the paper share stays */
  const wid = h.sql(`select id from xl_work where plan='${P}' and del=0`)[0].id;
  const r2 = await h.call('accountant', 'finXlWork', { op: 'del', id: wid, plan: P, by: 'حسابدار' }); ok(r2.ok, 'accountant deletes the day work', r2);
  const b2 = await rep(OLD, OLD); ok(inv(P, OLD).length === 0 && b2.dr === b0.dr && b2.m1 === b0.m1, 'after the delete: no invoice, the reports are back to the paper share', { inv: inv(P, OLD), b2 });
  { const d2 = (await h.must('manager', 'm1Rep', {})).debt.total; ok(d2 === dbt0, 'right after the delete the debt total is back at once (the voided invoice leaves the 60 s cache of invoices outside the plan)', { dbt0, d2 }); }

  /* 2) a paper file still in treatment, entered today with «next stage: impression»: the prosthesis log marker (today) is not an impression done today */
  const Q = (await arc('کاغذی دو', [imp(OLD, 'LR6', 4 * M)], { open: true, type: 'fix', stage: 'impr' })).id;
  const pr = JSON.parse(h.sql(`select pros from plans where id='${Q}'`)[0].pros);
  ok((pr.log || []).some(l => l.k === 'impr' && /^ورود از پرونده‌ی کاغذی/.test(l.note || '')), 'the paper form wrote the stage marker k=impr today', pr.log);
  const q0 = await rep(D0, D0), r3 = await work(Q, D0); ok(r3.ok, 'accountant adds a day work today on that file', r3);
  const v3 = inv(Q, D0), q1 = await rep(D0, D0);
  ok(v3.length === 1 && v3[0].lines.length === 1 && v3[0].lines[0].name === 'معاینه', 'the automatic invoice holds only the exam — no «قالبگیری» line from the marker', v3);
  ok(q1.dr - q0.dr === 300000, '«گزارش پزشکان» today: +0.3M only', { q0, q1 });

  /* 3) a normal file: the surgery on the site still makes its automatic invoice line with the share (unchanged) */
  const nm = 'بیمار عادی', N = await h.add(nm); await h.plan(N, nm); await h.confirm(N, nm, 'book'); const tk = h.tasks(N).find(t => t.kind === 'book'); await h.appt(N, nm, 'surg', D0, tk.id);
  await h.must('consultant', 'payAdd', { id: N, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60 * M, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id: N });
  const sN = await h.surg(N, nm); ok(sN && sN.ok, 'surgery on the site recorded', sN);
  const vN = inv(N, D0); ok(vN.length === 1 && vN[0].by === 'خودکار' && vN[0].lines.filter(l => /^هزینه جراحی/.test(l.name)).length === 2, 'a site surgery still gets its automatic «هزینه جراحی …» lines (one per implant)', vN);
} catch (e) { console.log('ERR', e.stack || e.message); bad++ }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); process.exit(bad ? 1 : 0);
