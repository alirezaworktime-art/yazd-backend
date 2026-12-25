// placed-fixture-invoice.test.mjs (server): the automatic invoice bills an implant for the fixture really placed, as the patient's file charges it (owner, 2026-12-25):
// Root / Straumann by name at their own service and tariff, zygoma / nasal / pterygoid at the special tariff of the plan, else of the settings. A correction from a zygoma
// fixture to an ordinary one is priced again. A session recorded before the rule (no ses.fxp) keeps its group price, also after a correction.
// Run: WORKER=<bundle> node placed-fixture-invoice.test.mjs
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const Q = o => JSON.stringify(o).replace(/'/g, "''"), sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}');
const SVC = { it: 'هزینه جراحی ایتالیایی', ko: 'هزینه جراحی کره ای', sw: 'هزینه جراحی سویسی', rt: 'هزینه جراحی رووت' };
const F = (b, sys, g, rs = 'new') => ({ b, sys, g, d: '4', l: '10', ht: 'cover', hs: '', rs });
const PLACED = { UR6: F('IZEN', '', 'ko'), UR5: F('Root', '', 'rt'), UR4: F('روت', '', ''), UL4: F('Straumann', 'BLX', 'it'), UL5: F('JD', 'Zygoma', 'it'), UL6: F('نازال', '', ''), LR6: F('JD', 'Pterygoid', 'it'), LL6: F('JD', 'Plus', 'it') };
const WANT = { UR6: [SVC.ko, 14500000], UR5: [SVC.rt, 21000000], UR4: [SVC.rt, 21000000], UL4: [SVC.sw, 22500000], UL5: [SVC.it, 47000000], UL6: [SVC.ko, 38000000], LR6: [SVC.it, 33000000], LL6: [SVC.it, 20500000] };
const BEFORE = { UR6: [SVC.ko, 14500000], UR5: [SVC.rt, 0], UL5: [SVC.it, 20500000], LL6: [SVC.it, 20500000] };
/* tooth → [service, amount] of the recorded automatic invoice */
const billed = id => { const o = {}; for (const v of h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) { const t = / \| دندان (\S+)/.exec(l.why || ''); if (t) { ok(!o[t[1]], 'one line for ' + t[1]); o[t[1]] = [l.name, Number(l.amt)] } } return o };
const eq = (got, want, m) => Object.entries(want).forEach(([k, w]) => ok(got[k] && got[k][0] === w[0] && (!w[1] || got[k][1] === w[1]), m + ': ' + k, { got: got[k], want: w }));
const patient = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.s.imp.sel = Object.keys(PLACED); d.s.imp.bp = { ir: '13,500,000', ko: '14,500,000', it: '20,500,000', sw: '22,500,000' }; d.s.imp.ip = { spz: '47,000,000' };
  d.s.imp.sp = [{ k: 'UL5', b: 'زایگوما', d: '', l: '' }]; h.sql(`update plans set data='${Q(d)}' where id='${id}'`); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 300000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const session = imp => { const q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req.session)); q.at = new Date().toISOString(); q.s.ext.sel = []; q.s.imp.sel = Object.keys(imp); q.st = {}; q.imp = imp; return q };
const fix = async (id, change) => { const s = sg(id), ses = JSON.parse(JSON.stringify(s.sessions[0])); change(ses); await h.must('manager', 'surgFix', { id, n: 1, session: ses, actual: Number(s.actual) || 0, planned: Number(s.planned) || 0, exact: 1, pm: 1, cnt: 1, by: 'مدیر', sendId: A.uuid() }) };
try {
  await h.must('manager', 'settings', { settings: { prices: { imp: { bp: { ir: '13500000', ko: '14500000', it: '20500000', sw: '22500000', rt: '21000000' } }, sp_n: { price: '38000000', bp: {} }, aox_t: { price: '33000000', bp: {} } } } });
  const id = await patient('بیمار آزمایشی فیکسچر'); const r = await h.must('surgery', 'surgSave', { id, session: session(PLACED), finish: true, actual: 217500000, planned: 217500000, brand: 'ko', exact: 1, pm: 1, cnt: 1, sendId: A.uuid() }); ok(r.ok, 'the session is recorded');
  eq(billed(id), WANT, 'new session'); ok(sg(id).sessions[0].fxp === 1, 'the server marks the session', sg(id).sessions[0].fxp);
  await fix(id, s => { s.imp.UL5 = F('JD', 'Plus', 'it'); s.imp.LL6 = F('JD', 'Zygoma', 'it'); s.fxp = 0 }); ok(sg(id).sessions[0].fxp === 1, 'a correction keeps the mark, whatever the page sends', sg(id).sessions[0].fxp);
  eq(billed(id), Object.assign({}, WANT, { UL5: [SVC.it, 20500000], LL6: [SVC.it, 47000000] }), 'zygoma and ordinary fixture swapped by a correction');
  /* a primary failure is charged for its fixture too; a re-implant keeps its own line */
  await fix(id, s => { s.imp.UR5 = Object.assign({}, s.imp.UR5, { rs: 'fail', rep: 0 }) }); eq(billed(id), { UR5: [SVC.rt, 21000000] }, 'primary failure of a Root fixture');
  /* a session recorded before the rule: no mark, billed as then */
  const old = await patient('بیمار آزمایشی قدیمی'), P0 = { UR6: PLACED.UR6, UR5: PLACED.UR5, UL5: PLACED.UL5, LL6: PLACED.LL6 }; await h.must('surgery', 'surgSave', { id: old, session: session(P0), finish: true, actual: 103000000, planned: 217500000, brand: 'ko', exact: 1, pm: 1, cnt: 1, sendId: A.uuid() });
  { const s = sg(old); delete s.sessions[0].fxp; h.sql(`update plans set surg='${Q(s)}' where id='${old}'`); h.sql(`delete from fin_inv where plan='${old}'`); h.sql(`delete from wk_unit where plan='${old}'`) }
  await fix(old, s => { s.note = 'x' }); ok(sg(old).sessions[0].fxp === undefined, 'a correction does not mark an earlier session', sg(old).sessions[0].fxp); const b1 = billed(old); eq(b1, BEFORE, 'earlier session');
  await fix(old, s => { s.note = 'y'; s.fxp = 1 }); ok(JSON.stringify(billed(old)) === JSON.stringify(b1) && sg(old).sessions[0].fxp === undefined, 'corrected again: the recorded amounts stay', [b1, billed(old)]);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
