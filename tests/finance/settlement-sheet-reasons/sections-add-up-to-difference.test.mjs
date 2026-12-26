// sections-add-up-to-difference.test.mjs (the page's own amounts): the settlement sheet says what a surgery difference is for, section by section («بابت»). Each section of the sessions is counted at the
// tariffs of the plan, its crowns and the brand of its All on X too, and a patient who only has the implants placed here is charged no prosthesis: the figures add up to the difference of the file.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/settlement-sheet-reasons/sections-add-up-to-difference.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 500))); if (!c) bad++; };
const w = await surgeryPage(), { h, row, run } = w, J = ['UR5', 'UR2', 'UL2', 'UL5'], FX = Object.fromEntries(J.map(k => [k, {}]));
const plan = (only, f) => d => { d.brand = 'ko'; d.h = { ...d.h, iOnly: only }; for (const x of Object.values(d.s)) { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; } d.s.imp.ip = { ...d.s.imp.ip, ioh: '', hlc: '0' }; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1 }; f(d.s); };
try {
  for (const [t, f, work] of [['implants', s => { s.imp.sel = ['UR6', 'UL6']; }, { imp: { UR6: {} } }], ['All on X of 5 bases, 4 placed', s => { s.aox.sel = ['0:5']; }, { aox: { chips: ['0:4'], fx: FX } }]]) for (const only of [1, 0]) {
    const id = await w.file('نمونه ' + t.length + only, plan(only, f)), x = await w.record(id, work, true), { d, sg } = row(id), C = run((d, id, S) => calcSessionCostBySection(fromDoc(id, d), S), d, id, sg.sessions), sum = Object.values(C).reduce((a, c) => a + c.done - c.plan, 0);
    ok(x.r.ok && sg.diff < 0 && sum === sg.diff, `${t}${only ? ', implants only' : ''}: the sections add up to the difference of the file`, { r: x.r.ok, diff: sg.diff, sum, C }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
