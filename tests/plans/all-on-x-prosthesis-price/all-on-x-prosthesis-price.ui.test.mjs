// all-on-x-prosthesis-price.ui.test.mjs (page): prosthesis of All on X (classic) = implant crown price × 1.7 × bases (owner, 2026-12-22); saved plans keep their price
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  p.on('dialog', d => d.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const openPlan = async (p, id) => { await p.evaluate(() => pollQueue(true)); await W(2500); await p.evaluate(() => { showView('queue'); renderQueue() }); await W(400); await p.click(`[data-qopen="${id}"]`); await W(2200) };
const chip = (p, k) => p.click(`.chip[data-sid="aox"][data-k="${k}"]`);
const state = p => p.evaluate(() => { const pv = { s: getActiveSections(), brand: 'it', pay: planForm.pay }, t = calcSectionTotals(pv, PLAN_SECTION_BY_ID.aox), i = document.getElementById('pr_aox'); return { price: parseNumber(getActiveSections().aox.price), q: getSectionQuantity(getActiveSections().aox, PLAN_SECTION_BY_ID.aox), pros: t.pros, field: parseNumber(i.value), ro: i.readOnly, calc: document.getElementById('pcalc_aox').textContent, pdf: priceLines(pv, PLAN_SECTION_BY_ID.aox).map(x => x.t).join(' | ') } });
try {
  const nm = 'بیمار پروتز آل آن ایکس', id = await h.add(nm); await h.plan(id, nm); const p = await login('consultant'); await openPlan(p, id);
  // a plan saved with the old price and All on X chosen: nothing changes by opening it or changing the number of bases
  await p.evaluate(() => { const S = getActiveSections(); S.aox.sel = { '0:4': true }; delete S.aox.isel['t:long']; S.aox.price = '19,000,000'; S.crw.price = '11,500,000'; S.crw.sel = {}; S.imp.sel = {}; S.sub.sel = {}; rerenderPlanSection('aox'); recalcPlanForm() });
  let v = await state(p); ok(v.price === 19000000 && v.pros === 4 * 19000000 && v.ro, 'saved plan keeps its price; the field cannot be typed in', v);
  await chip(p, '0:6'); v = await state(p); ok(v.price === 19000000 && v.pros === 6 * 19000000, 'saved plan: another number of bases keeps the saved price', v);
  const kept = await p.evaluate(() => { const d = serializePlanSections(getActiveSections()); return parseNumber(restorePlanSections(JSON.parse(JSON.stringify(d))).aox.price) }); ok(kept === 19000000, 'reopening a saved plan does not touch its price', kept);
  // chosen now: the formula
  await chip(p, '0:6'); await chip(p, '0:6'); v = await state(p); ok(v.price === 19550000 && v.field === 19550000 && v.pros === 117300000 && /۱۱۷٬۳۰۰٬۰۰۰/.test(v.calc) && /۱۹٬۵۵۰٬۰۰۰/.test(v.pdf), 'All on X chosen now: 6 × 11,500,000 × 1.7 = 117,300,000 (form and PDF)', v);
  await chip(p, '1:4'); v = await state(p); ok(v.q === 10 && v.pros === 195500000, 'both jaws: 10 bases', v);
  await p.evaluate(() => { const e = document.createElement('input'); e.dataset.pr = 'crw'; e.value = '12000000'; document.getElementById('viewForm').appendChild(e); e.dispatchEvent(new Event('input', { bubbles: true })); e.remove() });
  v = await state(p); ok(v.price === 20400000 && v.field === 20400000 && v.pros === 204000000, 'crown price of the plan changed: All on X follows', v);
  // the plan saved with this All on X price and opened again
  const reopen = pr => p.evaluate(pr => { const S = getActiveSections(); if (pr) S.aox.price = pr; planForm.s = restorePlanSections(JSON.parse(JSON.stringify(serializePlanSections(S)))); rerenderPlanSection('aox'); recalcPlanForm() }, pr);
  // the crown box emptied key by key: the price from before the edit comes back, never zero, never the price of a half-typed number
  const crown = q => p.evaluate(q => { let e = document.getElementById('axT'); if (!e) { e = document.createElement('input'); e.id = 'axT'; e.dataset.pr = 'crw'; document.getElementById('viewForm').appendChild(e) } if (q === null) { e.remove(); return } if (q === 'focus') { e.value = getActiveSections().crw.price; e.blur(); e.focus(); return } e.value = q; e.dispatchEvent(new Event('input', { bubbles: true })) }, q);
  await reopen('19,000,000'); await crown('focus'); for (const q of ['1200000', '1200', '12', '1', '']) await crown(q);
  v = await state(p); ok(v.price === 19000000 && v.field === 19000000 && v.pros === 190000000, 'crown box emptied: the All on X price stays as before the edit', v);
  await crown('focus'); for (const q of ['7', '', '11500', '12000000']) await crown(q); v = await state(p); ok(v.price === 19000000, 'the same crown price typed again (after another focus): the price stays', v);
  await crown('13000000'); v = await state(p); ok(v.price === 22100000, 'then a different crown price: the formula', v); await crown('');
  await crown(null);
  await chip(p, '0:6'); await chip(p, '1:4'); await chip(p, '0:6'); v = await state(p); ok(v.price === 19000000 && v.pros === 114000000, 'All on X chosen while the plan has no crown price: the price stays, not zero', v);
  await p.evaluate(() => { getActiveSections().crw.price = '11,500,000' }); await reopen('19,000,000');
  // classic → «لانگ» → classic by mistake keeps the price; a real «لانگ» plan (typed totals) turned to classic takes the formula
  await p.click('[data-sec="aox"] [data-aot="long"]'); await p.click('[data-sec="aox"] [data-aot=""]'); v = await state(p); ok(v.price === 19000000, 'classic → long → classic keeps the saved price', v);
  await p.click('[data-sec="aox"] [data-aot="long"]'); await p.evaluate(() => { getActiveSections().aox.ip.lq = '90,000,000' }); await reopen(); await p.click('[data-sec="aox"] [data-aot=""]'); v = await state(p); ok(v.price === 19550000 && v.pros === 117300000, 'a saved «لانگ» plan turned to classic takes the formula', v);
  await reopen('19,000,000'); await p.click('[data-sec="aox"] [data-aot="long"]'); await p.click('[data-sec="aox"] [data-aot=""]'); v = await state(p); ok(v.price === 19000000, 'a classic plan with old «لانگ» totals: an accidental tap keeps the price', v);
  await p.evaluate(() => { const S = getActiveSections(); S.aox.isel['t:long'] = true; S.aox.ip.lq = '90,000,000' }); v = await p.evaluate(() => calcSectionTotals({ s: getActiveSections(), brand: 'it', pay: planForm.pay }, PLAN_SECTION_BY_ID.aox).pros); ok(v === 90000000, '«لانگ» stays the typed total', v);
  // tariffs: new plans, paper files, settings
  v = await p.evaluate(() => { const P0 = settings.prices; settings.prices = Object.assign({}, P0, { crw: { price: '11500000', bp: {} }, aox: { price: '19000000', bp: {} } }); const S = blankSections(), arc = PAPER_TREATMENT_BY_KEY.aox.p({ k: 'aox' }); settings.prices = Object.assign({}, P0, { crw: { price: '', bp: {} }, aox: { price: '19000000', bp: {} } }); const S2 = blankSections(); settings.prices = Object.assign({}, P0, { crw: { price: '11500000', bp: {} } }); renderPriceSettings(); const f = document.getElementById('set_aox_pros'), shown = parseNumber(f.value), c = document.querySelector('#set_prices [data-tp="crw"]'); c.value = '10000000'; c.dispatchEvent(new Event('input', { bubbles: true })); const live = parseNumber(f.value); c.value = ''; c.dispatchEvent(new Event('input', { bubbles: true })); const none = parseNumber(f.value), saved = 'aox' in readPriceSettings(); settings.prices = P0; return { none, a: parseNumber(S.aox.price), arc, fb: parseNumber(S2.aox.price), shown, live, saved, ro: f.readOnly } });
  ok(v.a === 19550000 && v.arc === 19550000, 'new plan and paper file take crown × 1.7, not the old fixed tariff', v);
  ok(v.fb === 19000000, 'no crown tariff: the old All on X tariff, never zero', v);
  ok(v.shown === 19550000 && v.live === 17000000 && v.none === 19000000 && v.ro && !v.saved, 'settings show the calculated price, live, not typed', v);
} catch (e) { ok(false, 'run', e.stack) }
ok(!PE.length, 'no page error', PE);
await b.close(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); await h.stop?.(); process.exit(bad ? 1 : 0);
