// session-after-new-cash-terms.test.mjs (the page's own count + server): what comes after a new agreement of the 5% cash discount does not bring the earlier terms back.
// A file whose surgery was recorded before the general discount was counted by plan part ended with a difference that no work made (5% of the crowns' share). The consultant takes the 5% off, gives
//    another percent, or takes it off and gives it again, with or without «the earlier difference is in the new plan»: a session saved again as it is moves nothing, an implant out and back returns
//    to the same amounts, a healing less takes its own price, and the file, the invoices and the ledger agree at every step.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/cash-discount-of-new-agreement/session-after-new-cash-terms.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, T = ['UR6', 'UR5', 'UL4'], OLD = REC.queueAdd[0].req.id, ON = { cs: '100', disc: '5' }, ON3 = { cs: '100', disc: '3' }, OFF = { cs: '40', disc: '' }, imp = K => ({ imp: Object.fromEntries(K.map(k => [k, {}])) });
const wait = () => new Promise(r => setTimeout(r, 200));
const plan = (terms, gdv) => d => { d.brand = 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = T; d.s.crw.sel = T; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1000000', hlc: '1', hlm: 'c' }); d.pay = { opt: '1', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000', gdm: 'p', gdv, gdw: 'c', gdwhy: 'آزمون', ...terms };
  const g = gdv && w.run(d => calcPlanTotals(getPlanView(fromDoc('x', d), 1)).gd, d); if (g) Object.assign(d.pay, { gdAmt: String(g.d), gdS: String(g.dS), gdP: String(g.dP) }) };
const again = async (id, terms, zero) => { const { d: cur } = w.row(id), nm = h.sql(`select name from plans where id='${id}'`)[0].name, q = JSON.parse(JSON.stringify(REC.confirm[0].req).split(OLD).join(id).split('رضا آزمایشی').join(nm)); delete q.action; const d = q.record.data = JSON.parse(JSON.stringify(cur)); Object.assign(d.pay, terms);
  const t = w.run((id, d) => { const r = fromDoc(id, d); return { total: planTotal(r), P: getProsthesisPartTotal(r), m: PLAN_TOTAL_MARK } }, id, d); q.record.total = t.total; Object.assign(q.record, t.m, { healUnits: 1 }); d.parts = { S: t.total - t.P, P: t.P }; d._v = cur.updatedAt; if (zero) d.sgDiff = 'zero'; d.updatedAt = new Date(Date.now() + h.off() * 864e5 + 5000).toISOString(); q.next = ''; q.sendId = uuid(); await h.must('consultant', 'confirm', q); await wait() };
const settled = async id => { if (w.row(id).settle === 'pending') await h.must('staff', 'settleDone', { id, pays: [], later: 1, by: 'منشی' }) };
const surgery = async (id, earlier) => { h.sql(`update plans set queue='surgery' where id='${id}'`); const x = await w.record(id, imp(T), true, { at: new Date(Date.now() + h.off() * 864e5).toISOString(), ...(earlier ? { change: s => { delete s.gdp } } : {}) }); if (!x.r.ok) throw new Error(JSON.stringify(x.r)); await wait() };
const crowns = async id => { await h.call('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون' }); await h.must('surgery', 'prosMap', { id, map: Object.fromEntries(T.map(k => [k, 'a'])), note: '', by: 'پزشک' });
  await h.must('surgery', 'prosSess', { id, work: 'impr', ty: 'impr', pt: Object.fromEntries(T.map(k => [k, 'a'])), imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, result: '', note: '', by: 'پزشک', sendId: uuid(), noLabAck: 1, payAck: 'آزمون', force: true, sameDay: 1 }); await wait() };
const correct = async (id, K) => { const q = await w.correct(id, 1, imp(K)); if (!q.ok) throw new Error(JSON.stringify(q)); await wait() };
const healings = async (id, hl) => { const r = w.row(id), j = { id, data: r.d, surg: r.sg }, S1 = w.run((j, hl) => sessionsWithCounts(j, 1, null, hl), j, hl), share = S => w.run((id, d, S) => sessionsProsthesisShare(fromDoc(id, d), S), id, r.d, S);
  await h.must('surgery', 'surgCounts', { id, n: 1, hl, delta: w.run((j, hl) => calcSessionCountsDifference(j, 1, null, hl), j, hl), prs: share(S1), prs0: share(r.sg.sessions), exact: 1, by: 'دستیار', seen: { a: r.sg.actual, s: w.run(S => surgerySessionMarks(S), r.sg.sessions), v: r.d.updatedAt }, sendId: uuid() }); await wait() };
const invs = id => h.sql(`select day, net, cd, cr from fin_inv where plan='${id}' and st='ok' order by day, no`).map(v => ({ day: v.day, net: v.net, cash: (JSON.parse(v.cd || 'null') || {}).a || 0, of: v.cr ? JSON.parse(v.cr).day : undefined }));
const owed = id => Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b), cost = async id => (await h.must('staff', 'get', { id })).bal.total;
const agree = async (id, want, t) => { const file = await cost(id), net = w.net(id), led = owed(id); ok(Math.abs(file - want) <= 1 && Math.abs(net - want) <= 1 && led === net, t, { want, file, net, led, diff: w.row(id).sg.diff, V: invs(id) }) };
try {
  await h.call('accountant', 'finSync', {}); await wait(); h.sql(`update fin_svc set price=10500000 where name='قالبگیری پایه'`);
  for (const zero of [0, 1]) { /* an earlier file */
    const t = 'earlier file' + (zero ? ', the earlier difference said to be in the new plan' : '') + ': ', F = {}; for (const k of ['off', 'three', 'back']) { F[k] = await w.file('بیمار ' + k + zero, plan(ON, '10')); await surgery(F[k], true) } await h.travel(1); for (const id of Object.values(F)) await crowns(id); await h.travel(1);
    const rec = await cost(F.off); ok(w.row(F.off).sg.diff === 157500 && w.net(F.off) === rec, t + 'recorded 157,500 above the plan, file and invoices the same', { rec, diff: w.row(F.off).sg.diff, V: invs(F.off) });
    await again(F.off, OFF, zero); await again(F.three, ON3, zero); await again(F.back, OFF, zero); await again(F.back, ON);
    const P = Object.fromEntries(Object.entries(F).map(([k, id]) => [k, w.row(id).total])); ok(P.off - P.back === 2025000 && P.off - P.three === 1215000, t + 'the plans: 5% and 3% of the surgery less its own share', P);
    for (const [k, id] of Object.entries(F)) { await agree(id, P[k], t + k + ': agreed again'); await correct(id, T); await agree(id, P[k], t + k + ': the session saved again as it is'); await settled(id);
      await correct(id, T.slice(0, 2)); await settled(id); await correct(id, T); await settled(id); await agree(id, P[k], t + k + ': an implant taken out and put back'); }
    await healings(F.off, 2); await agree(F.off, P.off - 1000000, t + 'one healing less: 1,000,000 less'); await settled(F.off); await healings(F.off, 3); await agree(F.off, P.off, t + '  and back'); await h.travel(1); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
