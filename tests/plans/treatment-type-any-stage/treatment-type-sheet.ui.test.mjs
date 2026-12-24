// treatment-type-sheet.ui.test.mjs (UI): reception's «ویرایش مشخصات بیمار» after the waiting stage: the type boxes are open, the note says the cost is redone; ticking «فقط پایه ایمپلنت» and saving lowers the plan total by the prosthesis part (page amounts sent) and the file header balance follows; the manager sets it back; screenshots desktop + phone.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const OUT = process.env.OUT || ''; let s;
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
try {
  const nm = 'بیمار نوع درمان صفحه', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const T0 = total(id);
  for (const [tag, vp] of [['desk', null], ['phone', { width: 390, height: 812 }]]) {
    const ps = await login('staff', vp); await ps.evaluate(id => openPatientInfoEdit(id), id); await W(2500);
    s = await ps.evaluate(() => { const c = $('rc_ionly'), m = $('rcMsg'), l = c && c.closest('label'), r = l && l.getBoundingClientRect();
      return { dis: ['rc_ponly', 'rc_ionly', 'rc_oonly'].map(k => $(k) && $(k).disabled), off: l && l.classList.contains('td2off'), msg: m.textContent, fit: r && r.right <= innerWidth + 1 && r.left >= -1 && document.documentElement.scrollWidth <= innerWidth + 2 } });
    ok(s.dis.every(x => x === false) && !s.off, tag + ': the type boxes are open after the waiting stage', s);
    ok(/از نو حساب می‌شود/.test(s.msg) && s.fit, tag + ': the note says the cost is redone; nothing wider than the screen', s);
    if (OUT) { await ps.evaluate(() => { const c = $('rc_ionly'); if (c) c.scrollIntoView({ block: 'center' }) }); await W(300); await ps.screenshot({ path: OUT + `/type-sheet-${tag}.png` }); }
    if (tag === 'desk') {
      s = await ps.evaluate(id => { $('rc_ionly').checked = true; $('rc_ionly').dispatchEvent(new Event('change', { bubbles: true })); return treatmentTypeAmounts(id) }, id);
      ok(s && s.was && s.was.P > 0 && s.parts && s.parts.P === 0, 'desk: the page prices the prosthesis part before / after', s);
      const P = s.was.P; await ps.click('#rcSend'); await W(3000);
      ok(total(id) === T0 - P && JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data).h.iOnly === 1, 'desk: saved — plan total less the prosthesis part, «فقط پایه» stored', { T0, P, t: total(id) });
      ok(h.sql(`select 1 from events where plan='${id}' and kind='planType'`).length === 1, 'desk: one history line');
      const g = await h.must('staff', 'get', { id }); ok(g.bal && g.bal.total === T0 - P, 'desk: the file balance follows', g.bal); }
    await ps.context().close(); }
  /* the manager sets it back from the same sheet */
  const pm = await login('manager'); await pm.evaluate(id => openPatientInfoEdit(id), id); await W(2500);
  s = await pm.evaluate(id => { $('rc_ionly').checked = false; return treatmentTypeAmounts(id) }, id); await pm.click('#rcSend'); await W(3000);
  ok(s && s.parts.P > 0 && total(id) === T0, 'manager: back to «کامل», the prosthesis part returns', { s, t: total(id), T0 });
  if (OUT) await pm.screenshot({ path: OUT + '/type-sheet-manager.png' }); await pm.context().close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
