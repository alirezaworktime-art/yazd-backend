// healing-tick-of-an-earlier-day.test.mjs (the page's own amounts + server): a jaw recorded again whole beside a re-implanted base, in a plan whose healings are ticked base by base. A healing an earlier
// session ticked is not charged a second time, so a correction of the earlier session's tick changes what the later day charges: the invoice of that day follows, and in a closed period the difference of
// both days is posted. The file, the page, the invoices and the ledger agree to the toman.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/reimplant-half-tariff/healing-tick-of-an-earlier-day.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const w = await surgeryPage(), { h, row } = w, J = ['UR5', 'UR2', 'UL2', 'UL5'], FIX = 14.5 * M, UNC = 0.5 * M, HEAL = 0.6 * M;
const N = { ht: 'cover' }, H = { ht: 'heal' }, RH = { ht: 'heal', rs: 'redo', ri: 1, rp: 0 };
/* a plan from before the healing was counted: neither imp.ip.hlc nor hlm, the sessions carry the ticked bases (ses.hlk) */
const plan = (sec, K) => d => { d.brand = 'ko'; d.h = { ...d.h, iOnly: 1 }; for (const x of Object.values(d.s)) { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; } d.s[sec].sel = [(K[0][0] === 'U' ? '0:' : '1:') + K.length, ...K]; d.s.imp.ip = { ...d.s.imp.ip, ioh: '600,000' }; delete d.s.imp.ip.hlc; delete d.s.imp.ip.hlm; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: String(UNC) }; };
const jaw = (sec, K, m = {}) => ({ [sec]: { chips: [(K[0][0] === 'U' ? '0:' : '1:') + K.length], fx: Object.fromEntries(K.map(k => [k, m[k] || N])) } });
let day = 0; const at = () => new Date(Date.now() + day * 864e5).toISOString(), next = async () => { await h.travel(1); day++; };
/* the sessions of a file, a day apart, recorded before a session counted its healing (so they carry the ticked bases); a re-implanted base is marked by a correction of today, which keeps the ticks */
const file = async (sec, K, L) => { const id = await w.file('بیمار نمونه', plan(sec, K)); for (const [i, m] of L.entries()) { if (i) { await next(); await w.toSurgery(id); } const r = await w.recordEarlier(id, jaw(sec, K, Object.fromEntries(Object.entries(m).map(([k, x]) => [k, x === RH ? H : x]))), false, { at: at() }); if (!r.r.ok) throw Error(JSON.stringify(r.r)); }
  for (const [i, m] of L.entries()) if (Object.values(m).includes(RH)) { const c = await w.correct(id, i + 1, jaw(sec, K, m)), x = row(id).sg.sessions[i]; if (!c.ok || x.rhb !== 1 || !Array.isArray(x.hlk) || Number(x.hlr)) throw Error(JSON.stringify([c, x])); } return id; };
const ledger = async id => { await h.must('accountant', 'finSync', {}); return Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b); };
const is = async (id, v, t) => { const S = row(id).sg, a = { file: S.actual, page: w.amounts(id, S.sessions).actual, invoices: Number(w.net(id)), ledger: await ledger(id) }; ok(Object.values(a).every(x => x === v), `${t}: ${v.toLocaleString('en')}`, a); };
const nets = id => h.sql(`select net from fin_inv where plan='${id}' and st='ok' order by day`).map(x => Number(x.net));
const correct = async (id, n, work, t) => { const r = await w.correct(id, n, work); ok(r.ok, t, r); return r; };
const lock = d => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: d } });
try {
  await h.must('accountant', 'finSync', {});
  for (const [sec, K] of [['aox', J], ['ovd', ['LR4', 'LR2', 'LL2', 'LL4']]]) { const [a, b] = K, both = { [a]: H, [b]: H }, one = { [b]: H }, again = { [a]: H, [b]: RH }, nm = sec === 'aox' ? 'All on X' : 'overdenture';
    /* day 1: four fixtures, two healings, two covers; day 2: only the re-implanted base's healing, at half. Without the first tick: three covers and one healing, the other healing is day 2's */
    const TWICE = 4 * FIX + 2 * UNC + 2 * HEAL + HEAL / 2, ONCE = 4 * FIX + 3 * UNC + HEAL + HEAL + HEAL / 2;
    for (const closed of [0, 1]) { const when = nm + (closed ? ', closed period' : ''), shut = async () => { if (closed) { const d = h.today(); await next(); await lock(d); } };
      { const id = await file(sec, K, [both, again]); await is(id, TWICE, when + ', a healing ticked on both days is charged once'); await shut(); await correct(id, 1, jaw(sec, K, one), 'the tick of the first day taken off'); await is(id, ONCE, when + ', it is charged on the later day'); if (!closed) ok(String(nets(id)) === String([4 * FIX + 3 * UNC + HEAL, HEAL + HEAL / 2]), 'the invoice of each day', nets(id));
        await correct(id, 1, jaw(sec, K, both), 'and put back'); await is(id, TWICE, when + ', as at first'); if (closed) await lock(''); else { await h.must('manager', 'm43Apply', { by: 'مدیر' }); await is(id, TWICE, when + ", the manager's rebuild changes nothing"); } }
      { const id = await file(sec, K, [one, again]); await is(id, ONCE, when + ', a first healing on the later day is charged'); await shut(); await correct(id, 1, jaw(sec, K, both), 'ticked on the first day after all'); await is(id, TWICE, when + ', the later day charges it no more'); if (closed) await lock(''); } } }
  /* three days: the second one takes over the healing, the third stays without */
  { const id = await file('aox', J, [{ UR5: H, UR2: H }, { UR5: H, UR2: RH }, { UR5: H, UR2: H, UL5: RH }]), v = 4 * FIX + 2 * UNC + 3 * HEAL; await is(id, v, 'three days'); await correct(id, 1, jaw('aox', J, { UR2: H }), 'the tick of the first day taken off'); await is(id, v + UNC, 'the second day charges it, the third does not');
    const n = nets(id); ok(n[1] === HEAL + HEAL / 2 && n[2] === HEAL / 2, 'the invoice of each day', n); await correct(id, 2, jaw('aox', J, { UR2: RH }), 'the tick of the second day taken off too'); await is(id, v + UNC, 'the third day charges it'); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
