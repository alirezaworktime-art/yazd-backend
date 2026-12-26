// discount-while-going-on.test.mjs (the page's own count + server): the 5% cash discount of the surgery part, and the patient goes on after a stop or an end with a session that does not end the
// surgery. The file costs the work recorded then, so its discount is the percent of that work too: the file, the invoices and the ledger show one figure at every step.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/discount-follows-surgery-work/discount-while-going-on.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
const M = 1e6; let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w; let n = 0;
/* three implants at 15,000,000 with their uncovery (500,000) and healing (1,000,000, never discounted), a crown of 10,000,000 on each */
const plan = d => { d.brand = 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = ['UR6', 'LR6', 'UL4']; d.s.imp.bp = Object.assign({}, d.s.imp.bp, { ko: '15,000,000' }); d.s.imp.ip = { ioh: '1000000', hlc: '1', hlm: 'c' }; d.s.crw.price = '10,000,000'; d.fx6b = 1;
  Object.assign(d.pay, { cash: '', disc: '0' }, { opt: '1', cs: '50', cp: '50', n1: '3', n3: '3', exact: 1, unc: '500000' }) };
const imp = (...K) => ({ imp: Object.fromEntries(K.map(k => [k, {}])) }), D = k => k * 775000;
const session = async (id, work, end) => { if (w.row(id).queue !== 'surgery') await w.toSurgery(id); const x = await w.record(id, work, end); if (!x.r.ok) ok(false, 'session recorded', x.r) };
const stop = id => h.must('staff', 'surgStop', { id, by: 'م', ex1: { mode: 'collect', due: h.today(), note: 'آزمون' }, sendId: uuid() }), disc = async (id, op) => { const r = await h.must('staff', 'm52SurgDisc', { id, op, by: 'م', sendId: uuid() }); return r.amt };
/* k implants done, dis: the discount; going: no surgery part waits for a next session of the plan */
const is = async (id, k, t, dis = D(k)) => { await h.call('accountant', 'finSync', {}); const { sg } = w.row(id), g = await h.must('staff', 'get', { id }), b = g.bal, s = 16.5 * M * k - dis, inv = w.net(id), led = Number(h.sql(`select coalesce(sum(dr)-sum(cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b);
  ok(b.total === s + 10 * M * k && inv === s && led === s && g.owe.d === s && (dis ? sg.m52d.amt === dis && sg.waived === dis : !sg.m52d && !sg.waived), t, { total: b.total, inv, led, now: g.owe.d, want: s, m52: sg.m52d }) };
try {
  await h.call('accountant', 'finSync', {});
  for (const [nm, end] of [['stopped', 0], ['ended early', 1]]) for (const lock of [0, 1]) { const t = nm + (lock ? ', the first day closed' : ''), id = await w.file('بیمار ' + (++n), plan); await session(id, imp('UR6'), !!end); if (!end) await stop(id); await disc(id, 'on'); await is(id, 1, t + ': 5% of the first implant');
    const day = h.today(); await h.travel(7); if (lock) await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: day } });
    await w.toSurgery(id); await is(id, 1, t + ', sent again: the same'); await session(id, imp('LR6'), false); await is(id, 2, t + ', a second implant, not ended: 5% of both');
    await w.correct(id, 2, imp('LR6', 'LL6')); await is(id, 3, t + ', corrected to two more: 5% of three'); await w.correct(id, 2, imp('LR6')); await is(id, 2, t + ', corrected back');
    if (!lock) { const r = await w.drop(id); if (!r.ok) ok(false, 'session removed', r); await is(id, 1, t + ', the further session removed: as before it'); await session(id, imp('LR6'), false); await is(id, 2, t + ', recorded again'); await disc(id, 'off'); await is(id, 2, t + ', taken off', 0); const a = await disc(id, 'on'); ok(a === D(2), t + ', given while he goes on: of the work done', a) }
    await h.travel(7); await session(id, imp('UL4'), true); await is(id, 3, t + ', the third implant, ended: 5% of all'); if (lock) await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } }) }
  /* given before the stop, of the plan: never more than that afterwards */
  { const id = await w.file('بیمار ' + (++n), plan); await session(id, imp('UR6'), false); ok(await disc(id, 'on') === D(3), 'given before the stop: of the plan'); await stop(id); await is(id, 1, 'stopped: of the first implant'); await h.travel(7);
    await session(id, imp('LR6'), false); await is(id, 2, 'given before the stop, a second implant: of both'); await h.travel(7); await session(id, imp('UL4', 'LL6', 'UL6'), true); await is(id, 5, 'five implants at the end: not more than was given', D(3)) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
