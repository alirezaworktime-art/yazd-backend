// paper-files-performance-and-use.test.mjs (server): paper files count in the performance report (for their doctor, on the day of the treatment) and in planned / used
// (planned = the implants written in the file), once each, also when a new plan is confirmed on the file later.
// Run: WORKER=<bundle> node paper-files-performance-and-use.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const h = await start(), td = h.today(), dd = n => new Date(Date.parse(td) + n * 864e5).toISOString().slice(0, 10), D1 = dd(-200), D2 = dd(-190), DOC = 'دکتر نمونه';
const L = (day, teeth, price, k = 'imp') => ({ id: 'l' + uuid().slice(0, 10), k, day, doc: DOC, teeth, n: teeth.length, price, imp: Object.fromEntries(teeth.map(t => [t, { b: 'Root', d: '4', l: '10' }])) });
const arc = async (name, lines) => (await h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: { v6: 1, name, phone: '0913' + String(1000000 + Math.floor(Math.random() * 8999999)), nid: '', age: '40', city: 'یزد', doc: DOC, pfile: '', lines, pays: [], disc: {}, settled: false, rem: '', open: false } })).id;
const pva = async (from, to) => (await h.must('manager', 'invReport', { kind: 'pva', from, to })).rows, docs = async (from, to) => (await h.must('manager', 'perf', { from, to })).docs, conv = async (from, to) => (await h.must('manager', 'mgrReport', { kind: 'conv', from, to, p: { g: 'doc' } })).rows, one = (R, id) => R.filter(x => x.ref === id);
try {
  const P1 = await arc('کاغذی یک', [L(D1, ['UR6', 'UR5'], 10000000), L(D2, ['LL6'], 10000000)]), P2 = await arc('کاغذی دو', [L(D1, ['UL6'], 8000000), L(D2, ['UL6'], 0, 'reimp')]);
  const N = await h.add('بیمار تازه'); await h.plan(N, 'بیمار تازه'); await h.confirm(N, 'بیمار تازه', 'book');
  let R = await docs(D1, D2), x = R.find(y => y.doc === DOC); ok(R.length === 1 && x.plans === 2 && x.conf === 2 && x.value === 38000000, 'performance: two paper files with their value for the doctor, in the period of the treatment', R);
  R = await docs(td, td); ok(R.length === 1 && R[0].plans === 1 && R[0].conf === 1 && !R.find(y => y.doc === DOC), 'performance: not on the day they were typed in; the normal patient is there', R);
  let v = one(await pva(D1, D2), P1); ok(v.length === 1 && v[0].pn === 3 && v[0].un === 3 && !v[0].mis.length && v[0].doc === DOC, 'planned / used: 3 planned, 3 used, no mismatch', v);
  v = one(await pva(D1, D1), P1); ok(v.length === 1 && v[0].pn === 2 && v[0].un === 2 && !v[0].mis.length, 'up to the first session: 2 and 2', v);
  v = one(await pva(D1, D2), P2); ok(v.length === 1 && v[0].pn === 1 && v[0].un === 2 && v[0].mis.join() === 'count', 'a tooth implanted again is one planned and two used, as in a normal file', v);
  const c = (await conv(D1, D2)).find(y => y.k === DOC); ok(c && c.imp === 4 && c.conf === 2, 'approval report: the planned implants of the paper files', c);
  // a new plan confirmed on the paper file later: both count, each once
  await h.travel(5); const T = h.today(); await h.confirm(P1, 'کاغذی یک'); const o = h.sql(`select total, json_extract(data,'$.fx4c') c4, json_extract(data,'$.h.doc') doc from plans where id='${P1}'`)[0];
  R = await docs(D1, D2); x = R.find(y => y.doc === DOC || y.doc === o.doc); const was = R.reduce((a, y) => a + y.value, 0), n0 = R.reduce((a, y) => a + y.plans, 0); ok(o.c4 === 1 && n0 === 2 && was === 38000000, 'performance: the period of the treatment did not change', R);
  R = await docs(T, T); ok(R.length === 1 && R[0].plans === 1 && R[0].conf === 1 && R[0].value === Number(o.total) && Number(o.total) > 0, 'performance: the new plan once, on its confirm day, with its own value', [R, o]);
  const all = await docs(D1, T); ok(all.reduce((a, y) => a + y.plans, 0) === 4 && all.reduce((a, y) => a + y.value, 0) === 38000000 + Number(o.total) + Number(h.sql(`select total from plans where id='${N}'`)[0].total), 'the whole period: nothing twice', all);
  v = one(await pva(D1, T), P1); const teeth = JSON.parse(h.sql(`select json_extract(data,'$.s.imp.sel') s from plans where id='${P1}'`)[0].s || '[]').length; ok(teeth > 0 && v.length === 1 && v[0].pn === 3 + teeth && v[0].un === 3 && !v[0].mis.includes('brand'), 'planned / used: the implants of the new plan are added, the paper fixtures are not a brand mismatch of it', [teeth, v]);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
