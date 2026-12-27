// special-kind-bases.test.mjs (the page's own amounts + server): the zygoma / pterygoid / nasal bases of an All on X with «کره‌ای هم مجاز» on the automatic invoice. A day whose charged bases are all of a
// special kind is billed at their own prices, not at the Italian tariff; a base whose fixture names its kind has the price of that kind whatever the order of the teeth, so a Plus base taken out by a
// correction takes its own amount with it, in an open and in a closed period. The file, the page, the invoices and the ledger agree to the toman.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/all-on-x-base-prices/special-kind-bases.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const w = await surgeryPage(), { h, row } = w, J = ['UR5', 'UR2', 'UL2', 'UL5'], IT = 21 * M, KO = 14.5 * M, UNC = 0.5 * M, P = { z: 30 * M, t: 24 * M, n: 27 * M };
const B = b => ({ ht: 'cover', b, g: 'it' }), I = B('JD'), Z = B('زایگوما'), N = B('نازال'), K = { ht: 'cover', b: 'IZEN', g: 'ko' };
const kinds = c => Object.fromEntries(Object.entries(c).map(([k, n]) => ['mx:U:' + k, String(n)]));
const plan = c => d => { d.brand = 'it'; d.h = { ...d.h, iOnly: 1 }; for (const x of Object.values(d.s)) { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; } Object.assign(d.s.aox, { sel: ['0:4', ...J], isel: ['ko:ok'], icnt: kinds(c) }); Object.assign(d.s.aox.ip, { mz: '30,000,000', mt: '24,000,000', mn: '27,000,000' }); d.s.imp.ip = { ...d.s.imp.ip, hlc: '0' }; delete d.s.imp.ip.hlm; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: String(UNC) }; };
const jaw = fx => ({ aox: { chips: ['0:' + Object.keys(fx).length], fx } }), mix = c => ({ change: s => { Object.assign(s.s.aox, { isel: ['ko:ok'], icnt: kinds(c) }); } });
let day = 0; const at = () => new Date(Date.now() + day * 864e5).toISOString(), next = async () => { await h.travel(1); day++; };
const record = async (id, fx, c, t) => { const r = await w.record(id, jaw(fx), false, { at: at(), ...mix(c) }); ok(r.r.ok, t, r.r); }, correct = async (id, n, fx, c, t) => { const r = await w.correct(id, n, jaw(fx), mix(c)); ok(r.ok, t, r); };
const is = async (id, v, t) => { await h.must('accountant', 'finSync', {}); const S = row(id).sg, a = { file: S.actual, page: w.amounts(id, S.sessions).actual, invoices: Number(w.net(id)), ledger: Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b) }; ok(Object.values(a).every(x => x === v), `${t}: ${v.toLocaleString('en')}`, a); };
const prices = id => Object.fromEntries(h.sql(`select lines from fin_inv where plan='${id}' and st='ok' order by day`).flatMap(v => JSON.parse(v.lines)).map(l => [(/دندان (\S+)/.exec(l.why || '') || [])[1], Number(l.price) / M]).filter(x => x[0]));
try {
  await h.must('accountant', 'finSync', {});
  { const id = await w.file('بیمار نمونه', plan({ z: 4 })); await record(id, { UR5: Z, UR2: Z, UL2: Z, UL5: Z }, { z: 4 }, 'a jaw of four zygoma bases'); await is(id, 4 * P.z + 4 * UNC, 'each at the zygoma price'); }
  { const id = await w.file('بیمار نمونه', plan({ z: 2 })); await record(id, { UR5: Z, UL5: Z }, { z: 2 }, 'a jaw with two zygoma bases, these two on the first day'); await is(id, 2 * P.z + 2 * UNC, 'both at the zygoma price'); await next(); await w.toSurgery(id);
    await record(id, { UR2: I, UL2: K }, {}, 'the two Plus bases, one of them Korean, the next day'); await is(id, 2 * P.z + IT + KO + 4 * UNC, 'at their own prices'); }
  /* the counts of the kinds are those of the plan: the page keeps them in a correction */
  for (const closed of [0, 1]) { const when = closed ? 'closed period: ' : '', c = { z: 1, n: 1 }, id = await w.file('بیمار نمونه', plan(c)), all = { UR5: Z, UR2: I, UL2: K, UL5: N }, v = P.z + IT + KO + P.n + 4 * UNC; await record(id, all, c, when + 'a zygoma, two Plus (one Korean) and a nasal base'); await is(id, v, when + 'the four prices');
    ok(JSON.stringify(prices(id)) === JSON.stringify({ UR5: 30, UR2: 21, UL2: 14.5, UL5: 27 }), when + 'each on its own tooth', prices(id)); if (closed) { const d = h.today(); await next(); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: d } }); }
    await correct(id, 1, { UR5: Z, UL2: K, UL5: N }, c, when + 'the Italian Plus base was not placed'); await is(id, v - IT - UNC, when + 'its 21,000,000 left, the others stay'); await correct(id, 1, all, c, when + 'it was placed after all'); await is(id, v, when + 'as at first');
    await correct(id, 1, { UR5: Z, UR2: I, UL5: N }, c, when + 'the Korean one was not placed'); await is(id, v - KO - UNC, when + 'its 14,500,000 left'); if (closed) await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } }); }
  { const id = await w.file('بیمار نمونه', plan({ z: 1, t: 1 })); await record(id, { UR5: I, UR2: I, UL2: I, UL5: I }, { z: 1, t: 1 }, 'fixtures that do not name their kind (control)'); await is(id, P.z + P.t + 2 * IT + 4 * UNC, 'the counts of the plan are billed as before'); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
