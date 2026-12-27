// healing-of-a-later-reimplant-day.test.mjs (the page's own amounts + server): a jaw recorded again whole beside a re-implanted base, its healings ticked base by base. The treatment type changed
// («فقط پایه» and back) gives the first session its ticks or takes them away, so the later day charges one healing less or more: the invoice of that day follows too, and in a closed period the difference
// of both days is posted. The file without its crowns, the invoices and the ledger agree to the toman.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/plans/type-change-after-surgery/healing-of-a-later-reimplant-day.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs'; import { typeChange } from '../../harness/type-change.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const w = await surgeryPage(), { h, row } = w, { ownNid, type, books } = typeChange(w), J = ['UR5', 'UR2', 'UL2', 'UL5'], FIX = 14.5 * M, UNC = 0.5 * M, HEAL = 0.6 * M;
const N = { ht: 'cover' }, H = { ht: 'heal' }, RH = { ...H, rs: 'redo', ri: 1, rp: 0 }, jaw = m => ({ aox: { chips: ['0:4'], fx: Object.fromEntries(J.map(k => [k, m[k] || N])) } }), first = jaw({ UR5: H, UR2: H }), later = jaw({ UR5: H, UR2: RH });
const plan = d => { d.brand = 'ko'; d.h = { ...d.h, iOnly: 1 }; for (const x of Object.values(d.s)) { x.sel = []; x.isel = []; x.jc = {}; x.cnt = ''; } d.s.aox.sel = ['0:4', ...J]; d.s.imp.ip = { ...d.s.imp.ip, ioh: '600,000', hlc: '1' }; delete d.s.imp.ip.hlm; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: String(UNC) }; };
let day = 0; const at = () => new Date(Date.now() + day * 864e5).toISOString(), next = async () => { await h.travel(1); day++; }, lock = d => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: d } });
const is = async (id, v, t) => { const b = await books(id); ok(b.file === v && b.page === v && b.inv === v && b.led === v, `${t}: ${v.toLocaleString('en')}`, b); }, typed = async (id, f, t) => { const r = await type(id, f); ok(r.ok, t, r); }, correct = async (id, n, x, t) => { const r = await w.correct(id, n, x); ok(r.ok, t, r); };
const BOTH = 4 * FIX + 2 * UNC + 2 * HEAL + HEAL / 2, LATER = 4 * FIX + 2 * UNC + HEAL + HEAL / 2; /* the healings of the first day, and half of the re-implant's; without the first day's ticks the later day charges its own whole one */
/* both days as the page before the automatic healing recorded them (they name the ticked bases); the re-implanted base is marked by a correction of today */
const record = async (id, x) => { const r = await w.recordEarlier(id, x, false, { at: at() }); return r.r; };
/* the first session corrected in a complete plan as a page before version 2.7.0 sends it: nothing about its healing */
const untick = async (id, t) => { const send = h.call; h.call = (role, a, q) => { if (a === 'surgFix') { const x = q.session; for (const k of ['hl', 'hlk', 'hlr', 'hla', 'hlm']) delete x[k]; } return send(role, a, q, q); }; try { const r = await w.correct(id, 1, first); ok(r.ok && row(id).sg.sessions[0].hl === undefined, t, r); } finally { h.call = send; } };
try {
  await h.must('accountant', 'finSync', {});
  for (const closed of [0, 1]) { const when = closed ? 'closed period: ' : '', id = await w.file('بیمار نمونه', plan); ownNid(id); let r = await record(id, first); ok(r.ok, when + 'the jaw, two healings ticked', r); await next(); await w.toSurgery(id);
    r = await record(id, jaw({ UR5: H, UR2: H })); ok(r.ok, when + 'the jaw again another day, the same two', r); r = await w.correct(id, 2, later); ok(r.ok && row(id).sg.sessions.every(x => Array.isArray(x.hlk)), when + 'one of them a re-implanted base', r); await is(id, BOTH, when + 'the healing of both days is charged once');
    await typed(id, 0, when + '«کامل»'); await untick(id, when + 'the first session corrected meanwhile: no tick in a complete plan'); await is(id, LATER, when + 'the later day charges its healing');
    if (closed) { const d = h.today(); await next(); await lock(d); } const n = h.sql(`select id, net, lines from fin_inv where plan='${id}' and st='ok' and coalesce(cr,'')='' order by day`), V = JSON.stringify(n);
    await typed(id, 1, when + '«فقط پایه» again: the first session gets its ticks'); await is(id, BOTH, when + 'the later day charges that healing no more'); await typed(id, 0, when + 'back to «کامل»'); await is(id, LATER, when + 'as before');
    if (closed) { ok(JSON.stringify(h.sql(`select id, net, lines from fin_inv where plan='${id}' and st='ok' and coalesce(cr,'')='' order by day`)) === V, 'the invoices of the closed days did not change', n); await lock(''); } else { await h.must('manager', 'm43Apply', { by: 'مدیر' }); await is(id, LATER, "the manager's rebuild changes nothing"); } }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
