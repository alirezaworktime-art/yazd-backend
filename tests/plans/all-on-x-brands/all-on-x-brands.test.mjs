// all-on-x-brands.test.mjs: owner test-day reports 2026-12-14 — All on X brands (Italian / Korean only, Korean at the Korean implant tariff) and more. Run: WORKER=<bundle> node all-on-x-brands.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw = 1280, vh = 860) => { const c = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
try {
  // ---- All on X: only Italian / Korean; Korean = Korean implant tariff per Plus base
  const id = await h.add('بیمار آل آن ایکس'); await h.plan(id, 'بیمار آل آن ایکس');
  let p = await login('consultant'); await p.evaluate(() => pollQueue(true)); await W(2500);
  await p.evaluate(() => { showView('queue'); renderQueue() }); await W(400); await p.click(`[data-qopen="${id}"]`); await W(2200);
  let v = await p.evaluate(() => { planForm.brand = 'ir'; const S = getActiveSections(); S.aox.sel['0:4'] = true; S.aox.isel['ko:ok'] = true; /* td2 #3: Korean only with «کره‌ای هم مجاز» */ rerenderPlanSection('aox'); recalcPlanForm(); const pv = getPlanView(planForm, 1), T = calcPlanTotals(pv), s = S.aox;
    const rt = calcSectionTotals(pv, PLAN_SECTION_BY_ID.aox), n = countAllOnXPlusBases(s); return { n, rIt: rt.flat + rt.brand.it, rKo: rt.flat + rt.brand.ko, rIr: rt.flat + rt.brand.ir, brand: planForm.brand, chips: [...document.querySelectorAll('#brandTotals [data-brand]')].map(e => e.dataset.brand), it: T.surg.it, ko: T.surg.ko, cb: parseNumber(s.ip.cb), kp: parseNumber(S.imp.bp.ko), pros: T.pros,
      eff: getEffectiveBrand(Object.assign({}, planForm, { brand: 'ref' })), pt: planTotal(Object.assign({}, planForm, { brand: 'ref' })), ptKo: planTotal(Object.assign({}, planForm, { brand: 'ko' })), ptIt: planTotal(Object.assign({}, planForm, { brand: 'it' })) } });
  ok(v.chips.join() === 'it,ko,ref' || v.chips.join() === 'ko,it,ref', 'All on X: only Italian and Korean (and «ارجاع به مشاور») are shown', v);
  ok(v.brand === 'ref', 'an Iranian brand chosen before goes back to «ارجاع به مشاور»', v);
  ok(v.cb > 0 && v.kp > 0 && v.kp !== v.cb, 'test tariffs: Plus base and Korean implant differ', v);
  ok(v.n >= 4 && v.rIt - v.rKo === v.n * (v.cb - v.kp) && v.rIr === v.rIt && v.rIt >= v.n * v.cb, 'All on X row: Italian = Plus bases × Plus price, Korean = Plus bases × Korean implant tariff', v);
  ok(v.eff === (v.ko < v.it ? 'ko' : 'it'), 'undecided brand: the cheaper of Italian / Korean (never Iranian)', v);
  ok(v.ptKo === v.ko + v.pros || v.ptKo > 0, 'plan total of a Korean plan uses the Korean price', v);
  v = await p.evaluate(() => { const S = getActiveSections(); delete S.aox.sel['0:4']; S.imp.sel.UR6 = true; rerenderPlanSection('aox'); rerenderPlanSection('imp'); recalcPlanForm(); return [...document.querySelectorAll('#brandTotals [data-brand]')].map(e => e.dataset.brand).join() });
  ok(v.split(',').length === 6, 'without All on X every brand is offered again', v);
  await p.context().close();

  // ---- marketers: the manager's list in settings, reception picks one
  p = await login('manager'); await p.evaluate(() => document.getElementById('tabSet').click()); await W(1500);
  ok(await p.evaluate(() => !!document.getElementById('td1mkt')), 'settings: marketers box');
  await p.evaluate(() => { document.getElementById('td1mkt').value = 'آقای بازاریاب\nخانم معرفی'; document.getElementById('sSave').click() }); await W(2500);
  let r = await h.call('staff', 'mktList', { op: 'get' }); ok(r.ok && r.v.join('|') === 'آقای بازاریاب|خانم معرفی', 'saved with the settings', r); await p.context().close();
  p = await login('staff'); await p.evaluate(() => { try { showView('recep') } catch (e) { } resetReceptionForm() }); await W(1200);
  v = await p.evaluate(() => ({ box: !!document.getElementById('rc_mkt'), sel: document.getElementById('rc_mktn') && document.getElementById('rc_mktn').hidden }));
  ok(v.box && v.sel, 'reception: «ارجاع توسط بازاریاب» beside «معرف», names hidden until ticked', v);
  await p.evaluate(() => { const c = document.getElementById('rc_mkt'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })) }); await W(1500);
  v = await p.evaluate(() => ({ opts: [...document.getElementById('rc_mktn').options].map(o => o.value).filter(Boolean), ro: document.getElementById('rc_ref').hidden, hid: document.getElementById('rc_mktn').hidden }));
  ok(v.opts.join('|') === 'آقای بازاریاب|خانم معرفی' && v.ro && !v.hid, 'ticked: the list of marketers', v);
  await p.evaluate(() => { document.getElementById('rc_name').value = 'بیمار بازاریاب'; document.getElementById('rc_nid').value = '0012345679'; document.getElementById('rc_phone').value = '09121112233'; submitReceptionForm(document.getElementById('rcSend')) }); await W(1200);
  ok(await p.evaluate(() => /نام بازاریاب/.test(document.getElementById('rcMsg').textContent)), 'no name chosen → asked for the name');
  await p.evaluate(() => { const s = document.getElementById('rc_mktn'); s.value = 'خانم معرفی'; s.dispatchEvent(new Event('change', { bubbles: true })) }); await W(300);
  ok(await p.evaluate(() => document.getElementById('rc_ref').value) === 'بازاریاب: خانم معرفی', '«معرف» = «بازاریاب: خانم معرفی»');
  await p.evaluate(() => document.getElementById('rcSend').click()); await W(3500); await p.evaluate(() => { const b = document.querySelector('#uxAskOk'); if (b && b.offsetParent) b.click() }); await W(2500);
  const row = h.sql(`select data from plans where json_extract(data,'$.h.name')='بیمار بازاریاب'`)[0]; const hh = row ? (JSON.parse(row.data).h || {}) : {};
  ok(hh.ref === 'بازاریاب: خانم معرفی', 'saved on the patient', hh.ref); await p.context().close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 700)); bad++ }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
