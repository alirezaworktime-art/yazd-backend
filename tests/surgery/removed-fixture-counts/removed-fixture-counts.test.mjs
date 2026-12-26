// removed-fixture-counts.test.mjs (the page's own count + server): a fixture that failed in the session and was taken out, none placed again. The automatic numbers of the session
// leave it out: one uncovery and one healing less, in the patient's cost and on the invoice alike; with a second fixture placed both stay. A session
// recorded before (without ucf, or with a healing for every fixture) keeps its cost and its numbers. Run: WORKER=<bundle> node removed-fixture-counts.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
const UNC = 500000, HEAL = 1000000; let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, plan = d => { d.brand = 'ko'; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: String(UNC) }; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = ['UR6', 'UR5']; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: String(HEAL), hlc: '1', hlm: 'c' }) };
const gone = { rs: 'fail', rep: 0 }, second = { rs: 'fail', rep: 1, f2: { b: 'IZEN', sys: '', d: '4', l: '12' } };
try {
  await h.call('accountant', 'finSync', {}); ok(!w.page.errors.length, 'the page\'s scripts load', w.page.errors);
  const id = await w.file('بیمار فیکسچر برداشته', plan), a = await w.record(id, { imp: { UR6: gone, UR5: {} } }, true), r = w.row(id);
  ok(a.r.ok && a.counts.ua === 1 && a.counts.un === 1 && a.counts.ha === 1 && a.counts.hn === 1, 'one fixture taken out, one placed: automatically one uncovery and one healing', { r: a.r, c: a.counts });
  ok(r.sg.actual === r.total - UNC - HEAL, 'the cost: the plan total less the uncovery and the healing of the fixture taken out', { actual: r.sg.actual, total: r.total });
  ok(w.qty(id, /^آنکاوری$/) === 1 && w.qty(id, /^هیلینگ$/) === 1 && w.net(id) === r.sg.actual - r.sg.prs, 'the invoice of the day: one of each, the same amount as the surgery part of the cost', { L: w.lines(id).map(l => [l.name, l.qty, l.amt]), net: w.net(id), cost: r.sg.actual - r.sg.prs });
  const b = await w.file('بیمار فیکسچر دوم', plan), z = await w.record(b, { imp: { UR6: second, UR5: {} } }, true), y = w.row(b);
  ok(z.counts.ua === 2 && z.counts.ha === 2 && y.sg.actual === y.total && w.qty(b, /^آنکاوری$/) === 2 && w.qty(b, /^هیلینگ$/) === 2, 'a second fixture placed: two of each, the plan total', { c: z.counts, actual: y.sg.actual, total: y.total });
  const c = await w.file('بیمار فیکسچر هیلینگ', plan), u = await w.record(c, { imp: { UR6: { ...gone, ht: 'heal' }, UR5: {} } }, true);
  ok(u.counts.ua === 1 && u.counts.ha === 1 && w.row(c).sg.actual === w.row(c).total - UNC - HEAL, 'the fixture taken out was marked with a healing, not a cover: its uncovery comes off once', { c: u.counts, actual: w.row(c).sg.actual });
  /* recorded before the rule of the failed base (no ucf): every cover base uncovered, two healings */
  const e = await w.file('بیمار شمارش قبلی', plan); await w.record(e, { imp: { UR6: gone, UR5: {} } }, true, { change: s => { delete s.ucf; delete s.hla; s.hl = 2 } }); const S = w.row(e).sg.sessions;
  ok(w.row(e).sg.actual === w.row(e).total && w.amounts(e, S).actual === w.row(e).total, 'a session recorded with the earlier numbers keeps its cost when it is counted again', { actual: w.row(e).sg.actual, total: w.row(e).total });
  const n = w.run((ses) => { const c = recordedSessionCounts(ses); prepareSurgeryCorrectionDraft('x', 1, ses); const d = JSON.parse(localStorage.getItem('implantSurgDraft:x:fix')); return { auto: c.auto, unc: c.unc, heal: c.heal, uct: d.uct, hlt: d.hlt } }, S[0]);
  ok(n.auto === 2 && n.unc === 2 && n.heal === 2 && n.uct === null && n.hlt === null, 'its file shows what it is charged with, and its correction opens on them: they are its automatic numbers', n);
  /* recorded with that rule for the uncovery only: a healing for every fixture */
  const g = await w.file('بیمار هیلینگ همه', plan); await w.record(g, { imp: { UR6: gone, UR5: {} } }, true, { change: s => { delete s.gdp; delete s.hla; s.hl = 2 } }); const q = w.run((ses) => { const c = recordedSessionCounts(ses); prepareSurgeryCorrectionDraft('z', 1, ses); const d = JSON.parse(localStorage.getItem('implantSurgDraft:z:fix')); return { unc: c.unc, heal: c.heal, uct: d.uct, hlt: d.hlt } }, w.row(g).sg.sessions[0]);
  ok(w.row(g).sg.actual === w.row(g).total - UNC && w.amounts(g, w.row(g).sg.sessions).actual === w.row(g).sg.actual && q.unc === 1 && q.heal === 2 && q.uct === null && q.hlt === null, 'a healing recorded for every fixture stays: the same cost, and its correction opens on it as its automatic number', { q, actual: w.row(g).sg.actual });
  const m = w.run((ses) => { prepareSurgeryCorrectionDraft('y', 1, ses); const d = JSON.parse(localStorage.getItem('implantSurgDraft:y:fix')); return { uct: d.uct, hlt: d.hlt } }, w.row(id).sg.sessions[0]);
  ok(m.uct === null && m.hlt === null, 'the correction of a session with the automatic numbers opens on automatic', m);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
