// ext-implant-tariff.ui.test.mjs (UI): EXT IMPLANT in the plan form (tooth chart, teeth × tariff in the surgery part, the printed sheet), the settings tariff «EXPLANT … · هر دندان», the surgery-day section and its cost; screenshots desktop + phone.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const { markPlanWorks } = await import(new URL('../../harness/mark-plan-works.mjs', import.meta.url).href);
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const openPlan = async (p, id) => { await p.evaluate(() => pollQueue(true)); await W(2500); await p.evaluate(() => { showView('queue'); renderQueue() }); await W(400); await p.click(`[data-qopen="${id}"]`); await W(2200) };
const OUT = process.env.OUT || ''; let s;
const PRINT = r => { let rows = []; const o = pdfTableBlock; pdfTableBlock = function (t, hd, R) { rows = rows.concat(R.map(x => x.cells.join(' | '))); return o.apply(this, arguments) }; try { totalsBlock(r) } finally { pdfTableBlock = o } return { rows, lines: priceLines(r, PLAN_SECTION_BY_ID.exi).map(x => x.t + ' ' + (x.v || x.a || '')) } };
try {
  /* settings: the manager's tariff row */
  for (const [tag, vp] of [['desk', null], ['phone', { width: 390, height: 812 }]]) {
    const pm = await login('manager', vp); await pm.evaluate(() => document.getElementById('tabSet').click()); await W(1500);
    s = await pm.evaluate(() => { const i = document.querySelector('#set_prices [data-tp="exi_start"]'); if (!i) return { none: 1 }; const g = i.closest('.grp'); g.scrollIntoView({ block: 'center' }); const r = g.getBoundingClientRect(); return { t: g.querySelector('span').textContent, fit: r.right <= innerWidth + 1 && r.left >= -1 && document.documentElement.scrollWidth <= innerWidth + 2 } });
    ok(/^EXPLANT/.test(s.t) && /هر دندان/.test(s.t) && s.fit, tag + ': settings row «EXPLANT … · هر دندان» (accounting name, owner 2026-12-29), inside the sheet', s);
    if (OUT) { await W(300); await pm.screenshot({ path: OUT + `/exi-settings-${tag}.png` }); }
    if (tag === 'desk') { await pm.evaluate(() => { document.querySelector('#set_prices [data-tp="exi_start"]').value = '6,000,000'; document.getElementById('sSave').click() }); await W(2500); }
    await pm.context().close(); }
  ok(JSON.parse(h.sql(`select v from kv where k='settings'`)[0].v).prices.exi_start.price === '6000000', 'the tariff is saved');
  const id = await h.add('بیمار اکست ایمپلنت صفحه'); await h.plan(id, 'بیمار اکست ایمپلنت صفحه');
  for (const [tag, vp] of [['desk', null], ['phone', { width: 390, height: 844 }]]) {
    const p = await login('consultant', vp); await openPlan(p, id);
    s = await p.evaluate(() => { const S = getActiveSections(), b = calcPlanTotals(getPlanView(planForm, 1)).surg.ko; S.exi = S.exi || {}; const put = k => { if (Array.isArray(S.exi.sel)) { if (!S.exi.sel.includes(k)) S.exi.sel.push(k) } else { S.exi.sel = S.exi.sel || {}; S.exi.sel[k] = true } }; put('UR6'); put('UR5');
      S.exi.price = '6,000,000'; rerenderPlanSection('exi'); recalcPlanForm(); const a = calcPlanTotals(getPlanView(planForm, 1)).surg.ko, c = document.querySelector('[data-sec="exi"]'); if (c) c.scrollIntoView({ block: 'start' });
      const r = c && c.getBoundingClientRect(); return { b, a, h: c ? c.querySelector('h2').textContent.replace(/\s+/g, ' ').trim() : '', fit: !!r && r.right <= innerWidth + 1 && r.left >= -1 && document.documentElement.scrollWidth <= innerWidth + 2, pros: calcPlanTotals(getPlanView(planForm, 1)).pros } });
    ok(/EXT IMPLANT/.test(s.h) && s.fit, tag + ': plan form: an «EXT IMPLANT» card with the tooth chart, inside the screen', s);
    ok(s.a - s.b === 12000000, tag + ': 2 teeth × 6,000,000 added to the surgery part', s);
    if (OUT) { await W(300); await p.screenshot({ path: OUT + `/exi-plan-${tag}.png` }); }
    if (tag === 'desk') { s = await p.evaluate(new Function('return (' + PRINT.toString() + ')(planForm)')); ok(s.lines.length === 1 && /۱۲٬۰۰۰٬۰۰۰/.test(s.lines[0]), 'desk: the printed plan prices EXT IMPLANT 2 × 6,000,000', s);
      s = await p.evaluate(() => ({ used: isSectionUsed(getPlanView(planForm, 1), PLAN_SECTION_BY_ID.exi), t: PLAN_SECTION_BY_ID.exi.t })); ok(s.used && /EXT IMPLANT/.test(s.t), 'desk: the printed plan shows the EXT IMPLANT row (used)', s);
      s = await p.evaluate(() => { try { return { v: planTotal(planForm) } } catch (e) { return { e: String(e) } } }); ok(s.v > 12000000, 'desk: the plan total includes it', s); }
    await p.context().close(); }
  /* surgery day: a confirmed plan with EXT IMPLANT shows the section and charges it */
  const id2 = await h.add('بیمار اکست روز جراحی'); await h.plan(id2, 'بیمار اکست روز جراحی'); await h.confirm(id2, 'بیمار اکست روز جراحی', 'book');
  { const d = JSON.parse(h.sql(`select data from plans where id='${id2}'`)[0].data); d.s.exi = { sel: ['UR6', 'UR5'], price: '6000000' }; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id2}'`);
    const tk = h.tasks(id2).find(t => t.kind === 'book'); await h.appt(id2, 'بیمار اکست روز جراحی', 'surg', h.today(), tk.id);
    await h.must('consultant', 'payAdd', { id: id2, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id2}'`)[0].total), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id: id2 }); }
  for (const [tag, vp] of [['desk', null], ['phone', { width: 390, height: 812 }]]) {
    const ps = await login('surgery', vp); await ps.evaluate(() => pollQueue(true)); await W(2000); await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), id2); await W(3000); await markPlanWorks(ps); await ps.evaluate(() => document.querySelector('[data-sgsec="exi"]').click()); await W(600);
    s = await ps.evaluate(() => { const st = surgeryDay.s.exi; const n = st ? (Array.isArray(st.sel) ? st.sel.length : Object.values(st.sel || {}).filter(Boolean).length) : -1; const c = document.querySelector('[data-sec="exi"]'); if (c) c.scrollIntoView({ block: 'start' }); const r = c && c.getBoundingClientRect();
      const S0 = JSON.parse(JSON.stringify(surgeryDay.s)); const a = surgActual(surgeryDay.rec, [Object.assign({}, { s: surgeryDay.s })]); surgeryDay.s.exi.sel = Array.isArray(surgeryDay.s.exi.sel) ? [] : {}; const b = surgActual(surgeryDay.rec, [Object.assign({}, { s: surgeryDay.s })]); surgeryDay.s = S0;
      return { n, card: !!c, h: c ? c.querySelector('h2').textContent.replace(/\s+/g, ' ').trim().slice(0, 60) : '', fit: !!r && r.right <= innerWidth + 1 && r.left >= -1 && document.documentElement.scrollWidth <= innerWidth + 2, d: a - b } });
    ok(s.card && s.n === 2 && /EXT IMPLANT/.test(s.h) && s.fit, tag + ': surgery day: the plan\'s EXT IMPLANT teeth in their own section', s);
    if (tag === 'desk') ok(s.d === 12000000, 'desk: surgery-day cost: the 2 teeth add 2 × 6,000,000', s);
    if (OUT) { await W(300); await ps.screenshot({ path: OUT + `/exi-surg-${tag}.png` }); }
    await ps.context().close(); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
