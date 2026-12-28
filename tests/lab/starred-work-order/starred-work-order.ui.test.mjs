// starred-work-order.ui.test.mjs: the starred box of the lab's own new work in the page. Run: WORKER=<bundle> node starred-work-order.ui.test.mjs
import { createRequire } from 'node:module'; import * as A from '../../harness/audit/A.mjs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  await h.add('بیمار پرونده‌دار');
  for (const vw of [1366, 390]) {
    const c = await b.newContext({ viewport: { width: vw, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message));
    await p.goto(h.url); await p.click('[data-lrole="lab"]'); await p.fill('#lg_pw', A.PW.lab); await p.click('#lgGo'); await W(3500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
    const st = () => p.evaluate(() => { const q = s => document.querySelector('#l4nSheet ' + s), w = q('[data-l8g="work"]'), i = q('[data-l8g="ic"]'); return { open: !document.getElementById('l4nSheet').hidden, stars: document.querySelectorAll('#l4nSheet .l8req').length, groups: w ? [...w.querySelectorAll('.h9sec')].map(s => s.querySelectorAll('[data-h9o]').length) : null, wm: !!w && w.classList.contains('l8miss'), im: !!i && i.classList.contains('l8miss'), msg: document.getElementById('l4nMsg').textContent, over: document.documentElement.scrollWidth > innerWidth || w && w.scrollWidth > w.clientWidth + 1 } });
    const pick = async (g, v) => { await p.click(`#l4nSheet [data-h9o="${g}"][data-v="${v}"]`); await W(300) }, save = async () => { await p.click('#l4nSave'); await W(700) };
    await p.evaluate(() => openNewLabOrder()); await W(2500); let s = await st();
    ok(s.stars === 2 && JSON.stringify(s.groups) === '[3,6]', vw + ': one starred box with the two groups apart, and the starred material', s); ok(!s.over, vw + ': nothing runs out of the page', s);
    await p.fill('#l4pq', 'پرونده‌دار'); await W(1500); await p.click('[data-l4pick="0"]'); await W(500);
    await p.click('#l4nSheet [data-h9t="base"][data-k="UR6"]'); await W(300);
    await save(); s = await st(); ok(s.open && s.wm && !s.im && /روکش دندانی/.test(s.msg), vw + ': nothing chosen: not saved, the box is marked', s);
    if (vw > 1000 && process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    await pick('imp', 'pmma'); await save(); s = await st(); ok(s.open && !s.wm && s.im && /مونولیتیک/.test(s.msg), vw + ': implant without the material: not saved, the material is marked', s);
    await pick('imat', 'پرسلن'); await p.click('#l4nSheet .l4stage [data-lofor="tryin"]'); await save(); await W(3500); s = await st(); ok(!s.open, vw + ': with the material it is saved', s);
    const d = h.sql('select data from labs order by created desc limit 1').map(x => JSON.parse(x.data))[0]; ok(d && d.implant === 'pmma' && d.cmat[0] === 'پرسلن', vw + ': the choices are in the order', d);
    await p.evaluate(() => openNewLabOrder()); await W(1500); await p.click('#l4nSheet [data-l4m="ext"]'); await W(500); s = await st(); ok(s.stars === 0 && JSON.stringify(s.groups) === '[3,6]', vw + ': another clinic\'s patient: no star', s);
    await c.close();
  }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
