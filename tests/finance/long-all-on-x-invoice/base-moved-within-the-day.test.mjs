// base-moved-within-the-day.test.mjs (the page's own amounts + server): an All on X «لانگ» ended with fewer bases than planned, done in two sessions of one day that both name a base. Taken out of the first
// session by a correction, the base stays in the second one with the amount it was recorded with, and what the bases leave of the Long price stays on the invoice. In an open and in a closed period.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/long-all-on-x-invoice/base-moved-within-the-day.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const w = await surgeryPage(), { h, row } = w, J = ['UR5', 'UR2', 'UL2', 'UL5'], LONG = 90 * M, UNC = 0.5 * M, N = { ht: 'cover', b: 'JD', g: 'it' };
const plan = d => { d.brand = 'it'; d.h = { ...d.h, iOnly: 1 }; for (const x of Object.values(d.s)) { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; } Object.assign(d.s.aox, { sel: ['0:4', ...J], isel: ['t:long'] }); Object.assign(d.s.aox.ip, { lt: '90,000,000', lq: '0' }); d.s.imp.ip = { ...d.s.imp.ip, hlc: '0' }; delete d.s.imp.ip.hlm; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: String(UNC) }; };
const jaw = (m = {}, K = J) => ({ aox: { chips: ['0:' + K.length], fx: Object.fromEntries(K.map(k => [k, m[k] || N])) } }), long = { change: s => { s.s.aox.isel = ['t:long']; } };
let day = 0; const at = () => new Date(Date.now() + day * 864e5).toISOString(), next = async () => { await h.travel(1); day++; }, lock = d => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: d } });
const record = async (id, x, t, fin) => { const r = await w.record(id, x, !!fin, { at: at(), ...long }); ok(r.r.ok, t, r.r); }, correct = async (id, n, x, t) => { const r = await w.correct(id, n, x, long); ok(r.ok, t, r); };
const is = async (id, v, t) => { await h.must('accountant', 'finSync', {}); const S = row(id).sg, a = { file: S.actual, page: w.amounts(id, S.sessions).actual, invoices: Number(w.net(id)), ledger: Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) }; ok(Object.values(a).every(x => x === v), `${t}: ${v.toLocaleString('en')}`, a); };
try {
  await h.must('accountant', 'finSync', {});
  for (const closed of [0, 1]) { const when = closed ? 'closed period: ' : '', id = await w.file('بیمار نمونه', plan); await record(id, jaw({}, ['UR5', 'UR2', 'UL2']), when + 'three bases of a Long jaw'); await w.toSurgery(id);
    await record(id, jaw({}, ['UR2', 'UL5']), when + 'the fourth in a second session of the day, one named again', true); const all = row(id).sg.actual; await is(id, all, when + 'the Long price'); if (closed) { const d = h.today(); await next(); await lock(d); }
    await correct(id, 1, jaw({}, ['UR2', 'UL2']), when + 'one base was not placed'); const three = row(id).sg.actual; ok(all - three === UNC, when + 'only its uncovery left the file', { all, three }); await is(id, three, when + 'its part of the price stays on the invoice');
    await correct(id, 1, jaw({}, ['UL2']), when + 'the base named twice taken out of the first session'); await is(id, row(id).sg.actual, when + 'the invoice is still the whole Long price'); ok(row(id).sg.actual >= LONG, when + 'the Long price in the file', row(id).sg.actual); if (closed) await lock(''); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
