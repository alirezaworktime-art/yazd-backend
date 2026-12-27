// repeated-tooth-session-removal.ui.test.mjs (browser + server): an EXT IMPLANT tooth added on the surgery day and recorded in two sessions of that day is charged once, in the first of them. When the
// first session is corrected and the last one removed, the amount left is the page's (2,000,000 per tooth left), as on the invoice, with and without a general discount.
import { h, PE, st, ok, login, sg, share, mk, GD, amt, book, openDay, save, drop, W, end } from '../removal-after-correction/removal-setup.mjs';
const P = 2000000; let w;
const inv = id => h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines || '[]')).filter(l => /^EXT IMPLANT/.test(l.name)).reduce((a, l) => a + Number(l.amt), 0);
/* only these EXT IMPLANT teeth in the open session */
const only = (p, K) => p.evaluate(K => { PLAN_SECTIONS.forEach(x => { const s = surgeryDay.s[x.id]; if (s && s.sel) s.sel = {}; if (s && s.jc) s.jc = {} }); surgeryDay.imp = {}; surgeryDay.need = {}; K.forEach(k => { surgeryDay.s.exi.sel[k] = true }); surgeryDay.dirty = true; renderSurg() }, K);
const session = async (p, id, n, K, fin) => { if (n > 1) await h.must('staff', 'toSurgery', { id }); await openDay(p, id); await only(p, K); await W(300); await save(p, id, n, fin) };
const fix = async (p, id, n, K) => { const k = sg(id).sessions.length; await p.evaluate(() => openHomePage()); await W(500); await p.evaluate(id => { openSessionCorrection(id) }, id); await W(1500); await p.selectOption('#uxAskSh select', String(n)); await p.click('#uxAskOk'); await W(3000); await only(p, K); await W(300); await save(p, id, k, false) };
const file = async (nm, gd, L, pc, ps) => { const x = await mk(nm, 1, d => { GD('a', gd, '50')(d); d.s.exi = { sel: [], price: '' } }, pc), id = x.id; await amt(pc, id); await book(id, nm, x.t); for (const [i, K] of L.entries()) await session(ps, id, i + 1, K, i === L.length - 1); return id };
/* left: the teeth left; without a discount the amount is their price */
const left = async (pc, id, gd, n, teeth, what) => { const r = sg(id); w = await share(pc, id); ok(r.sessions.length === n && r.actual === w.net && (gd || r.actual === teeth * P) && (!gd || !teeth || (r.actual < teeth * P && r.actual > teeth * P - 1e5)) && (!r.finished || r.diff === r.actual - r.planned) && inv(id) === teeth * P, what, { n: r.sessions.length, a: r.actual, w, i: inv(id), fixl: r.fixl }) };
try {
  { const t = JSON.parse((h.sql(`select v from kv where k='settings'`)[0] || {}).v || '{}'); t.prices = Object.assign({}, t.prices, { exi_start: { price: '2,000,000' } }); await h.must('manager', 'settings', { settings: t }) }
  const pc = await login('consultant'), ps = await login('surgery'), pm = await login('manager');
  for (const gd of ['', '100000']) { const T = gd ? 'general discount 100,000: ' : 'no discount: ';
    let id = await file('بیمار تکرار حذف ' + gd, gd, [['UR5'], ['UR5', 'UR6']], pc, ps); await left(pc, id, gd, 2, 2, T + 'the repeated tooth is charged once');
    await fix(pm, id, 1, ['LL6']); await left(pc, id, gd, 2, 3, T + 'session 1 corrected to another tooth: three teeth'); await drop(pm, id); await left(pc, id, gd, 1, 1, T + 'session 2 removed: the tooth of session 1 only');
    /* the correction moves nothing (session 2 carries the tooth) */
    id = await file('بیمار بدون جابه‌جایی ' + gd, gd, [['UR5', 'LL6'], ['UR5']], pc, ps); await fix(pm, id, 1, ['LL6']); await left(pc, id, gd, 2, 2, T + 'the tooth taken out of session 1: session 2 carries it'); await drop(pm, id); await left(pc, id, gd, 1, 1, T + 'session 2 removed: the tooth goes with it') }
  /* three sessions: the third removed, then the second, which never had the tooth */
  { const id = await file('بیمار سه جلسه', '', [['UR5'], ['UR4'], ['UR5']], pc, ps); await fix(pm, id, 1, ['LL6']); await left(pc, id, '', 3, 3, 'three sessions, the first corrected'); await drop(pm, id); await left(pc, id, '', 2, 2, 'the third removed'); await drop(pm, id); await left(pc, id, '', 1, 1, 'then the second') }
  /* session 2 edited the same day after the correction: the repeat is in no recorded session any more */
  { const id = await file('بیمار ویرایش همان روز', '', [['UR5'], ['UR5', 'UR6']], pc, ps); await fix(pm, id, 1, ['LL6']); await ps.evaluate(() => openRoleTile('surg')); await W(1000); await ps.evaluate(() => { sameDaySessions.t = 0; return loadSameDaySessions(true) }); await W(1500); await ps.click(`[data-m42de="${id}"]`); await W(3500); await only(ps, ['UR6']); await W(300); await save(ps, id, 2, true);
    await left(pc, id, '', 2, 2, 'session 2 edited the same day'); await drop(pm, id); await left(pc, id, '', 1, 1, 'then removed: the tooth of session 1 only') }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { st.bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await end();
