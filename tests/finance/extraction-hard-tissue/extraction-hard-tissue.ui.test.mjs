// extraction-hard-tissue.ui.test.mjs (UI): td2 — surgery day: «نسج سخت (کشیدن دندان)» title, a section assistant menu that defaults to the surgeon and no «choose the assistant» stop, the healing count warns while its tariff is empty; manager share table offers a pontic share; screenshots desktop + phone. Run: WORKER=<bundle> node extraction-hard-tissue.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const { markPlanWorks } = await import(new URL('../../harness/mark-plan-works.mjs', import.meta.url).href);
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.h.iOnly = 1; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '' }); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: Number(h.sql(`select total from plans where id='${id}'`)[0].total), by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const OUT = process.env.OUT || ''; let s;
try {
  const g = await pre('بیمار نسج سخت صفحه');
  for (const [tag, vp] of [['desk', null], ['phone', { width: 375, height: 812 }]]) {
    const ps = await login('surgery', vp); await ps.evaluate(() => pollQueue(true)); await W(2000);
    await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), g); await W(3000); await markPlanWorks(ps);
    s = await ps.evaluate(() => { const x = PLAN_SECTIONS.find(v => v.id === 'ext'); const sec = document.querySelector('[data-sec="ext"]'); return { t: x && x.t, open: !!sec, h: sec ? sec.querySelector('h2').textContent.replace(/\s+/g, ' ').trim() : '' } });
    ok(s.t === 'نسج سخت (کشیدن دندان)', tag + ': the extraction section is «نسج سخت (کشیدن دندان)»', s);
    s = await ps.evaluate(() => { const x = PLAN_SECTIONS.find(v => !SURGEON_ONLY_SECTIONS.includes(v.id) && v.kind === 'teeth'); const h = asstSel(x); return { h: h.slice(0, 400), need: /cl15need/.test(h) } });
    ok(/پزشک انجام‌دهنده/.test(s.h) && /\(جراح\)/.test(s.h) && !/دستیار/.test(s.h) && !s.need, tag + ': the card menu «پزشک انجام‌دهنده» starts at the surgeon «(جراح)» and is not marked as missing', s);
    await ps.evaluate(() => document.querySelector('[data-sghl="on"]').click()); /* the staff put the tick on: it is off from the start (owner, 2026-12-27) */
    s = await ps.evaluate(() => { const w = document.querySelector('[data-cntb="hl"]'), m = w && w.querySelector('[data-sgcntn="hl"]'); const r = m ? m.getBoundingClientRect() : null, P = w ? w.getBoundingClientRect() : null;
      return { hl: w && !w.hidden, warn: m ? m.textContent : '', over: r ? (r.right > P.right + 1 || r.left < P.left - 1 || r.width < 120) : null } });
    ok(s.hl && /تعرفه‌ی هیلینگ در تنظیمات خالی است/.test(s.warn) && s.over === false, tag + ': «فقط پایه»: the healing count warns that its tariff is not set, inside its box', s);
    if (OUT) { const el = await ps.$('#sgHlW'); if (el) await ps.evaluate(() => document.getElementById('sgHlW').scrollIntoView({ block: 'center' })); await ps.screenshot({ path: OUT + `/td2b-surg-${tag}.png` }); }
    /* an extraction with nobody named: the save is not stopped for the assistant */
    s = await ps.evaluate(() => { const st = surgeryDay.s.ext; if (Array.isArray(st.sel)) { if (!st.sel.includes('LL6')) st.sel.push('LL6') } else { st.sel = st.sel || {}; st.sel.LL6 = 1 } surgeryDay.sa = {}; surgeryDay.asst = ''; rerenderPlanSection('ext');
      const sec = document.querySelector('[data-sec="ext"]'); const b = sec ? sec.getBoundingClientRect() : null; const hh = sec ? sec.querySelector('h2').getBoundingClientRect() : null;
      $('sg_by').value = 'دکتر آزمون'; surgSave(); return { msg: $('sgMsg').textContent, who: typeof getUnitDoctor === 'function' ? getUnitDoctor('ext', 'LL6') : '', w: b && b.width, hw: hh && hh.width, hs: sec ? sec.querySelector('h2').scrollWidth : 0 } });
    ok(!/دستیار این بخش/.test(s.msg), tag + ': no «پزشک دستیار این بخش‌ها را انتخاب کنید» stop', s);
    ok(s.who === 'دکتر آزمون', tag + ': the unmarked tooth is the surgeon\'s', s);
    ok(s.hs <= s.hw + 2, tag + ': the section title with its menu fits its row', s);
    if (OUT) { await ps.evaluate(() => { try { $('uxAskNo') && $('uxAskNo').click() } catch (e) { } const sec = document.querySelector('[data-sec="ext"]'); if (sec) sec.scrollIntoView({ block: 'start' }) }); await W(400); await ps.screenshot({ path: OUT + `/td2b-ext-${tag}.png` }); }
    await ps.context().close(); }
  /* paper file: the extraction group is «نسج سخت (کشیدن دندان)», chip and header fit on desktop and phone */
  for (const [tag, vp] of [['desk', null], ['phone', { width: 390, height: 740 }]]) {
    const pa = await login('staff', vp); await pa.evaluate(() => openPaperFileEditor()); await W(1800);
    await pa.evaluate(() => { const b = document.querySelector('[data-a6k="extg"]'); if (b) b.click() }); await W(500);
    s = await pa.evaluate(() => { const c = document.querySelector('[data-a6k="extg"]'), g = document.querySelector('[data-a6p="extg"] h3');
      return { chip: c ? c.textContent.trim() : '', h: g ? g.textContent.trim() : '', wide: document.documentElement.scrollWidth <= innerWidth + 2, cw: c ? c.scrollWidth <= c.clientWidth + 2 : null } });
    ok(/نسج سخت \(کشیدن دندان\)/.test(s.chip) && /نسج سخت \(کشیدن دندان\)/.test(s.h) && s.wide && s.cw, tag + ': paper file: «نسج سخت (کشیدن دندان)» chip and group, nothing wider than the screen', s);
    if (OUT) { await pa.evaluate(() => { const g = document.querySelector('[data-a6p="extg"]'); if (g) g.scrollIntoView({ block: 'start' }) }); await W(300); await pa.screenshot({ path: OUT + `/td2b-paper-${tag}.png` }); }
    await pa.context().close(); }
  /* manager: the share table offers a share for the pontic, even if its row is marked as a clinic service */
  const PO = h.sql("select id from fin_svc where name='پوینتیک'")[0].id; h.sql(`update fin_svc set rule='clinic' where id='${PO}'`);
  const pm = await login('manager'); await pm.evaluate(() => document.getElementById('m43Open').click()); await W(2500);
  s = await pm.evaluate(id => { const r = document.querySelector(`#m43Body [data-m43row="${id}"]`); return { row: !!r, inp: !!(r && r.querySelector('[data-m43v]')), txt: r ? r.textContent.replace(/\s+/g, ' ').slice(0, 160) : '' } }, PO);
  ok(s.row && s.inp && !/سهم پزشک ندارد/.test(s.txt), 'manager share table: the pontic row takes a doctor share even when marked as a clinic service', s);
  if (OUT) { await pm.evaluate(id => { const r = document.querySelector(`#m43Body [data-m43row="${id}"]`); if (r) r.scrollIntoView({ block: 'center' }) }, PO); await W(300); await pm.screenshot({ path: OUT + '/td2b-m43-pontic.png' }); }
  await pm.context().close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
