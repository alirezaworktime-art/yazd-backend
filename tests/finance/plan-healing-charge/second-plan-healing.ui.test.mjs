// second-plan-healing.ui.test.mjs (UI): td4 #4 review — the «هزینه هیلینگ» tick belongs to the plan on screen: on a second plan (طرح ۲) it sets that plan's own mark,
// plan 1 keeps its own; each plan's totals (calcProposedPlanTotals, the amounts reception picks from) carry its own healing: both start ticked (owner, 2026-12-23), plan 2 unticked = − 4 × 1,000,000.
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
  setData(id, d => { ovd(d); d.s.imp.ip.hlc = '0'; const c = JSON.parse(JSON.stringify(d.s)); delete c.imp.ip.hlc; d.sx = [c]; d.s2 = c; d.alt = { mode: 'full', text: '' }; d.pay.plater = 1; });
  await pc.evaluate(async id => { openForm(await fetchRecord(id)) }, id); await W(1500);
  const q0 = await pc.evaluate(() => calcProposedPlanTotals(planForm));
  await pc.click('[data-plan="2"]'); await W(800);
  s = await pc.evaluate(() => ({ cur: currentPlanNumber, has: !!document.querySelector('#cl15Heal [data-cl15h="on"]') }));
  ok(s.cur === 2 && s.has, 'plan 2 on screen shows the «هزینه هیلینگ» tick', s);
  await pc.click('#cl15Heal [data-cl15h="on"]'); await W(400);
  s = await pc.evaluate(() => ({ m1: planForm.s.imp.ip.hlc, m2: planForm.sx[0].imp.ip.hlc, on: document.querySelector('#cl15Heal [data-cl15h="on"]').checked, q: calcProposedPlanTotals(planForm) }));
  ok(s.m2 === '0' && s.m1 === '1' && !s.on, 'the tick sets plan 2\'s own mark; plan 1 keeps «1»', s);
  const k = Object.keys(s.q[1].t)[0];
  ok(s.q[1].t[k] - q0[1].t[k] === -4 * HP && s.q[0].t[k] === q0[0].t[k], 'calcProposedPlanTotals: plan 2 − 4,000,000, plan 1 unchanged', { before: q0, after: s.q });
  await pc.click('[data-plan="1"]'); await W(600);
  s = await pc.evaluate(() => ({ on: document.querySelector('#cl15Heal [data-cl15h="on"]').checked, t: planTotal(planForm) })); ok(s.on, 'back on plan 1: its tick is on', s);
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
