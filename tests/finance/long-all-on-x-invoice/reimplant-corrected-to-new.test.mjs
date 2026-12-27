// reimplant-corrected-to-new.test.mjs (the page's own amounts + server): an All on X «لانگ» with a session recorded as a re-implant of a base. Corrected by the manager to a new implant (and back), the
// session is still one of the Long price: its base takes nothing beyond the price of the plan, never the brand tariff. The file, the page, the invoices and the ledger agree to the toman.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/long-all-on-x-invoice/reimplant-corrected-to-new.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const w = await surgeryPage(), { h, row } = w, J = ['UR5', 'UR2', 'UL2', 'UL5'], LONG = 90 * M, UNC = 0.5 * M, N = { ht: 'cover', b: 'JD', g: 'it' }, RE = { ...N, rs: 'redo', ri: 1, rp: 0 };
const plan = d => { d.brand = 'it'; d.h = { ...d.h, iOnly: 1 }; for (const x of Object.values(d.s)) { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; } Object.assign(d.s.aox, { sel: ['0:4', ...J], isel: ['t:long'] }); Object.assign(d.s.aox.ip, { lt: '90,000,000', lq: '0' }); d.s.imp.ip = { ...d.s.imp.ip, hlc: '0' }; delete d.s.imp.ip.hlm; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: String(UNC) }; };
const jaw = (m = {}, K = J) => ({ aox: { chips: ['0:' + K.length], fx: Object.fromEntries(K.map(k => [k, m[k] || N])) } }), long = { change: s => { s.s.aox.isel = ['t:long']; } };
let day = 0; const at = () => new Date(Date.now() + day * 864e5).toISOString(), next = async () => { await h.travel(1); day++; }, lock = d => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: d } });
const record = async (id, x, t) => { const r = await w.record(id, x, false, { at: at(), ...long }); ok(r.r.ok, t, r.r); }, correct = async (id, n, x, t) => { const r = await w.correct(id, n, x, long); ok(r.ok, t, r); };
const is = async (id, v, t) => { await h.must('accountant', 'finSync', {}); const S = row(id).sg, a = { file: S.actual, page: w.amounts(id, S.sessions).actual, invoices: Number(w.net(id)), ledger: Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) }; ok(Object.values(a).every(x => x === v), `${t}: ${v.toLocaleString('en')}`, a); };
try {
  await h.must('accountant', 'finSync', {});
  for (const closed of [0, 1]) { const when = closed ? 'closed period: ' : '', id = await w.file('بیمار نمونه', plan); await record(id, jaw(), when + 'the four bases of a Long jaw'); await is(id, LONG + 4 * UNC, when + 'the Long price'); await next(); await w.toSurgery(id);
    await record(id, jaw({ UR2: RE }), when + 'the jaw again beside a re-implanted base'); const again = row(id).sg.actual; await is(id, LONG + 4 * UNC, when + 'nothing is added, the uncovery of the re-implant is free'); if (closed) { const d = h.today(); await next(); await lock(d); }
    await correct(id, 2, jaw(), when + 'the re-implant corrected to a new implant'); const S = row(id).sg; ok(S.actual - again <= 4 * UNC, when + 'the file asks for no implant beyond the Long price', S.actual); await is(id, S.actual, when + 'the books follow the file');
    await correct(id, 2, jaw({ UR2: RE }), when + 'and back to a re-implant'); await is(id, again, when + 'as it was'); if (closed) await lock(''); else { await h.must('manager', 'm43Apply', { by: 'مدیر' }); await is(id, again, "the manager's rebuild changes nothing"); } }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
