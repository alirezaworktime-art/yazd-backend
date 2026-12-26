// removal-page-figures.ui.test.mjs (browser + server): which figures of the page the server takes when the last surgery session is removed after an earlier one was corrected
// (stale, older or impossible ones: refused, nothing recorded), and the same after two corrections, a cost counted again at the settlement and a same-day edit.
import { A, h, W, PE, st, ok, login, sg, share, place, save, fix, drop, same, two, end } from './removal-setup.mjs';
let s, r, w;
try {
  const pc = await login('consultant'), ps = await login('surgery'), pm = await login('manager');
  /* what a page may send */
  { const id = await two('بیمار صفحه', 1, ['a', '20000000', '100'], pc, ps); await fix(pm, id, 1, ['UR6', 'LL5']); const g = JSON.stringify(sg(id));
    const q = await pm.evaluate(async id => { const j = await api('get', { id }); return amountWithoutLastSession(id, j) }, id), send = o => h.call('manager', 'surgDrop', { id, n: 2, ...q, ...o, why: 'تکراری', by: 'مدیر', sendId: A.uuid() });
    for (const [t, o] of [['an amount far too low', { actual: 0 }], ['an amount far too high', { actual: q.actual + 60000000 }], ['a prosthesis share far too high', { prs: 90000000 }], ['a negative share', { prs: -1 }], ['half a toman', { actual: q.actual + .5 }], ['a stale page (another amount)', { seen: { ...q.seen, a: q.seen.a - 1 } }], ['a stale page (other sessions)', { seen: { ...q.seen, s: [] } }], ['an older page (no share)', { prs: undefined, prsAll: undefined }], ['no figures at all', { actual: undefined, all: undefined, seen: undefined }]]) { s = await send(o); ok(s.ok === false && JSON.stringify(sg(id)) === g, t + ': refused, nothing recorded', s) }
    s = await send({}); w = await share(pc, id); ok(s.ok && same(sg(id), w), 'the figures of the page: recorded', { s, a: sg(id).actual, w }) }
  /* session 1 corrected twice, session 2 once */
  { const id = await two('بیمار دو اصلاح', 1, ['a', '20000000', '50'], pc, ps); await fix(pm, id, 1, ['UR6', 'LL5']); await fix(pm, id, 1, ['UR6', 'LL5', 'LL6']); await fix(pm, id, 2, ['UR5']); await drop(pm, id); r = sg(id); w = await share(pc, id); ok(same(r, w), 'session 1 corrected twice and session 2 once: the session left', { a: r.actual, prs: r.prs, w }) }
  /* a cost the server had to estimate, counted again at the settlement, then session 2 removed. The work done is the plan, so without the estimate there is no difference to settle */
  { const id = await two('بیمار برآورد', 1, ['a', '20000000', '100'], pc, ps), g = sg(id), a = g.actual; ok(a === g.planned && h.sql(`select settle from plans where id='${id}'`)[0].settle !== 'pending', 'the whole plan is done: its amount is the plan, nothing to settle', { a, planned: g.planned }); Object.assign(g, { est: 1, actual: a - 3400000 }); g.diff = g.actual - g.planned; h.sql(`update plans set surg='${JSON.stringify(g).replace(/'/g, "''")}', settle='pending' where id='${id}'`);
    s = await h.call('staff', 'settleDone', { id, pays: [], actual: a, cnt: 2, exact: 1, byPart: 1, by: 'منشی', sendId: A.uuid() }); ok(s.ok && sg(id).actual === a, 'an estimated cost counted again at the settlement', s); await drop(pm, id); r = sg(id); w = await share(pc, id); ok(same(r, w), 'then session 2 removed: the amount of the session left', { a: r.actual, prs: r.prs, w }) }
  /* session 2 edited the same day in the surgery room after session 1 was corrected, then removed */
  { const id = await two('بیمار ویرایش', 1, ['a', '20000000', '50'], pc, ps); await fix(pm, id, 1, ['UR6', 'LL5']); await ps.evaluate(() => openRoleTile('surg')); await W(1000); await ps.evaluate(() => { sameDaySessions.t = 0; return loadSameDaySessions(true) }); await W(1500); await ps.click(`[data-m42de="${id}"]`); await W(3500); await place(ps, ['UR5']); await W(300); await save(ps, id, 2, true);
    r = sg(id); w = await share(pc, id); ok(Object.keys(r.sessions[1].imp).join() === 'UR5' && r.actual === w.net, 'session 2 edited the same day: the amount of the page', { a: r.actual, w }); await drop(pm, id); r = sg(id); w = await share(pc, id); ok(same(r, w), 'then removed: the amount of the session left', { a: r.actual, prs: r.prs, w }) }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { st.bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await end();
