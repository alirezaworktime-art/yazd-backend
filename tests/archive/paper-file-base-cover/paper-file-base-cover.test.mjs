// paper-file-base-cover.test.mjs (server): td4 #6 — a paper file's surgery session keeps each base's choice end to end, «بدون کاور و هیلینگ» (none) included: saved, read
// back and named in the Excel «آرشيو ايمپلنت». Run: WORKER=<bundle> node …
import { start } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start();
try {
  const day = h.today(), HT = { UR6: 'cover', UR5: 'heal', UL5: 'chl', UL6: 'none' }, imp = {};
  Object.keys(HT).forEach(k => { imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: HT[k], hs: '', rs: 'new' }; });
  const r = await h.call('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: { name: 'بیمار پرونده‌ی کاغذی کاور', phone: '09131112244', nid: '', age: '50', city: 'یزد', doc: 'دکتر نمونه', pfile: '', lines: [], pays: [], disc: {}, settled: false, rem: '',
    ses: [{ day, by: 'دکتر نمونه', s: { imp: { sel: Object.keys(HT), jc: {} } }, imp }] } });
  ok(r && r.ok !== false, 'paper file saved with one surgery session', r);
  const row = h.sql(`select id, surg from plans where name='بیمار پرونده‌ی کاغذی کاور'`)[0], sg = JSON.parse(row.surg || '{}'), m = ((sg.sessions || [])[0] || {}).imp || {};
  ok(JSON.stringify(Object.fromEntries(Object.keys(HT).map(k => [k, (m[k] || {}).ht]))) === JSON.stringify(HT), 'every choice kept, «none» included', m);
  const x = await h.must('accountant', 'finXl', { from: day, to: day }), N = (x.arch || []).filter(a => a.plan === row.id).map(a => a.note).sort();
  ok(JSON.stringify(N) === JSON.stringify(['بدون کاور و هیلینگ', 'کاستومایز هیلینگ', 'کاور', 'هیلینگ'].sort()), 'Excel «آرشيو ايمپلنت» names the four choices', N);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
