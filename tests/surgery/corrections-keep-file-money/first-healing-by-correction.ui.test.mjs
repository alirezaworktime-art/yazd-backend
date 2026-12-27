// first-healing-by-correction.ui.test.mjs (browser + server): the first healings of a file come with a correction by the surgery login (same day / in the file),
// which does not see the settings; no healing price in the plan: the settings tariff is charged and kept in the plan, as at a normal save of the session.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, w = 1366) => { const c = await br.newContext({ viewport: { width: w, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const sg = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg || '{}'), UP = 654321;
const mk = async (nm, f, pc) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
  Object.assign(d.pay, { unc: String(UP), cash: '', disc: '' }); d.s.ext.sel = []; d.s.imp.sel = ['UR6', 'UR5', 'LR6', 'UL1']; d.s.imp.jc = {}; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1000000' }); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`);
  const t = await pc.evaluate(async id => { const j = await api('get', { id }); return planTotal(fromDoc(id, j.data)) }, id); h.sql(`update plans set total=${t} where id='${id}'`);
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: t, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const openDay = async (p, id) => { await p.evaluate(() => pollQueue(true)); await W(1500); await p.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), id); await W(2500) };
/* H: tooth → what its base was closed with */
const place = (p, H, redo = [], sec = 'imp', chip = '') => p.evaluate(([H, redo, sec, chip]) => { PLAN_SECTIONS.forEach(x => { const s = surgeryDay.s[x.id]; if (s && s.sel) Object.keys(s.sel).forEach(k => { s.sel[k] = false }) }); surgeryDay.imp = {}; if (surgeryDay.hlOn == null && !wasRecordedWithoutHealing()) surgeryDay.hlOn = true; /* the staff put the tick on: it is off from the start (owner, 2026-12-27) */ if (chip) surgeryDay.s[sec].sel[chip] = true;
  Object.keys(H).forEach(k => { surgeryDay.s[sec].sel[k] = true; surgeryDay.imp[k] = Object.assign({ b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: H[k], hs: '', rs: 'new' }, redo.includes(k) ? { rs: 'redo', ri: 1, rp: 0 } : {}) }); renderSurg() }, [H, redo, sec, chip]);
/* the questions about a tooth or a session recorded before */
const yes = async p => { if (await p.evaluate(() => { const q = document.getElementById('uxAskSh'); return !!q && !q.hidden })) { await p.click('#uxAskOk'); await W(500) } };
const save = async (p, id, n, fin) => { await p.evaluate(fin => { const f = document.getElementById('sg_fin'); if (!f.disabled) f.checked = !!fin; surgSave(document.getElementById('sgSave')) }, fin); await W(500); await yes(p); const m = await p.evaluate(() => document.getElementById('sgRev').hidden ? document.getElementById('sgMsg').textContent : ''); if (!m) { await p.click('#srOk'); await W(1500); await yes(p); await W(2500) } await p.evaluate(() => { document.getElementById('sgDone').hidden = true }); ok(!m && (sg(id).sessions || []).length === n, 'session recorded (' + n + ')', { m, n: (sg(id).sessions || []).length }) };
const session = async (p, id, n, H, fin, ...x) => { await openDay(p, id); await place(p, H, ...x); await W(300); await save(p, id, n, fin) };
const formula = (p, id) => p.evaluate(async id => { const j = await api('get', { id }), r = fromDoc(id, j.data), S = j.surg.sessions, a = surgActual(r, S); return { a: Math.round(surgeryNetAfterCashDiscount(r, a)), prs: surgeryProsthesisShare(r, surgActual.pr), u: S.reduce((t, s) => { const Q = restorePlanSections(s.s || {}); return t + planImplantCount(Q) - uncoveryFreeBases(s, Q) }, 0) } }, id);
const NEW = d => { Object.assign(d.s.imp.ip, { hlc: '1', hlm: 'c' }) }, CASH = d => { d.s.imp.ip.hlc = '1'; Object.assign(d.pay, { cs: '100', disc: '5' }) };
let s, g;
try {
  const pc = await login('consultant'), ps = await login('surgery'), pm = await login('manager');

  /* the first healing of a file comes with a correction by the surgery login, which does not see the settings: the settings tariff, as at a session's save */
  { const st = JSON.parse((h.sql("select v from kv where k='settings'")[0] || {}).v || '{}'); await h.must('manager', 'settings', { settings: { prices: Object.assign({}, st.prices, { io_heal: { price: '1200000' } }) } }) }
  const inv = id => h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines || '[]')).filter(l => /^هیلینگ/.test(l.name)).reduce((a, l) => a + Number(l.amt), 0), own = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data).s.imp.ip.ioh;
  const other = async (id, n) => { await openDay(ps, id); await place(ps, {}); await ps.evaluate(() => { surgeryDay.s.ext.sel.UR4 = true; renderSurg() }); await W(300); await save(ps, id, n, false) };
  for (const [t, f, way] of [['same day', NEW, 'edit'], ['in the file', NEW, 'fix'], ['same day, cash discount', d => { CASH(d); NEW(d) }, 'edit'], ['in the file, cash discount', d => { CASH(d); NEW(d) }, 'fix']]) {
    const id = await mk('بیمار هیلینگ اول ' + t, d => { f(d); d.s.imp.ip.ioh = '' }, pc); await other(id, 1);  const a1 = sg(id).actual; s = await formula(pc, id); ok(s.a === a1 && !own(id), t + ': no healing yet, no tariff in the plan', { s, a1, own: own(id) });
    await ps.evaluate(() => openHomePage()); await W(500); if (way === 'edit') await ps.evaluate(id => { editSameDaySession(id, 1) }, id); else await ps.evaluate(id => { openSessionCorrection(id) }, id); await W(3000); await place(ps, { UR5: 'cover', LR6: 'heal' }); await W(300); await save(ps, id, 1, false);
    
    s = await formula(pc, id); g = sg(id); ok(g.sessions[0].hl === 2 && g.actual === s.a && g.prs === s.prs && Number(own(id)) === 1200000 && inv(id) === 2400000, t + ': two healings at the settings tariff, recorded = formula = invoice', { hl: g.sessions[0].hl, a: g.actual, s, own: own(id), inv: inv(id) }) }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
