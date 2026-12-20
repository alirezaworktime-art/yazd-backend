// reimplant-half-tariff.ui.test.mjs (UI): surgery day with a re-implant — the GBR totals ask «کاشت مجدد» (default all when every implant is a re-implant), the session carries rh, and the patient's surgery cost takes half the tariff of those GBR units and of the tooth's extraction / alveoloplasty / sinus, as the invoice; screenshots desktop + phone.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const OUT = process.env.OUT || ''; let s;
try {
  const nm = 'بیمار کاشت مجدد صفحه', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  { const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
    await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); }
  for (const [tag, vp] of [['desk', null], ['phone', { width: 390, height: 844 }]]) {
    const p = await login('surgery', vp); await p.evaluate(() => pollQ(true)); await W(2000); await p.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), id); await W(3000);
    /* UR6 a re-implant, LR6 new: the question shows, nothing typed = 0 */
    s = await p.evaluate(() => { const S = SURG.s; S.imp.sel = { UR6: true, LR6: true }; const m = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: 'heal', hs: '' }; SURG.imp.UR6 = Object.assign({}, m, { rs: 'redo', ri: 1, rp: 0 }); SURG.imp.LR6 = Object.assign({}, m, { rs: 'new' });
      SURG.openSecs = new Set(['gbr']); applyGbrTotals(S.gbr, normalizeGbrTotals({ n: 3, s: 1, by: {}, sby: {} }, td2Sur())); renderSurg(); const row = document.querySelector('[data-sec="gbr"] [data-td2k="r"]');
      return { row: !!row, v: row ? row.querySelector('b.n').textContent : '' } });
    ok(s.row && s.v === '۰', tag + ': GBR totals ask «کاشت مجدد», 0 when another implant is new', s);
    await p.evaluate(() => { const b = document.querySelector('[data-td2="r||1"]'); b.click(); document.querySelector('[data-td2="r||1"]').click() }); await W(300);
    s = await p.evaluate(() => { const row = document.querySelector('[data-sec="gbr"] [data-td2k="r"]'); row.scrollIntoView({ block: 'center' }); const r = row.getBoundingClientRect(); return { v: row.querySelector('b.n').textContent, r: td2Gt(SURG.s.gbr).r, fit: r.right <= innerWidth + 1 && r.left >= -1 && document.documentElement.scrollWidth <= innerWidth + 2 } });
    ok(s.v === '۲' && s.r === 2 && s.fit, tag + ': + twice → 2 units for the re-implant, inside the screen', s);
    if (OUT) { await W(300); await p.screenshot({ path: OUT + `/reimplant-gbr-${tag}.png` }); }
    if (tag === 'desk') {
      /* the patient's cost: rh session vs the same without rh (the old rule) */
      s = await p.evaluate(() => { const S = SURG.s, P = SURG.rec.s; S.ext.sel = { UR6: true }; S.alv.sel = { q1: true }; S.sin.isel = { 'o:راست': true };
        const ss = { s: secDoc(S), imp: { UR6: SURG.imp.UR6, LR6: SURG.imp.LR6 } }, a = surgActual(SURG.rec, [Object.assign({ rh: 1 }, ss)]), b = surgActual(SURG.rec, [ss]);
        const n = v => num(v), exp = 0.5 * (2 * n(P.gbr.price) + n(P.ext.price) + n(P.alv.price) + n((P.sin.ip || {}).o)); return { d: b - a, exp: Math.round(exp), g: n(P.gbr.price) } });
      ok(s.d === s.exp && s.exp > 0, 'desk: patient cost: half of 2 GBR + the tooth\'s extraction + its quadrant\'s alveoloplasty + its sinus', s);
      /* every implant a re-implant: all GBR units by default; the saved session carries rh and r */
      s = await p.evaluate(() => { SURG.imp.LR6.rs = 'redo'; const S = SURG.s; S.gbr.gt = { n: 3, s: 1, by: S.gbr.gt.by, sby: S.gbr.gt.sby }; reSec('gbr'); const v = document.querySelector('[data-sec="gbr"] [data-td2k="r"] b.n').textContent;
        const g = normalizeGbrTotals(S.gbr.gt, td2Sur(), true); return { v, r: g.r } });
      ok(s.v === '۴' && s.r === 4, 'desk: every implant a re-implant → all 4 GBR units by default', s);
    }
    await p.context().close(); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
