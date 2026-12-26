// earlier-settlement-goes-on-waiting.test.mjs (the page's own amounts + server): a surgery finished with a difference that waits for its settlement; the patient is sent to surgery
// again and one more session is recorded without «پایان جراحی». That session corrected the same day (same work) or removed by the manager: the difference of the end before still
// waits, in reception's list and in the manager's report, and it can be settled.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/surgery/removal-reopens-surgery/earlier-settlement-goes-on-waiting.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 500))); if (!c) bad++; };
const w = await surgeryPage(), { h, row } = w, day = h.today(), one = { imp: { UL4: {} } };
const state = id => { const { settle, queue, sg } = row(id); return { settle: settle || '', queue, finished: !!sg.finished, diff: sg.diff, n: sg.sessions.length }; };
const list = async id => ((await h.must('staff', 'queue', { ver: '', qh: '' })).settle || []).find(x => x.id === id);
const report = async () => (await h.must('manager', 'mgrReport', { kind: 'settle', from: day, to: day })).tot;
const edit = (id, x) => h.call('surgery', 'surgEdit', { id, n: 2, session: x.ses, finish: false, ...x.amounts, pm: 1, cnt: 1, exact: 1, rc: 1, brand: row(id).d.brand, dupOk: 1, sendId: uuid() });
try {
  let no = 0;
  for (const [work, first] of [['more than the plan', ['UR6', 'UL6', 'LR6']], ['less than the plan', ['UR6']]]) for (const [how, change] of [['corrected the same day', edit], ['removed', id => w.drop(id)]]) {
    const id = await w.file('بیمار دوباره ' + (++no), () => {}), r0 = await report(); let r = await w.record(id, { imp: Object.fromEntries(first.map(k => [k, {}])) }, true); const s0 = state(id), d = s0.diff;
    ok(r.r.ok && (first.length > 1 ? d > 0 : d < 0) && s0.settle === 'pending' && await list(id), work + ', the further session ' + how + ': the difference of the finished surgery waits', { r: r.r, s0 });
    await w.toSurgery(id); r = await w.record(id, one, false); ok(r.r.ok && state(id).settle === 'pending' && state(id).queue === 'surgpart', '  one more session, not finished', { r: r.r, s: state(id) });
    const l0 = (await list(id)).diff, e = await change(id, r), s = state(id), it = await list(id), r1 = await report(); ok(e.ok && s.n === (how === 'removed' ? 1 : 2) && s.settle === 'pending' && s.diff === d && !s.finished, '  after the change it still waits', { e, s });
    ok(it && it.diff === l0 && r1.pend === r0.pend + 1 && r1.pendv === r0.pendv + d, "  in reception's list and in the manager's report", { it: it && it.diff, l0, d, r0, r1 });
    const x = await h.call('staff', 'settleDone', { id, pays: [], refund: null, note: '', later: 1, by: 'منشی', sendId: uuid() }); ok(x.ok && state(id).settle === 'done', '  and it can be settled', x); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
