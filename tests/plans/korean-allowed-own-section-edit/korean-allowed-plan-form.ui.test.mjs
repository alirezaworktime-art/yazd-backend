// korean-allowed-plan-form.ui.test.mjs (page): td2 #3 All on X «کره‌ای هم مجاز» — plan form option (desktop + phone screenshots), consultant brand tiles, printed sheet (brand table + All on X row), old plan with «ایرانی» prints Italian, surgery day: Korean fixtures blocked without the option, priced Korean with it; td2 #10: the patient file shows «اصلاح جلسه‌ی جراحی» to the surgery login and «ویرایش مشخصات بیمار» to reception. Run: WORKER=<bundle> node korean-allowed-plan-form.ui.test.mjs
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const SHOT = process.env.SHOT_DIR || path.join(os.tmpdir(), 'td2d-shots'); fs.mkdirSync(SHOT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw = 1280, vh = 860) => { const c = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const openPlan = async (p, id) => { await p.evaluate(() => pollQueue(true)); await W(2500); await p.evaluate(() => { showView('queue'); renderQueue() }); await W(400); await p.click(`[data-qopen="${id}"]`); await W(2200) };
/* what the printed sheet says: the surgery brand table rows (q8) and the All on X price lines */
const PRINT = r => { let rows = null; const o = pdfTableBlock; pdfTableBlock = function (t, hd, R) { if (!rows) rows = R.map(x => x.cells[0]); return o.apply(this, arguments) }; try { totalsBlock(r) } finally { pdfTableBlock = o } return { rows, aox: priceLines(r, PLAN_SECTION_BY_ID.aox).map(x => x.t) } };
try {
  const id = await h.add('بیمار برند آل آن ایکس'); await h.plan(id, 'بیمار برند آل آن ایکس');
  for (const [vw, vh, tag] of [[1280, 860, 'desktop'], [390, 844, 'phone']]) {
    const p = await login('consultant', vw, vh); await openPlan(p, id);
    await p.evaluate(() => { planForm.brand = 'ref'; const S = getActiveSections(); S.aox.sel['0:4'] = true; delete S.aox.isel['ko:ok']; rerenderPlanSection('aox'); recalcPlanForm() }); await W(400);
    let v = await p.evaluate(() => ({ chips: [...document.querySelectorAll('[data-sec="aox"] [data-aok]')].map(c => c.textContent + ':' + c.getAttribute('aria-pressed')), tiles: [...document.querySelectorAll('#brandTotals [data-brand]')].map(e => e.dataset.brand), tile: (document.querySelector('#brandTotals .tot small') || {}).textContent, nb: needBrand(planForm), br: brandsFor(getPlanView(planForm, 1)).map(b => b.k).join() }));
    ok(v.chips.join() === 'فقط ایتالیایی:true,کره‌ای هم مجاز:false', tag + ': All on X card has «فقط ایتالیایی» (on by default) / «کره‌ای هم مجاز»', v);
    ok(!v.tiles.length && /ایتالیایی/.test(v.tile) && !v.nb && v.br === 'it', tag + ': without the option only the Italian total, no brand choice', v);
    await p.evaluate(() => { const c = document.querySelector('[data-sec="aox"]'); c.scrollIntoView({ block: 'start' }) }); await W(300);
    await (await p.$('[data-sec="aox"]')).screenshot({ path: path.join(SHOT, `aox-option-${tag}.png`) });
    const box = await p.evaluate(() => { const g = document.querySelector('[data-sec="aox"] .grp.aok'), r = g.getBoundingClientRect(), cs = [...g.querySelectorAll('.chip')].map(c => c.getBoundingClientRect()); return { w: r.width, cw: innerWidth, over: cs.some(c => c.right > innerWidth + 1 || c.left < -1), h: r.height } });
    ok(!box.over && box.w <= box.cw, tag + ': the option row fits the screen', box);
    if (tag === 'desktop') {
      v = await p.evaluate(new Function('return (' + PRINT.toString() + ')(Object.assign({}, planForm, { brand: "ref" }))'));
      ok(v.rows.join() === 'ایتالیایی' && v.aox.some(t => /^پلاس: \u200e?۴ × ۲۱٬۰۰۰٬۰۰۰ = /.test(t)) && !v.aox.some(t => /کره/.test(t)), 'print without the option: Italian name and price only', v);
      v = await p.evaluate(new Function('return (' + PRINT.toString() + ')(Object.assign({}, planForm, { brand: "ir" }))'));
      ok(v.rows.join() === 'ایتالیایی' && !v.aox.some(t => /ایرانی/.test(t)), 'old plan with «ایرانی» on All on X prints Italian', v);
      // the option on
      await p.click('[data-sec="aox"] [data-aok="1"]'); await W(400);
      v = await p.evaluate(() => ({ tiles: [...document.querySelectorAll('#brandTotals [data-brand]')].map(e => e.dataset.brand).join(), nb: needBrand(planForm), it: calcPlanTotals(getPlanView(planForm, 1)).surg.it, ko: calcPlanTotals(getPlanView(planForm, 1)).surg.ko }));
      ok(v.tiles === 'ko,it,ref' && v.nb && v.ko < v.it, 'with the option: Italian and Korean tiles (both prices) + «ارجاع به مشاور»', v);
      await (await p.$('#totalsCard')).screenshot({ path: path.join(SHOT, 'aox-tiles-desktop.png') });
      v = await p.evaluate(new Function('return (' + PRINT.toString() + ')(Object.assign({}, planForm, { brand: "ref" }))'));
      ok(v.rows.join() === 'کره‌ای,ایتالیایی' && v.aox.some(t => /^ایتالیایی پلاس: .*۲۱٬۰۰۰٬۰۰۰/.test(t)) && v.aox.some(t => /^کره‌ای پلاس: .*۱۴٬۵۰۰٬۰۰۰/.test(t)) && v.aox.some(t => /^کره‌ای: /.test(t)), 'print with the option: both brands and both prices', v);
      await p.click('#brandTotals [data-brand="ko"]'); await W(300);
      v = await p.evaluate(new Function('return (' + PRINT.toString() + ')(planForm)'));
      ok(v.aox.some(t => /^کره‌ای پلاس: .*۱۴٬۵۰۰٬۰۰۰ = /.test(t)) && !v.aox.some(t => /ایتالیایی/.test(t)), 'Korean chosen: the All on X row shows the Korean price', v);
      // surgery-day pricing in this page (same functions the surgery day uses): Korean fixtures with the option → Korean price per Plus base
      v = await p.evaluate(() => { const P0 = JSON.stringify(getActiveSections()), rec = Object.assign({}, planForm, { s: getActiveSections(), brand: 'it', pay: planForm.pay }), S = JSON.parse(P0); S.imp.sel = {}; ['UR1', 'UR3', 'UL1', 'UL3'].forEach(k => S.aox.sel[k] = true); /* All on X alone */ const fx = g => Object.fromEntries(['UR1', 'UR3', 'UL1', 'UL3'].map(k => [k, { b: 'x', g, d: '4', l: '10' }]));
        const it = surgActual(rec, [{ s: S, imp: fx('it') }]), ko = surgActual(rec, [{ s: S, imp: fx('ko') }]), none = surgActual(rec, [{ s: S, imp: {} }]); const r2 = Object.assign({}, rec, { brand: 'ko' }), ko2 = surgActual(r2, [{ s: S, imp: {} }]);
        surgeryDay = { rec }; const g = ['it', 'ko', 'ir', 'sw', ''].map(x => isBrandAllowedForAllOnX(x)); delete rec.s.aox.isel['ko:ok']; const g0 = ['it', 'ko', 'ir'].map(x => isBrandAllowedForAllOnX(x)); rec.s.aox.isel['ko:ok'] = true;
        const off = Object.assign({}, rec, { s: JSON.parse(P0) }); delete off.s.aox.isel['ko:ok']; const koOff = surgActual(off, [{ s: S, imp: fx('ko') }]), itOff = surgActual(off, [{ s: S, imp: fx('it') }]); surgeryDay = null;
        return { it, ko, none, ko2, n: countAllOnXPlusBases(S.aox), kp: getKoreanImplantTariff(rec), cb: parseNumber(S.aox.ip.cb), g, g0, koOff, itOff } });
      ok(v.it - v.ko === v.n * (v.cb - v.kp) && v.it === v.none && v.ko === v.ko2, 'surgery day with the option: Korean fixtures → Plus bases at the Korean tariff; no fixture → the plan brand', v);
      ok(v.g.join() === 'true,true,false,false,true' && v.g0.join() === 'true,false,false', 'surgery day: Korean fixture allowed only with the option, Iranian / Swiss never', v);
      ok(v.koOff === v.itOff, 'without the option (old plans) the surgery-day price stays the plan brand\'s', v);
    }
    await p.context().close();
  }
  // ---- #3 chain: surgery day (surgActual, the page) → patient cost → balance → invoice line (server) → rcm1 explanation (the page)
  { const nE = 'بیمار زنجیره آل آن ایکس', E = await h.add(nE); await h.plan(E, nE); await h.confirm(E, nE, 'book');
    { const d = JSON.parse(h.sql(`select data from plans where id='${E}'`)[0].data), nid = String(4000000000 + Math.floor(Math.random() * 5999999999)); d.h.nid = nid; d.h.phone = '0916' + String(1000000 + Math.floor(Math.random() * 8999999)); d.brand = 'it';
      d.s.aox.sel = ['0:4']; d.s.aox.isel = ['ko:ok']; d.s.aox.ip = Object.assign({}, d.s.aox.ip, { cb: '19000000' }); d.s.imp.sel = []; d.s.ext.sel = []; h.sql(`update plans set nid='${nid}', data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${E}'`) }
    const tk = h.tasks(E).find(t => t.kind === 'book'); await h.appt(E, nE, 'surg', h.today(), tk.id);
    await h.must('consultant', 'payAdd', { id: E, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id: E });
    const OLD = A.REC.queueAdd[0].req.id, q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req).split(OLD).join(E).split('رضا آزمایشی').join(nE)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = A.uuid(); q.finish = true; q.brand = 'it';
    const ss = q.session; ss.s.imp.sel = []; ss.s.ext = Object.assign({}, ss.s.ext, { sel: [] }); ss.imp = {}; ss.s.aox = Object.assign({}, ss.s.aox, { sel: ['0:4', 'UR1', 'UR3', 'UL1', 'UL3'], isel: [] });
    ['UR1', 'UR3', 'UL1', 'UL3'].forEach((k, i) => { ss.imp[k] = { b: i < 2 ? 'Dentium' : 'JD', sys: 'x', g: i < 2 ? 'ko' : 'it', d: '4', l: '10', ht: 'cover', hs: '', rs: 'new' } });
    const p = await login('consultant'); const pd = JSON.parse(h.sql(`select data from plans where id='${E}'`)[0].data);
    const pg = await p.evaluate(([id, d, s]) => { const rec = fromDoc(id, d), it = JSON.parse(JSON.stringify(s)); Object.values(it.imp).forEach(m => m.g = 'it'); return { a: surgActual(rec, [s]), aIt: surgActual(rec, [it]), kp: getKoreanImplantTariff(rec), cb: parseNumber(rec.s.aox.ip.cb), n: countAllOnXPlusBases(rec.s.aox), total: Math.round(planTotal ? planTotal(rec) : 0) } }, [E, pd, ss]);
    ok(pg.aIt - pg.a === 2 * (pg.cb - pg.kp) && pg.kp === 14500000 && pg.cb === 19000000, 'surgery day (page): 2 Korean Plus bases at the Korean tariff', pg);
    q.actual = pg.a; q.planned = Number(h.sql(`select total from plans where id='${E}'`)[0].total); const r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'the session recorded with the page\'s amount', r);
    const sgE = JSON.parse(h.sql(`select surg from plans where id='${E}'`)[0].surg), bal = (await h.must('consultant', 'get', { id: E })).bal || {};
    ok(Number(sgE.actual) === pg.a && Number(bal.total) === pg.a, 'patient cost and balance = surgActual', { a: sgE.actual, bal: bal.total, pg: pg.a });
    const S = Object.fromEntries(h.sql('select id, name from fin_svc').map(x => [x.id, x.name])), L = []; for (const v of h.sql(`select lines from fin_inv where plan='${E}' and st='ok'`)) for (const l of JSON.parse(v.lines || '[]')) L.push(Object.assign({}, l, { nm: S[l.svc] || l.name }));
    const inv = L.filter(l => /هزینه جراحی/.test(l.nm)).reduce((a, l) => a + Number(l.qty) * Number(l.price), 0);
    const rc = await p.evaluate(([id, d, sg]) => { const rec = fromDoc(id, d), C = calcSessionCostBySection(rec, sg.sessions), o = calcSectionTotals(rec, PLAN_SECTION_BY_ID.aox), S0 = restorePlanSections(sg.sessions[0].s || {}); S0.aox.ip = { ...rec.s.aox.ip }; const base = calcAllOnXBaseCost(S0.aox) + calcKoreanAllOnXDifference(rec, S0, sg.sessions[0].imp, getEffectiveBrand(rec)), html = buildSurgeryDifferenceHtml({ id, data: d, surg: sg, settle: 'pending', pays: [] }); return { c: C.aox || null, pros: o.pros || 0, flat: o.flat, base, html: html.replace(/<[^>]+>/g, ' ') } }, [E, pd, Object.assign({}, sgE, { diff: sgE.diff || -1 })]);
    ok(rc.base === inv && rc.base === 2 * pg.kp + 2 * pg.cb, 'invoice All on X fixture lines = the Plus bases the patient is charged (surgActual)', { base: rc.base, inv, L: L.map(l => [l.nm, l.qty, l.price]) });
    ok(rc.c && rc.c.done - rc.c.plan === 2 * (pg.kp - pg.cb) && /All on X/.test(rc.html), 'rcm1: reception\'s difference names All on X with the Korean adjustment', rc);
    await p.context().close() }
  // ---- #10: the buttons in the patient file
  const nm = 'بیمار دکمه اصلاح', pid = await h.add(nm); await h.plan(pid, nm); await h.confirm(pid, nm, 'book'); { const d = JSON.parse(h.sql(`select data from plans where id='${pid}'`)[0].data), nid = String(3000000000 + Math.floor(Math.random() * 6999999999)); d.h.nid = nid; d.h.phone = '0915' + String(1000000 + Math.floor(Math.random() * 8999999)); h.sql(`update plans set nid='${nid}', data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${pid}'`) } /* its own national id: no duplicate question */
  const tk = h.tasks(pid).find(t => t.kind === 'book'); await h.appt(pid, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id: pid, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id: pid }); await h.surg(pid, nm); await h.travel(2);
  for (const [role, sel, vw] of [['surgery', '[data-m43bfix]', 1280], ['staff', '[data-td2int]', 1280], ['staff', '[data-td2int]', 390], ['manager', '[data-td2int]', 1280], ['manager', '[data-td2int]', 390]]) {
    const p = await login(role, vw, vw > 500 ? 860 : 844); await p.evaluate(id => openFile(id, ''), pid); await W(2500);
    const v = await p.evaluate(s => { const b = document.querySelector(s); if (!b) return null; const r = b.getBoundingClientRect(); return { t: b.textContent, over: r.right > innerWidth + 1 || r.left < -1 } }, sel);
    ok(v && !v.over, role + ' (' + vw + '): the patient file shows «' + (v && v.t) + '»', v);
    if (role === 'staff') { await p.click(sel); await W(2000); const f = await p.evaluate(() => ({ open: !$('rcSheet').hidden, name: $('rc_name').value, t: $('rcTitle').textContent, lock: ($('rc_ionly') || $('rc_ponly') || {}).disabled }));
      ok(f.open && f.name === nm && f.t === 'ویرایش مشخصات بیمار' && f.lock === false, 'reception sheet opens filled; the treatment type stays editable after the doctor opened the file (owner, td3 #6)', f);
      await (await p.$('#rcSheet .in')).screenshot({ path: path.join(SHOT, `intake-edit-${vw}.png`) });
      if (vw > 500) { const t0 = Number(h.sql(`select total from plans where id='${pid}'`)[0].total); await p.fill('#rc_city', 'اردکان'); await p.evaluate(() => { const c = $('rc_ionly'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); submitReceptionForm($('rcSend')) }); await W(3000); await p.evaluate(() => { const b = document.querySelector('#uxAskOk'); if (b && b.offsetParent) b.click() }); await W(2500);
        const d = JSON.parse(h.sql(`select data from plans where id='${pid}'`)[0].data); ok(d.h.city === 'اردکان' && d.h.name === nm, 'saved from the sheet', d.h);
        const ev = h.sql(`select detail from events where plan='${pid}' and kind='planType'`), t1 = Number(h.sql(`select total from plans where id='${pid}'`)[0].total);
        ok(d.h.iOnly === 1 && d.h.typeBy && ev.length === 1 && /کامل.*فقط پایه ایمپلنت/.test(ev[0].detail) && t1 < t0, 'after surgery the type changes to «فقط پایه ایمپلنت» and the change is in the history', { iOnly: d.h.iOnly, by: d.h.typeBy, ev, t0, t1 }) } }
    if (role === 'manager') { const ph0 = JSON.parse(h.sql(`select data from plans where id='${pid}'`)[0].data).h.phone; await p.click(sel); await W(2000);
      const f = await p.evaluate(() => { const vis = k => { const l = $(k) && $(k).closest('label.f'); return !!(l && !l.hidden && l.offsetParent) }; const sh = $('rcSheet'), r = sh.querySelector('.in').getBoundingClientRect(); return { open: !sh.hidden && sh.getClientRects().length > 0 && r.height > 50, name: $('rc_name').value, t: $('rcTitle').textContent, phone: vis('rc_phone'), nid: vis('rc_nid'), msg: $('rcMsg').textContent, over: r.right > innerWidth + 1 || r.left < -1 } });
      ok(f.open && f.name && f.t === 'ویرایش مشخصات بیمار' && !f.phone && !f.nid && /مدیر/.test(f.msg) && !f.over, 'manager (' + vw + '): the reception sheet opens, without mobile / national id', f);
      await (await p.$('#rcSheet .in')).screenshot({ path: path.join(SHOT, `intake-edit-manager-${vw}.png`) });
      if (vw > 500) { await p.fill('#rc_city', 'میبد'); await p.evaluate(() => { submitReceptionForm($('rcSend')) }); await W(3500);
        const d = JSON.parse(h.sql(`select data from plans where id='${pid}'`)[0].data), sh = await p.evaluate(() => $('rcSheet').hidden); ok(d.h.city === 'میبد' && d.h.phone === ph0 && sh, 'manager: saved from the sheet, mobile kept, sheet closed', { c: d.h.city, kept: d.h.phone === ph0, sh }) } }
    if (role === 'surgery') { await p.click(sel); await W(3000); const f = await p.evaluate(() => ({ surg: !!surgeryDay, ban: ($('m43bBan') || {}).textContent || '' })); ok(f.surg && /توسط پزشک/.test(f.ban), 'surgery login: the session sheet opens for correction', f); await (await p.$('#m43bBan')).screenshot({ path: path.join(SHOT, 'surgfix-banner.png') }) }
    await p.context().close();
  }
  ok(!PE.length, 'no page errors', PE);
  console.log('screenshots: ' + SHOT);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
