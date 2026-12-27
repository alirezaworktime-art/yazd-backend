// recorded-and-failed-bases.test.mjs (the page's own amounts + server): an All on X with «کره‌ای هم مجاز» whose plan counts a zygoma base, with fixtures that do not name their kind. The prices of the jaw are
// those of its counts: a base that failed on the surgery day is one of them, and a base added by a correction takes the price the recorded ones left, so the zygoma price is billed once. In an open and in a
// closed period the file, the page, the invoices and the ledger agree to the toman.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/all-on-x-base-prices/recorded-and-failed-bases.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const w = await surgeryPage(), { h, row } = w, J = ['UR5', 'UR2', 'UL2', 'UL5'], IT = 21 * M, ZYG = 30 * M, UNC = 0.5 * M, I = { ht: 'cover', b: 'JD', g: 'it' }, FAIL = { ...I, rs: 'fail', rep: 0 };
const plan = d => { d.brand = 'it'; d.h = { ...d.h, iOnly: 1 }; for (const x of Object.values(d.s)) { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; } Object.assign(d.s.aox, { sel: ['0:4', ...J], isel: ['ko:ok'], icnt: { 'mx:U:z': '1' } }); Object.assign(d.s.aox.ip, { mz: '30,000,000' }); d.s.imp.ip = { ...d.s.imp.ip, hlc: '0' }; delete d.s.imp.ip.hlm; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: String(UNC) }; };
/* the counts of the kinds are those of the plan: the page keeps them in a correction */
const jaw = (K, m = {}) => ({ aox: { chips: ['0:' + K.length], fx: Object.fromEntries(K.map(k => [k, m[k] || I])) } }), mix = { change: s => { Object.assign(s.s.aox, { isel: ['ko:ok'], icnt: { 'mx:U:z': '1' } }); } };
let day = 0; const at = () => new Date(Date.now() + day * 864e5).toISOString(), next = async () => { await h.travel(1); day++; }, lock = d => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: d } });
const file = async (x, t) => { const id = await w.file('بیمار نمونه', plan), r = await w.record(id, x, false, { at: at(), ...mix }); ok(r.r.ok, t, r.r); return id; }, correct = async (id, x, t) => { const r = await w.correct(id, 1, x, mix); ok(r.ok, t, r); };
const is = async (id, v, t) => { await h.must('accountant', 'finSync', {}); const S = row(id).sg, a = { file: S.actual, page: w.amounts(id, S.sessions).actual, invoices: Number(w.net(id)), ledger: Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) }; ok(Object.values(a).every(x => x === v), `${t}: ${v.toLocaleString('en')}`, a); };
try {
  await h.must('accountant', 'finSync', {});
  { const id = await file(jaw(J, { UR2: FAIL }), 'one of four bases failed'); await is(id, ZYG + 3 * IT + 3 * UNC, 'one zygoma price and three Plus prices'); }
  for (const closed of [0, 1]) { const when = closed ? 'closed period: ' : '', three = J.slice(1), id = await file(jaw(three), when + 'three bases'); await is(id, ZYG + 2 * IT + 3 * UNC, when + 'one of them at the zygoma price'); if (closed) { const d = h.today(); await next(); await lock(d); }
    await correct(id, jaw([...three, 'UR5']), when + 'a fourth one was placed too'); await is(id, ZYG + 3 * IT + 4 * UNC, when + 'it takes the Plus price'); if (closed) await lock(''); else { await h.must('manager', 'm43Apply', { by: 'مدیر' }); await is(id, ZYG + 3 * IT + 4 * UNC, "the manager's rebuild changes nothing"); } }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
