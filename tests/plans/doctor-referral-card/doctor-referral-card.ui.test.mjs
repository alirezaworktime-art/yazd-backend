// doctor-referral-card.ui.test.mjs (page + server): the plan form always offers the «ارجاع به مشاور» card in «جمع کل درمان» (manager, reception) — a plan that needs a
// brand (implants: brand tiles + the card), a plan without implants, All on X without «کره‌ای هم مجاز» (Italian only) and a plan with «ارجاع به پزشک دیگر».
// For each: the card is offered and picked; the doctor sends such a plan and the plan reaches the consultant's queue (server), the consultant opens it with the totals and
// (no brand needed) confirms without a brand question; the consultant's own tiles are unchanged. Desktop 1280 and phone 390 screenshots in OUT.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw = 1280, vh = 900) => { const c = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss());
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); return p };
const openPlan = async (p, id) => { await p.evaluate(() => pollQueue(true)); await W(2500); await p.evaluate(() => { showView('queue'); renderQueue() }); await W(400); await p.click(`[data-qopen="${id}"]`); await W(2200) };
/* the doctor's plan for each case */
const CASES = {
  implants: () => { const S = getActiveSections(); S.imp.sel['UR6'] = true; S.imp.sel['UL6'] = true; rerenderPlanSection('imp') },
  noImplant: () => { const S = getActiveSections(); S.ext.sel['LL7'] = true; rerenderPlanSection('ext') },
  aoxItalian: () => { const S = getActiveSections(); S.aox.sel['0:4'] = true; delete S.aox.isel['ko:ok']; rerenderPlanSection('aox') },
  otherDoctor: () => { const S = getActiveSections(); S.ext.sel['LR7'] = true; rerenderPlanSection('ext'); planForm.h.rdoc = 1; planForm.h.rdocN = 'دکتر آزمایشی' },
};
const tiles = p => p.evaluate(() => ({ tiles: [...document.querySelectorAll('#brandTotals [data-brand]')].map(e => e.dataset.brand + ':' + e.getAttribute('aria-pressed')), refTxt: ((document.querySelector('#brandTotals [data-brand="ref"]') || {}).textContent || ''), nb: needBrand(planForm),
  over: [...document.querySelectorAll('#brandTotals .tot')].some(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 }) }));
try {
  const data = A.REC.toConsult[0].req.record.data;
  for (const [name, setup] of Object.entries(CASES)) {
    // (1) the plan form of the roles that see the totals (manager, reception): the card is always there
    for (const role of ['manager', 'staff']) {
      const p = await login(role);
      await p.evaluate(new Function('d', 'planForm = fromDoc("x-ref", JSON.parse(JSON.stringify(d))); planForm.status = "draft"; const S = getActiveSections(); Object.keys(S).forEach(k => { if (S[k] && S[k].sel) S[k].sel = {} }); currentPlanNumber = 1; showView("form"); renderForm(); (' + setup.toString() + ')(); planForm.brand = "it"; recalcPlanForm()'), data); await W(500);
      let v = await tiles(p);
      ok(v.tiles.some(t => t.startsWith('ref:')) && /ارجاع به مشاور/.test(v.refTxt) && !v.over, name + ' (' + role + '): «ارجاع به مشاور» is offered', v);
      if (name === 'implants') ok(v.nb && v.tiles.filter(t => !t.startsWith('ref')).length >= 2 && /برند/.test(v.refTxt), name + ' (' + role + '): with a brand choice: brand tiles + the card «مشاور برند را انتخاب می‌کند»', v);
      else ok(!v.nb && /هزینه/.test(v.refTxt), name + ' (' + role + '): no brand choice: the total + the card «مشاور هزینه و شرایط پرداخت را تعیین می‌کند»', v);
      if (name !== 'implants') ok(!(await p.$('#brandTotals [data-pl10bl]')), name + ' (' + role + '): no brand → no «بیمار بعداً انتخاب می‌کند» card', '');
      await p.click('#brandTotals [data-brand="ref"]'); await W(300);
      v = await tiles(p); ok(v.tiles.includes('ref:true') && await p.evaluate(() => planForm.brand === 'ref'), name + ' (' + role + '): the card is picked', v);
      if (process.env.OUT && role === 'manager' && (name === 'noImplant' || name === 'implants')) await (await p.$('#totalsCard')).screenshot({ path: process.env.OUT + '/referral-' + name + '-desk.png' });
      await p.context().close();
    }
    // (2) the doctor writes the plan and sends it: it reaches the consultant's queue
    const nm = 'بیمار ارجاع ' + Object.keys(CASES).indexOf(name), id = await h.add(nm);
    const p = await login('doctor'); await openPlan(p, id);
    await p.evaluate(new Function('(' + setup.toString() + ')(); recalcPlanForm()')); await W(300);
    await p.click('#confirmBtn'); await W(400); if (await p.evaluate(() => !!document.querySelector('#confirmBtn[data-armed]'))) { await p.click('#confirmBtn') } await W(3500);
    const row = h.sql(`select queue, json_extract(data,'$.brand') b, json_extract(data,'$.h.rdoc') rd from plans where id='${id}'`)[0];
    ok(row && row.queue === 'consult' && row.b === 'ref' && (name !== 'otherDoctor' || row.rd === 1), name + ': the doctor\'s plan reached the consultant queue («ارجاع به مشاور»)', row);
    const q = await h.call('consultant', 'queue', { ver: '', qh: '' }); ok((q.items || []).some(x => x.id === id), name + ': the consultant cartable lists it', (q.items || []).length);
    await p.context().close();
    // (3) the consultant opens it; no brand needed → no blocking brand question, totals unchanged
    const c = await login('consultant'); await openPlan(c, id);
    const v = await c.evaluate(() => ({ id: planForm.id, nb: needBrand(planForm), refBlock: planForm.brand === 'ref' && needBrand(planForm) && !(planForm.pay && planForm.pay.blater), tiles: [...document.querySelectorAll('#brandTotals [data-brand]')].map(e => e.dataset.brand), tot: (document.getElementById('t_all') || {}).textContent || '' }));
    ok(v.id === id && v.tot && !v.refBlock, name + ': the consultant opens the plan with its total and can confirm (no blocking brand question)', v);
    if (name !== 'implants') ok(!v.tiles.length, name + ': the consultant\'s totals unchanged (no tiles when no brand is needed)', v);
    await c.context().close();
  }
  // phone layout of the totals with the card
  { const p = await login('manager', 390, 844);
    await p.evaluate(new Function('d', 'planForm = fromDoc("x-ref", JSON.parse(JSON.stringify(d))); planForm.status = "draft"; const S = getActiveSections(); Object.keys(S).forEach(k => { if (S[k] && S[k].sel) S[k].sel = {} }); currentPlanNumber = 1; showView("form"); renderForm(); (' + CASES.noImplant.toString() + ')(); recalcPlanForm()'), data); await W(400);
    const v = await tiles(p); ok(!v.over && v.tiles.length === 1, 'phone: the total and the card fit the screen', v);
    if (process.env.OUT) { await p.evaluate(() => document.getElementById('totalsCard').scrollIntoView({ block: 'start' })); await W(300); await (await p.$('#totalsCard')).screenshot({ path: process.env.OUT + '/referral-noImplant-phone.png' }) }
    await p.context().close() }
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
finally { try { await br.close() } catch (e) { } h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
