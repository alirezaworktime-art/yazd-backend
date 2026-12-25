// repeat-changed-by-correction.test.mjs (the page's own count + server): two sessions of one day and the FIRST one corrected later, so that a tooth of the second is no longer a repeat,
// or becomes one. The healing of the later session follows as its fixture and uncovery do: the cost of the file, the invoices and the ledger are those of the same work recorded right at
// once, without a discount, with a general discount and with 100% cash and 5%. Also the ticked bases of a deposit, a number typed by a person and the counts of the patient file.
// Run: WORKER=<bundle> node repeat-changed-by-correction.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
const HEAL = 1000000; let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, KINDS = { 'no discount': {}, 'general discount': { gdm: 'a', gdv: '3000000', gdw: 'c', gdwhy: 'آزمون', gdAmt: '3000000', gdS: '3000000', gdP: '0' }, '100% cash, 5%': { opt: '1', cs: '100', disc: '5' } };
const plan = (pay, ip) => d => { d.brand = 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = ['UR6', 'UR5', 'UR4']; d.h.iOnly = 1; d.s.imp.ip = Object.assign({ ioh: String(HEAL) }, ip); Object.assign(d.pay, { exact: 1, unc: '500000' }, pay) };
const COUNT = { hlc: '1', hlm: 'c' }, imp = (...K) => ({ imp: Object.fromEntries(K.map(k => [k, {}])) }), owed = id => h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l where l.live=1 and l.acc='1106' and l.party='p:${id}'`)[0].b;
const two = async (nm, f, a, b) => { const id = await w.file(nm, f), x = await w.record(id, a, false); await w.toSurgery(id); const y = await w.record(id, b, true); if (!x.r.ok || !y.r.ok) ok(false, nm + ': recorded', [x.r, y.r]); return id };
const heals = id => w.qty(id, /هیلینگ/), all = async id => { await h.call('accountant', 'finSync', {}); return { file: w.row(id).sg.actual, invoices: w.net(id), ledger: owed(id), healings: heals(id) } };
try {
  await h.call('accountant', 'finSync', {});
  for (const [kind, pay] of Object.entries(KINDS)) for (const [what, first, fixed] of [['the first session corrected, the tooth is no longer a repeat', imp('UR6'), imp('UR4')], ['the first session corrected, the tooth is a repeat now', imp('UR4'), imp('UR6')]]) {
    const right = await all(await two('بیمار درست', plan(pay, COUNT), fixed, imp('UR6', 'UR5'))), id = await two('بیمار اصلاح', plan(pay, COUNT), first, imp('UR6', 'UR5')), was = JSON.stringify(w.row(id).sg.sessions[1]), r = await w.correct(id, 1, fixed), now = await all(id);
    ok(r.ok && right.file === right.invoices && right.file === right.ledger, kind + ', recorded right at once: the file, the invoices and the ledger are one amount', { r, right });
    ok(JSON.stringify(now) === JSON.stringify(right), kind + ', ' + what + ': the same amounts and healings as recorded right at once', { now, right });
    ok(JSON.stringify(w.row(id).sg.sessions[1]) === was, kind + ': the later session itself is not touched') }
  /* a deposit ticked base by base (an earlier plan, without the count): the repeated base has one healing, given back once */
  { const ip = { hlc: '1' }, heal = (...K) => ({ imp: Object.fromEntries(K.map(k => [k, { ht: 'heal' }])) }), id = await two('بیمار امانی', plan({}, ip), heal('UR6'), heal('UR6', 'UR5')); let a = await all(id), i = await h.call('staff', 'hlReturn', { id, op: 'info' });
    ok(Array.isArray(w.row(id).sg.sessions[1].hlk) && a.healings === 2 && a.file === a.invoices && i.n === 2, 'ticked bases: two teeth, two healings charged, invoiced and returnable', { a, i });
    const r = await w.correct(id, 1, heal('UR4')); a = await all(id); i = await h.call('staff', 'hlReturn', { id, op: 'info' }); ok(r.ok && a.healings === 3 && a.file === a.invoices && i.n === 3, 'ticked bases, the first session corrected to another tooth: three', { r, a, i });
    const c = await two('بیمار امانی کاور', plan({}, ip), imp('UR6'), heal('UR6', 'UR5')); a = await all(c); ok(a.healings === 2 && a.file === a.invoices, 'a base closed with a cover first and a healing in the repeat keeps its healing', a) }
  /* the counts in the patient file */
  { const id = await two('بیمار تعداد', plan({}, COUNT), imp('UR6'), imp('UR6', 'UR5')), was = await all(id), j = () => { const r = w.row(id); return { id, data: r.d, surg: r.sg } }, shown = () => w.run(j => { const S = j.surg.sessions, c = recordedSessionCounts(S[1], S.slice(0, 1)); return { ha: c.ha, heal: c.heal } }, j());
    const set = async hl => { const q = j(), r = await h.call('staff', 'surgCounts', { id, n: 2, hl, delta: w.run((j, hl) => calcSessionCountsDifference(j, 2, null, hl), q, hl), exact: 1, by: 'پذیرش', seen: { s: w.run(S => surgerySessionMarks(S), q.surg.sessions), v: q.data.updatedAt }, sendId: uuid() }); return { r, d: w.row(id).sg.actual - was.file } };
    ok(was.healings === 2 && shown().ha === 1 && shown().heal === 1, 'the file shows the healing charged in the later session: one', { was, s: shown() });
    let x = await set(3); ok(x.r.ok && x.r.hl === 3 && x.d === 2 * HEAL && shown().heal === 3 && heals(id) === 4, 'three typed: charged as typed', { x, s: shown() });
    const f = await w.correct(id, 1, imp('UR4')); ok(f.ok && shown().heal === 3 && heals(id) === 4, 'the first session corrected: a typed number stays', { f, s: shown(), n: heals(id) });
    await w.correct(id, 1, imp('UR6')); x = await set(null); const a = await all(id); ok(x.r.ok && x.d === 0 && JSON.stringify(a) === JSON.stringify(was), 'back to automatic: the first amounts', { x, a, was }) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
