// earlier-session-healing-number.test.mjs (the page's own correction sheet + server): a session recorded before the automatic healing left out a fixture that failed and was taken out (its
// healing number is all its implants, without the marks hla and gdp). Its correction opens on the automatic number and the healings follow the implants placed or taken off, by the count of
// its day; a correction that changes no implant keeps the cost; a number typed by a person stays. Also a deposit ticked on such a fixture, and a new session in such a file.
// Run: WORKER=<bundle> node earlier-session-healing-number.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
const HEAL = 1000000; let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, gone = { rs: 'fail', rep: 0 };
const plan = ip => d => { d.brand = 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = ['UR6', 'UR5', 'UR4', 'UL4']; d.h.iOnly = 1; d.s.imp.ip = { ioh: String(HEAL), hlc: '1', ...ip }; Object.assign(d.pay, { exact: 1, unc: '500000' }) }, COUNT = { hlm: 'c' };
const imp = (...K) => ({ imp: Object.fromEntries(K.map(k => Array.isArray(k) ? k : [k, {}])) }), earlier = n => s => { delete s.gdp; delete s.hla; s.hl = n };
const all = id => ({ cost: w.row(id).sg.actual, invoices: w.net(id), healings: w.qty(id, /هیلینگ/), uncoveries: w.qty(id, /^آنکاوری/) });
/* the correction as the page opens it: with the healing number its draft holds */
const correct = async (id, n, x) => { const S = w.row(id).sg.sessions, hlT = w.run((id, S, n) => { surgeryDay = null; prepareSurgeryCorrectionDraft(id, n, S[n - 1], S.slice(0, n - 1)); return JSON.parse(localStorage.getItem(getSurgeryDraftKey(id))).hlt }, id, S, n); return { hlT, r: await w.correct(id, n, x, { hlT }) } };
try {
  await h.call('accountant', 'finSync', {});
  const one = async (n = 2) => { const id = await w.file('بیمار شمارش قبلی', plan(COUNT)), x = await w.record(id, imp(['UR6', gone], 'UR5'), true, { change: earlier(n) }); if (!x.r.ok) ok(false, 'recorded', x.r); return id };
  { const id = await one(); let a = all(id); ok(a.cost === 31500000 && a.healings === 2 && a.invoices === a.cost, 'recorded with a healing for the fixture taken out too', a);
    let c = await correct(id, 1, imp(['UR6', gone], 'UR5')); a = all(id); ok(c.r.ok && c.hlT === null && a.cost === 31500000 && a.healings === 2, 'corrected without another implant: the same cost', { c, a });
    c = await correct(id, 1, imp(['UR6', gone], 'UR5', 'UR4', 'UL4')); a = all(id); ok(c.r.ok && c.hlT === null && a.cost === 63500000 && a.healings === 4 && a.uncoveries === 3 && a.invoices === a.cost, 'two more implants: two more healings', { c, a });
    c = await correct(id, 1, imp(['UR6', gone])); a = all(id); ok(c.r.ok && c.hlT === null && a.cost === 15500000 && a.healings === 1 && a.uncoveries === 0 && a.invoices === a.cost, 'corrected again, only the fixture taken out left: one healing', { c, a });
    const S = w.row(id).sg.sessions; ok(S[0].hl === 1 && S[0].hla === undefined && S[0].gdp === undefined, 'the session keeps its shape', S[0]) }
  { const id = await one(5); let c = await correct(id, 1, imp(['UR6', gone], 'UR5', 'UR4')), a = all(id); ok(c.r.ok && c.hlT === 5 && a.healings === 5, 'a number typed by a person stays', { c, a });
    const r = w.row(id), j = { id, data: r.d, surg: r.sg }, q = await h.call('staff', 'surgCounts', { id, n: 1, hl: null, delta: w.run(j => calcSessionCountsDifference(j, 1, null, null), j), exact: 1, by: 'پذیرش', seen: { s: w.run(S => surgerySessionMarks(S), r.sg.sessions), v: r.d.updatedAt }, sendId: uuid() }); a = all(id); ok(q.ok && q.hl === 3 && a.healings === 3 && a.invoices === a.cost, 'automatic again: all its implants, as on its day', { q, a }) }
  /* a deposit ticked base by base, on the fixture taken out too */
  { const id = await w.file('بیمار امانی قبلی', plan({})), H = { ht: 'heal' }, x = await w.record(id, imp(['UR6', H], ['UR5', H]), true, { change: s => { delete s.gdp; s.imp.UR6.rs = 'fail'; s.imp.UR6.rep = 0 } }), was = all(id);
    const c = await correct(id, 1, imp(['UR6', { ...H, ...gone }], ['UR5', H])), a = all(id); ok(x.r.ok && was.healings === 2 && c.r.ok && a.cost === was.cost && a.healings === 2, 'a deposit ticked on the fixture taken out: corrected without a change, the same', { was, c, a }) }
  /* a session recorded now in such a file: without the fixture taken out, typed or not */
  { const id = await one(); await w.toSurgery(id); const x = await w.record(id, imp(['UR4', gone], 'UL4'), true); let a = all(id); ok(x.r.ok && x.counts.ha === 1 && a.healings === 3, 'a new session: its own fixture taken out has no healing', { x: x.r, a });
    const set = async hl => { const r = w.row(id), j = { id, data: r.d, surg: r.sg }; return h.call('staff', 'surgCounts', { id, n: 2, hl, delta: w.run((j, hl) => calcSessionCountsDifference(j, 2, null, hl), j, hl), exact: 1, by: 'پذیرش', seen: { s: w.run(S => surgerySessionMarks(S), r.sg.sessions), v: r.d.updatedAt }, sendId: uuid() }) };
    let q = await set(3); ok(q.ok && q.hl === 3, 'three typed', q); q = await set(null); a = all(id); ok(q.ok && q.hl === 1 && a.healings === 3 && a.cost === x.amounts.actual, 'automatic again: one, as recorded', { q, a }) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
