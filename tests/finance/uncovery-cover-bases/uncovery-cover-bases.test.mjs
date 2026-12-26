// uncovery-cover-bases.test.mjs (server): td4 #6/#11 — a session saved with ucv: 1 has uncovery only on its «کاور» bases: 2 cover + 2 healing + 1 custom healing + 1 «بدون کاور و هیلینگ»
// → invoice «آنکاوری» × 2 at the plan tariff, surgeon's share × 2, doctors' report the same, uncovery booking for the 2 cover teeth only, stock takes cover/healing only
// (none: neither); a re-implanted healing base gets no half uncovery; the surgery-login estimate (getUncoverCostAdjustment) counts cover bases only; a session saved before td4 (no ucv) keeps
// uncovery on every base. Run: WORKER=<bundle> node …
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const setData = (id, f) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const UNC = 500000, FEE = 200000, TEETH = ['UR6', 'UR5', 'UR4', 'UL4', 'UL5', 'UL6'], HT = { UR6: 'cover', UR5: 'cover', UR4: 'heal', UL4: 'heal', UL5: 'chl', UL6: 'none' };
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  setData(id, d => { d.pay.unc = UNC; d.s.imp = Object.assign({}, d.s.imp, { sel: TEETH.slice(), jc: {} }); d.s.ovd = Object.assign({}, d.s.ovd, { sel: [] }); });
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, ucv, redo) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action;
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.st = {}; q.session.s.ext.sel = [];
  q.session.s.imp = Object.assign({}, q.session.s.imp, { sel: TEETH.slice(), jc: {} }); q.session.s.ovd = Object.assign({}, q.session.s.ovd, { sel: [] }); q.session.imp = {};
  TEETH.forEach(k => { q.session.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: HT[k], hs: '', rs: redo === k ? 'redo' : 'new' }; });
  if (redo) { q.session.rh = 1; q.cnt = 2; } if (ucv) q.session.ucv = 1; else delete q.session.ucv; delete q.session.hlk; delete q.session.hl; q.session.unc = 3; q.planned = T(id); q.actual = T(id); return q };
const SV = n => h.sql(`select * from fin_svc where name='${n}'`)[0];
const lines = id => { const pn = Object.fromEntries(h.sql('select id, name from fin_payee').map(r => [r.id, r.name])), L = [];
  for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push({ n: l.name, q: Number(l.qty), price: Number(l.price), amt: Number(l.amt), fee: Number(l.fee) || 0, p: pn[l.payee] || '' }); return L };
const stockKinds = id => h.sql(`select i.kind k, count(*) n from inv_moves m join inv_items i on i.id=m.item where m.ref='${id}' and m.type='use' group by i.kind`).reduce((a, r) => (a[r.k] = Number(r.n), a), {});
try {
  const U = SV('آنکاوری'); h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${U.id}', id, ${FEE} from fin_payee where name like '%علوی%'`);
  /* A: td4 session: 2 cover, 2 healing, 1 custom healing, 1 neither */
  const nA = 'بیمار کاور و هیلینگ', A = await mk(nA);
  let r = await h.call('surgery', 'surgSave', body(A, nA, true)); ok(r.ok, 'A: session saved (finished)', r);
  const s1 = JSON.parse(h.sql(`select surg from plans where id='${A}'`)[0].surg).sessions.slice(-1)[0]; ok(s1.ucv === 1 && s1.imp.UL6.ht === 'none', 'A: the session keeps ucv and «none»', { ucv: s1.ucv, ht: s1.imp.UL6 });
  await h.must('accountant', 'finSync', {});
  const L = lines(A), Un = L.filter(l => l.n === 'آنکاوری'); console.log('linesA', J(L.map(l => [l.n, l.q, l.price, l.fee, l.p]), 900));
  ok(Un.length === 1 && Un[0].q === 2 && Un[0].price === UNC && Un[0].amt === 2 * UNC, '#11 invoice: «آنکاوری» × 2 (cover bases only) at the plan tariff', Un);
  ok(Un.length === 1 && Un[0].fee === 0 && Un[0].p === 'کلینیک', '#11 td4 #8: the uncovery × 2 is clinic income, no share on the surgery day (the doctor who uncovers gets it that day)', Un);
  const from = h.today(), dr = await h.must('manager', 'm1Rep', { op: 'drRep', from, to: from }); const DR = (dr.rows || []).filter(x => x.plan === A && x.svc === 'آنکاوری');
  ok(DR.length && DR.reduce((a, x) => a + x.fee, 0) === 0, '#11 «گزارش پزشکان»: no uncovery share on the surgery day (td4 #8)', DR);
  const tk = h.tasks(A).filter(t => t.kind === 'uncover'); ok(tk.length === 1 && J(tk[0].info.split(',').sort()) === J(['UR5', 'UR6']), '#11 uncovery booking: the 2 cover teeth only', tk.map(t => t.info));
  const st = stockKinds(A); ok(st.cover === 2 && st.heal === 2 && st.fix === 6, '#6 stock: 6 fixtures, 2 cover screws, 2 healings (custom healing and «none»: neither)', st);
  /* #9 the Excel reports name the base's choice: «آرشيو ايمپلنت» (finXl) and the visit form (finXlForm) */
  { const x = await h.must('accountant', 'finXl', { from, to: from }), N = (x.arch || []).filter(r => r.plan === A).map(r => r.note).sort();
    ok(JSON.stringify(N) === JSON.stringify(['بدون کاور و هیلینگ', 'کاستومایز هیلینگ', 'کاور', 'کاور', 'هیلینگ', 'هیلینگ'].sort()), '#9 Excel «آرشيو ايمپلنت»: کاور / هیلینگ / کاستومایز هیلینگ / بدون کاور و هیلینگ', N);
    const f = JSON.stringify(await h.must('accountant', 'finXlForm', { id: A, day: from })); ok(['کاستومایز هیلینگ', 'بدون کاور و هیلینگ'].every(t => f.includes(t)) && !/اباتمنت|کاور اسکرو/.test(f), '#9 Excel visit form: the same labels, no «اباتمنت» / «کاور اسکرو»', f.slice(0, 300)); }
  /* B: the same session saved by a page before td4 (no ucv): uncovery on every base, as billed before */
  const nB = 'بیمار جلسه‌ی قدیمی', B = await mk(nB);
  r = await h.call('surgery', 'surgSave', body(B, nB, false)); ok(r.ok, 'B: old-shape session saved', r); await h.must('accountant', 'finSync', {});
  const UB = lines(B).filter(l => l.n === 'آنکاوری'); ok(UB.length === 1 && UB[0].q === 6 && UB[0].amt === 6 * UNC && UB[0].fee === 0 && UB[0].p === 'کلینیک', 'B: a session without ucv keeps «آنکاوری» × 6 (clinic income, td4 #8)', UB);
  /* C: a re-implanted healing base: no half uncovery line for it; the 2 cover bases at full tariff */
  const nC = 'بیمار کاشت مجدد هیلینگ', C = await mk(nC);
  r = await h.call('surgery', 'surgSave', body(C, nC, true, 'UR4')); ok(r.ok, 'C: session with a re-implanted healing base saved', r); await h.must('accountant', 'finSync', {});
  const LC = lines(C), UC = LC.filter(l => /آنکاوری/.test(l.n)); ok(UC.length === 1 && UC[0].n === 'آنکاوری' && UC[0].q === 2 && UC[0].amt === 2 * UNC, 'C: uncovery × 2 at full tariff, no half-tariff uncovery for the healing base', UC);
  /* D: the surgery login's estimate (a request without pm): the uncovery fee moves by the cover bases against the plan's units (2 − 6 = −4 × 500,000) */
  const nD = 'بیمار برآورد سرور', D = await mk(nD); const qD = body(D, nD, true); delete qD.pm; qD.planned = 0; qD.actual = 0; qD.cq = 0;
  r = await h.call('surgery', 'surgSave', qD); const sgD = JSON.parse(h.sql(`select surg from plans where id='${D}'`)[0].surg);
  ok(r.ok && sgD.est === 1 && sgD.actual === T(D) - 4 * UNC, 'D: estimated surgery amount = plan total − 4 uncovery (only 2 of 6 bases have a cover)', { actual: sgD.actual, total: T(D), est: sgD.est });
  const nE = 'بیمار برآورد قدیمی', E = await mk(nE); const qE = body(E, nE, false); delete qE.pm; qE.planned = 0; qE.actual = 0; qE.cq = 0;
  r = await h.call('surgery', 'surgSave', qE); const sgE = JSON.parse(h.sql(`select surg from plans where id='${E}'`)[0].surg);
  ok(r.ok && sgE.actual === T(E), 'E: an old-shape session estimate: uncovery of all 6 bases, as planned (no change)', { actual: sgE.actual, total: T(E) });
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
