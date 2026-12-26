// old-implants-not-charged-again.test.mjs (the page's own amounts + server): a paper file whose old course is two implants, 20,000,000, paid; then a new plan of two other implants with crowns
// (51,000,000) and its surgery. The surgery day counts the work of the new plan only: the old implants have their cost in the file and are not charged again at the tariffs of the new plan.
// The same amounts as a normal file: at the end of the surgery, for one implant of two, in the settlement sheet, after a correction and when the last session is removed.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/archive/paper-file-new-plan/old-implants-not-charged-again.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { paperFile } from '../../harness/paper-file.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 500))); if (!c) bad++; };
const w = await surgeryPage(), { h, row, file, run } = w, IMP = { UR6: {}, LR6: {} };
const figures = async id => { const { sg } = row(id), g = await h.must('staff', 'get', { id }); return { cost: (g.bal.total - (sg.arc ? 20 * M : 0)) / M, diff: (sg.diff || 0) / M, crowns: (sg.prs || 0) / M, now: g.owe.d / M, later: g.owe.later.map(x => [x.k, x.a / M]) }; };
try { const seen = [];
  for (const paper of [0, 1]) { const mk = async n => file(n, () => {}, paper ? await paperFile(h, n, { cost: 20 * M, implants: ['UR3', 'UR4'] }) : null), t = paper ? 'paper file: ' : 'normal file: ', out = [];
    let id = await mk('نمونه یک ' + paper), r = await w.record(id, { imp: IMP }, true), f = await figures(id); out.push(f); ok(r.r.ok && f.cost === 51 && f.diff === 0 && f.crowns === 21, t + 'the surgery as planned costs the plan, 51,000,000, its crowns 21,000,000', { r: r.r, f, a: r.amounts });
    id = await mk('نمونه دو ' + paper); r = await w.record(id, { imp: { UR6: {} } }, true); f = await figures(id); out.push(f); ok(r.r.ok && f.cost === 25.5 && f.diff === -25.5, t + 'one implant of two costs 25,500,000', { r: r.r, f });
    const list = run((d, id, sg) => { const rec = fromDoc(id, d); return surgActual(rec, sg.sessions) }, row(id).d, id, row(id).sg); ok(list === 25.5 * M, '  counted again from the record: the same', list);
    const n = row(id).sg.sessions.length; r = await w.correct(id, n, { imp: IMP }); f = await figures(id); out.push(f); ok(r.ok && f.cost === 51 && f.diff === 0, '  corrected to both implants: 51,000,000', { r, f });
    id = await mk('نمونه سه ' + paper); await w.record(id, { imp: { UR6: {} } }, false); await w.toSurgery(id); await w.record(id, { imp: { LR6: {} } }, false); f = await figures(id); out.push(f); r = await w.drop(id); ok(r.ok && row(id).sg.actual === 25.5 * M, t + 'two sessions, the last one removed: one implant, 25,500,000', { r, a: row(id).sg.actual }); out.push(await figures(id));
    seen.push(JSON.stringify(out)); }
  ok(seen[0] === seen[1], 'cost, difference, crowns, today and later: the same on both files', seen);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
