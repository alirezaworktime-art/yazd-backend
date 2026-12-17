// t-td2dui (page): td2 #3 All on X «کره‌ای هم مجاز» — plan form option (desktop + phone screenshots), consultant brand tiles, printed sheet (brand table + All on X row), old plan with «ایرانی» prints Italian, surgery day: Korean fixtures blocked without the option, priced Korean with it; td2 #10: the patient file shows «اصلاح جلسه‌ی جراحی» to the surgery login and «ویرایش مشخصات بیمار» to reception. Run: WORKER=<bundle> node t-td2dui.mjs
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const SHOT = process.env.SHOT_DIR || path.join(os.tmpdir(), 'td2d-shots'); fs.mkdirSync(SHOT, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw = 1280, vh = 860) => { const c = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss()); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const openPlan = async (p, id) => { await p.evaluate(() => pollQ(true)); await W(2500); await p.evaluate(() => { show('queue'); renderQ() }); await W(400); await p.click(`[data-qopen="${id}"]`); await W(2200) };
/* what the printed sheet says: the surgery brand table rows (q8) and the All on X price lines */
const PRINT = r => { let rows = null; const o = q8Table; q8Table = function (t, hd, R) { if (!rows) rows = R.map(x => x.cells[0]); return o.apply(this, arguments) }; try { totalsBlock(r) } finally { q8Table = o } return { rows, aox: priceLines(r, SEC.aox).map(x => x.t) } };
try {
  const id = await h.add('بیمار برند آل آن ایکس'); await h.plan(id, 'بیمار برند آل آن ایکس');
  for (const [vw, vh, tag] of [[1280, 860, 'desktop'], [390, 844, 'phone']]) {
    const p = await login('consultant', vw, vh); await openPlan(p, id);
    await p.evaluate(() => { F.brand = 'ref'; const S = AS(); S.aox.sel['0:4'] = true; delete S.aox.isel['ko:ok']; reSec('aox'); recalc() }); await W(400);
    let v = await p.evaluate(() => ({ chips: [...document.querySelectorAll('[data-sec="aox"] [data-aok]')].map(c => c.textContent + ':' + c.getAttribute('aria-pressed')), tiles: [...document.querySelectorAll('#brandTotals [data-brand]')].map(e => e.dataset.brand), tile: (document.querySelector('#brandTotals .tot small') || {}).textContent, nb: needBrand(F), br: brandsFor(PV(F, 1)).map(b => b.k).join() }));
    ok(v.chips.join() === 'فقط ایتالیایی:true,کره‌ای هم مجاز:false', tag + ': All on X card has «فقط ایتالیایی» (on by default) / «کره‌ای هم مجاز»', v);
    ok(!v.tiles.length && /ایتالیایی/.test(v.tile) && !v.nb && v.br === 'it', tag + ': without the option only the Italian total, no brand choice', v);
    await p.evaluate(() => { const c = document.querySelector('[data-sec="aox"]'); c.scrollIntoView({ block: 'start' }) }); await W(300);
    await (await p.$('[data-sec="aox"]')).screenshot({ path: path.join(SHOT, `aox-option-${tag}.png`) });
    const box = await p.evaluate(() => { const g = document.querySelector('[data-sec="aox"] .grp.aok'), r = g.getBoundingClientRect(), cs = [...g.querySelectorAll('.chip')].map(c => c.getBoundingClientRect()); return { w: r.width, cw: innerWidth, over: cs.some(c => c.right > innerWidth + 1 || c.left < -1), h: r.height } });
    ok(!box.over && box.w <= box.cw, tag + ': the option row fits the screen', box);
    if (tag === 'desktop') {
      v = await p.evaluate(new Function('return (' + PRINT.toString() + ')(Object.assign({}, F, { brand: "ref" }))'));
      ok(v.rows.join() === 'ایتالیایی' && v.aox.some(t => /^پلاس: \u200e?۴ × ۲۱٬۰۰۰٬۰۰۰ = /.test(t)) && !v.aox.some(t => /کره/.test(t)), 'print without the option: Italian name and price only', v);
      v = await p.evaluate(new Function('return (' + PRINT.toString() + ')(Object.assign({}, F, { brand: "ir" }))'));
      ok(v.rows.join() === 'ایتالیایی' && !v.aox.some(t => /ایرانی/.test(t)), 'old plan with «ایرانی» on All on X prints Italian', v);
      // the option on
      await p.click('[data-sec="aox"] [data-aok="1"]'); await W(400);
      v = await p.evaluate(() => ({ tiles: [...document.querySelectorAll('#brandTotals [data-brand]')].map(e => e.dataset.brand).join(), nb: needBrand(F), it: totals(PV(F, 1)).surg.it, ko: totals(PV(F, 1)).surg.ko }));
      ok(v.tiles === 'ko,it,ref' && v.nb && v.ko < v.it, 'with the option: Italian and Korean tiles (both prices) + «ارجاع به مشاور»', v);
      await (await p.$('#totalsCard')).screenshot({ path: path.join(SHOT, 'aox-tiles-desktop.png') });
      v = await p.evaluate(new Function('return (' + PRINT.toString() + ')(Object.assign({}, F, { brand: "ref" }))'));
      ok(v.rows.join() === 'کره‌ای,ایتالیایی' && v.aox.some(t => /^ایتالیایی پلاس: .*۲۱٬۰۰۰٬۰۰۰/.test(t)) && v.aox.some(t => /^کره‌ای پلاس: .*۱۴٬۵۰۰٬۰۰۰/.test(t)) && v.aox.some(t => /^کره‌ای: /.test(t)), 'print with the option: both brands and both prices', v);
      await p.click('#brandTotals [data-brand="ko"]'); await W(300);
      v = await p.evaluate(new Function('return (' + PRINT.toString() + ')(F)'));
      ok(v.aox.some(t => /^کره‌ای پلاس: .*۱۴٬۵۰۰٬۰۰۰ = /.test(t)) && !v.aox.some(t => /ایتالیایی/.test(t)), 'Korean chosen: the All on X row shows the Korean price', v);
      // surgery-day pricing in this page (same functions the surgery day uses): Korean fixtures with the option → Korean price per Plus base
      v = await p.evaluate(() => { const P0 = JSON.stringify(AS()), rec = Object.assign({}, F, { s: AS(), brand: 'it', pay: F.pay }), S = JSON.parse(P0); S.imp.sel = {}; ['UR1', 'UR3', 'UL1', 'UL3'].forEach(k => S.aox.sel[k] = true); /* All on X alone */ const fx = g => Object.fromEntries(['UR1', 'UR3', 'UL1', 'UL3'].map(k => [k, { b: 'x', g, d: '4', l: '10' }]));
        const it = surgActual(rec, [{ s: S, imp: fx('it') }]), ko = surgActual(rec, [{ s: S, imp: fx('ko') }]), none = surgActual(rec, [{ s: S, imp: {} }]); const r2 = Object.assign({}, rec, { brand: 'ko' }), ko2 = surgActual(r2, [{ s: S, imp: {} }]);
        SURG = { rec }; const g = ['it', 'ko', 'ir', 'sw', ''].map(x => aoxGOk(x)); delete rec.s.aox.isel['ko:ok']; const g0 = ['it', 'ko', 'ir'].map(x => aoxGOk(x)); rec.s.aox.isel['ko:ok'] = true;
        const off = Object.assign({}, rec, { s: JSON.parse(P0) }); delete off.s.aox.isel['ko:ok']; const koOff = surgActual(off, [{ s: S, imp: fx('ko') }]), itOff = surgActual(off, [{ s: S, imp: fx('it') }]); SURG = null;
        return { it, ko, none, ko2, n: aoxPlusN(S.aox), kp: aoxKoP(rec), cb: num(S.aox.ip.cb), g, g0, koOff, itOff } });
      ok(v.it - v.ko === v.n * (v.cb - v.kp) && v.it === v.none && v.ko === v.ko2, 'surgery day with the option: Korean fixtures → Plus bases at the Korean tariff; no fixture → the plan brand', v);
      ok(v.g.join() === 'true,true,false,false,true' && v.g0.join() === 'true,false,false', 'surgery day: Korean fixture allowed only with the option, Iranian / Swiss never', v);
      ok(v.koOff === v.itOff, 'without the option (old plans) the surgery-day price stays the plan brand\'s', v);
    }
    await p.context().close();
  }
  // ---- #10: the buttons in the patient file
  const nm = 'بیمار دکمه اصلاح', pid = await h.add(nm); await h.plan(pid, nm); await h.confirm(pid, nm, 'book'); { const d = JSON.parse(h.sql(`select data from plans where id='${pid}'`)[0].data), nid = String(3000000000 + Math.floor(Math.random() * 6999999999)); d.h.nid = nid; d.h.phone = '0915' + String(1000000 + Math.floor(Math.random() * 8999999)); h.sql(`update plans set nid='${nid}', data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${pid}'`) } /* its own national id: no duplicate question */
  const tk = h.tasks(pid).find(t => t.kind === 'book'); await h.appt(pid, nm, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id: pid, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id: pid }); await h.surg(pid, nm); await h.travel(2);
  for (const [role, sel, vw] of [['surgery', '[data-m43bfix]', 1280], ['staff', '[data-td2int]', 1280], ['staff', '[data-td2int]', 390]]) {
    const p = await login(role, vw, vw > 500 ? 860 : 844); await p.evaluate(id => openFile(id, ''), pid); await W(2500);
    const v = await p.evaluate(s => { const b = document.querySelector(s); if (!b) return null; const r = b.getBoundingClientRect(); return { t: b.textContent, over: r.right > innerWidth + 1 || r.left < -1 } }, sel);
    ok(v && !v.over, role + ' (' + vw + '): the patient file shows «' + (v && v.t) + '»', v);
    if (role === 'staff') { await p.click(sel); await W(2000); const f = await p.evaluate(() => ({ open: !$('rcSheet').hidden, name: $('rc_name').value, t: $('rcTitle').textContent, lock: ($('rc_ionly') || $('rc_ponly') || {}).disabled }));
      ok(f.open && f.name === nm && f.t === 'ویرایش مشخصات بیمار' && f.lock === true, 'reception sheet opens filled; the treatment type is locked after the doctor opened the file', f);
      await (await p.$('#rcSheet .in')).screenshot({ path: path.join(SHOT, `intake-edit-${vw}.png`) });
      if (vw > 500) { await p.fill('#rc_city', 'اردکان'); await p.evaluate(() => { rcSend($('rcSend')) }); await W(3000); await p.evaluate(() => { const b = document.querySelector('#uxAskOk'); if (b && b.offsetParent) b.click() }); await W(2500);
        const d = JSON.parse(h.sql(`select data from plans where id='${pid}'`)[0].data); ok(d.h.city === 'اردکان' && d.h.name === nm, 'saved from the sheet', d.h) } }
    if (role === 'surgery') { await p.click(sel); await W(3000); const f = await p.evaluate(() => ({ surg: !!SURG, ban: ($('m43bBan') || {}).textContent || '' })); ok(f.surg && /توسط پزشک/.test(f.ban), 'surgery login: the session sheet opens for correction', f); await (await p.$('#m43bBan')).screenshot({ path: path.join(SHOT, 'surgfix-banner.png') }) }
    await p.context().close();
  }
  ok(!PE.length, 'no page errors', PE);
  console.log('screenshots: ' + SHOT);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
