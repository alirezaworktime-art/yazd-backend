// discount-above-work.test.mjs (the page's own count + server): a general discount above the surgery work done takes from the crowns of the sessions too, never from the healing and
// «سایر خدمات», which are charged in full. The prosthesis share of the recorded cost is what is left of the work, so the surgery part of the file is what the automatic invoice and the
// ledger hold: after every session, a correction, a count changed in the patient file, the tariff of a re-implant, the cash discount given later, a sheet opened before a count, a removal.
// Run: WORKER=<bundle> node discount-above-work.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, M = 1e6, HEAL = 1000000, T4 = ['UR6', 'UR5', 'UR4', 'UL4'];
const plan = (pay, teeth = T4, iOnly = 0) => d => { d.brand = 'ko'; d.h = Object.assign({}, d.h, iOnly ? { iOnly: 1 } : {}); Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = teeth; d.s.crw.sel = iOnly ? [] : teeth; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: String(HEAL), hlc: '1', hlm: 'c' });
  d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000', gdw: 'c', gdwhy: 'آزمون', ...pay }; const g = w.run(d => calcPlanTotals(getPlanView(fromDoc('x', d), 1)).gd, d); Object.assign(d.pay, { gdAmt: String(g.d), gdS: String(g.dS), gdP: String(g.dP) }) };
const P33 = { gdm: 'p', gdv: '33' }, P50 = { gdm: 'p', gdv: '50' }, imp = (...K) => ({ imp: Object.fromEntries(K.map(k => [k, {}])) });
const owed = id => Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b);
/* the file, its invoices and the ledger, with the page's own amounts of the recorded sessions */
const agree = (id, t, surgery) => { const { sg } = w.row(id), S = sg.actual - sg.prs - (sg.m52d ? Number(sg.m52d.amt) : 0), a = w.amounts(id, sg.sessions), x = { cost: sg.actual, prs: sg.prs, surgery: S, invoices: Number(w.net(id)), ledger: owed(id), page: [a.actual, a.prs] };
  ok(x.invoices === S && x.ledger === S && a.actual === sg.actual && Math.min(a.prs, a.actual) === sg.prs && (surgery === undefined || S === surgery), t, x); return x };
const share = (id, S) => w.run((id, d, S) => sessionsProsthesisShare(fromDoc(id, d), S), id, w.row(id).d, S);
const count = async (id, n, uc, more) => { const r = w.row(id), j = { id, data: r.d, surg: r.sg }, S1 = w.run((j, n, uc) => typeof sessionsWithCounts === 'function' ? sessionsWithCounts(j, n, uc, undefined) : j.surg.sessions, j, n, uc);
  return h.call('staff', 'surgCounts', { id, n, uc, delta: w.run((j, n, uc) => calcSessionCountsDifference(j, n, uc, undefined), j, n, uc), prs: share(id, S1), prs0: share(id, r.sg.sessions), exact: 1, by: 'پذیرش', seen: { a: r.sg.actual, s: w.run(S => surgerySessionMarks(S), r.sg.sessions), v: r.d.updatedAt }, sendId: uuid(), ...more }) };
try {
  await h.call('accountant', 'finSync', {});
  { const id = await w.file('بیمار سی و سه درصد', plan(P33)); let x = await w.record(id, imp('UR6'), false), a = agree(id, 'the first of four implants: the healing stays in the surgery part', HEAL); ok(x.r.ok && a.cost === 3235000 && a.prs === 2235000, 'its cost and prosthesis share', a);
    /* a count: the discount takes the uncovery too, off the crown first left */
    let q = await count(id, 1, 3); a = agree(id, 'three uncoveries: still all taken by the discount', HEAL); ok(q.ok && a.cost === 4235000 && a.prs === 3235000, 'the crown is cut by a million less', { q, a });
    q = await count(id, 1, 2, { prs: 99 * M }); ok(q.ok && w.row(id).sg.prs === 3235000, 'a share that moved more than the work is not taken', { q, p: w.row(id).sg.prs }); await count(id, 1, 3); q = await count(id, 1, null); a = agree(id, 'the automatic count again', HEAL); ok(q.ok && a.cost === 3235000, 'the first cost again', { q, a });
    await w.toSurgery(id); x = await w.record(id, imp('UR5'), false); agree(id, 'the second implant: more work than the discount', 12200000);
    await w.toSurgery(id); x = await w.record(id, imp('UR4', 'UL4'), true); a = agree(id, 'all four: the plan', 44200000); ok(a.cost === w.row(id).total, 'the cost is the plan\'s', a);
    q = await w.correct(id, 3, imp('UR4')); agree(id, 'the last session corrected'); q = await w.drop(id); ok(q.ok, 'the last session removed', q); agree(id, 'without it', 12200000); q = await w.drop(id); ok(q.ok, 'the second session removed', q); agree(id, 'only the first again', HEAL) }
  { const id = await w.file('بیمار نصف', plan(P50)); await w.record(id, imp('UR6'), true); const a = agree(id, 'half the plan, one implant: only the healing is left', HEAL); ok(a.cost === HEAL && a.prs === 0, 'nothing of the crown is left', a); await w.correct(id, 1, imp('UR6', 'UR5')); agree(id, 'corrected to two implants', 2 * HEAL); await w.correct(id, 1, imp(...T4)); agree(id, 'corrected to the whole plan') }
  { const id = await w.file('بیمار خدمت دیگر', plan(P33)); const x = await w.record(id, imp('UR6'), true, { change: s => { s.oth = [{ t: 'خدمت آزمون', amt: 350000, u: 1 }] } }); ok(x.r.ok, 'with another service', x.r); agree(id, '«سایر خدمات» stay in the surgery part too', HEAL + 350000) }
  { const id = await w.file('بیمار فقط پایه', plan(P50, T4, 1)); await w.record(id, imp('UR6'), true); agree(id, 'implants only: the healing', HEAL) }
  /* 100% cash: nothing of the work is left to discount */
  { const id = await w.file('بیمار تمام نقد', plan({ ...P33, cs: '100', disc: '5' })); await w.record(id, imp('UR6'), true); agree(id, '100% cash: the healing in full', HEAL); await count(id, 1, 5); agree(id, '100% cash, five uncoveries', HEAL) }
  /* a cash discount given later is of the work left, never of the healing */
  { const id = await w.file('بیمار تخفیف بعدی', plan(P33)); await w.record(id, imp('UR6', 'UR5'), true); let q = await h.call('staff', 'm52SurgDisc', { id, op: 'on', by: 'منشی' }); const c = () => Number((w.row(id).sg.m52d || {}).amt); ok(q.ok && c() === 510000, 'the cash discount of the work left', { q, c: c() }); agree(id, 'the cash discount given later', 11690000);
    await w.correct(id, 1, imp('UR6')); agree(id, 'then one implant fewer', HEAL); await count(id, 1, 3); agree(id, 'and a count', HEAL) }
  /* the tariff of a re-implant */
  { const id = await w.file('بیمار کاشت مجدد', plan(P50)); await w.record(id, { imp: { UR6: { rs: 'redo', ri: 1, rp: '' }, UR5: {} } }, false); const a0 = agree(id, 'a re-implant and an implant'), r = w.row(id), j = { id, data: r.d, surg: r.sg };
    const q0 = w.run(j => { Object.assign(patientBalanceState, { id: j.id, j }); const S1 = typeof sessionsWithReimplantTariff === 'function' ? sessionsWithReimplantTariff(j, 1, 'UR6', 8000000) : j.surg.sessions, rec = fromDoc(j.id, j.data); return { delta: calcReimplantTariffDelta(1, 'UR6', 8000000), prs: sessionsProsthesisShare(rec, S1), prs0: sessionsProsthesisShare(rec, j.surg.sessions) } }, j);
    const q = await h.call('staff', 'rcmRedo', { id, n: 1, k: 'UR6', rp: 8000000, ...q0, exact: 1, by: 'منشی', sendId: uuid() }); if (q0.delta > 0) { ok(q.ok, 'the tariff typed at reception', { q, q0 }); const a = agree(id, 'its tariff: the cut follows'); ok(a.cost > a0.cost, 'the cost went up', { a0, a }) } else ok(!q.ok && w.row(id).sg.actual === a0.cost, 'a tariff the discount takes whole: nothing is recorded', { q, q0 }) }
  /* session 2 on a sheet opened before a count of session 1, sent without a new count (rc) */
  for (const [pay, uc] of [[P33, 3], [P33, 0], [{ gdm: 'a', gdv: '30000000' }, 4]]) { const id = await w.file('بیمار برگه قبلی', plan(pay)); await w.record(id, imp('UR6'), false); const S = w.row(id).sg.sessions, seen = { s: w.run(S => surgerySessionMarks(S), S) }, x = w.sheet(id, imp('UR5')); await count(id, 1, uc); await w.toSurgery(id);
    const no = await h.call('surgery', 'surgSave', { id, session: x.ses, finish: false, ...x.amounts, seen, rc: 1, pm: 1, cnt: 1, exact: 1, brand: 'ko', dupOk: 1, sendId: uuid() }); ok(!no.ok && w.row(id).sg.sessions.length === 1, 'a page that can count again is told to', no);
    const r = await h.call('surgery', 'surgSave', { id, session: x.ses, finish: false, ...x.amounts, seen, pm: 1, cnt: 1, exact: 1, brand: 'ko', dupOk: 1, sendId: uuid() }); ok(r.ok && w.row(id).sg.sessions.length === 2, 'an older sheet is recorded', r); agree(id, `an older sheet, ${pay.gdv}, ${uc} uncoveries typed meanwhile`) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
