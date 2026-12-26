// second-plan-healing.ui.test.mjs (UI): healing leaves every plan of a file not agreed yet (owner, 2026-12-26): plan 1 and a second plan (طرح ۲), both written with
// «هزینه هیلینگ», lose it when the file is opened; the totals reception picks from (calcProposedPlanTotals) go down by 4 × 1,000,000 each, on screen no tick in either.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const getData = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data);
const setData = (id, f) => { const d = getData(id); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); };
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const HP = 1000000, BASES = ['UR3', 'UR1', 'UL1', 'UL3'], HT = { UR3: 'heal', UR1: 'chl', UL1: 'heal', UL3: 'cover' };
const ovd = d => { d.pay.unc = ''; d.s.imp.sel = []; d.s.ovd = Object.assign({}, d.s.ovd, { sel: ['U:4'] }); d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); };
let s;
try {
  const pc = await login('consultant');
  const id = await h.add('بیمار طرح دوم هیلینگ'); await h.plan(id, 'بیمار طرح دوم هیلینگ');
  setData(id, d => { ovd(d); d.s.imp.ip.hlc = '1'; const c = JSON.parse(JSON.stringify(d.s)); d.sx = [c]; d.s2 = c; d.alt = { mode: 'full', text: '' }; d.pay.plater = 1; });
  await pc.evaluate(async id => { openForm(await fetchRecord(id)) }, id); await W(1500);
  const q0 = await pc.evaluate(() => { const L = [planForm.s, planForm.sx[0]]; L.forEach(S => Object.assign(S.imp.ip, { hlc: '1', hlm: 'd', ioh: '1000000' })); const q = calcProposedPlanTotals(planForm); L.forEach(S => ['hlc', 'hlm', 'ioh'].forEach(k => { delete S.imp.ip[k] })); return q });
  for (const n of [1, 2]) { if (n === 2) { await pc.click('[data-plan="2"]'); await W(800) } s = await pc.evaluate(() => ({ cur: currentPlanNumber, box: document.querySelectorAll('[data-cl15h],#planHealLine').length, marks: [planForm.s, planForm.sx[0], planForm.s2].map(x => x.imp.ip.hlc || ''), q: calcProposedPlanTotals(planForm) }));
    ok(s.cur === n && !s.box && !s.marks.join('') && s.q.length === q0.length && s.q.every((x, i) => Object.keys(x.t).every(k => x.t[k] === q0[i].t[k] - 4 * HP)), 'plan ' + n + ' on screen: no healing in either plan, both totals − 4,000,000', { before: q0, after: s }) }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
