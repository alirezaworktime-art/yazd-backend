// «جدا کردن دندان‌ها» in the page: every tooth by its number, work type and starting department of each group, and the start sheet with a person for every part; the names
// of the staff in the start sheet of an ordinary order. Fake orders only. SHOTS=<folder> keeps screenshots. Run: node scripts/run-test.mjs tests/lab/split-teeth-parts/split-teeth-parts.ui.test.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import * as A from '../../harness/audit/A.mjs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const raw = async (pw, action, body = {}) => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: pw, ...body }) })).json();
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), PL = A.PW.lab;
const login = async vw => { const c = await b.newContext({ viewport: { width: vw, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.PE = []; p.on('pageerror', e => p.PE.push(e.message));
  await p.goto(h.url); await p.click('[data-lrole="lab"]'); await p.fill('#lg_pw', PL); await p.click('#lgGo'); await W(3500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { p, c } };
const shot = async (p, n) => { if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }) };
const wide = p => p.evaluate(() => [...document.querySelectorAll('.sheet:not([hidden]) .in')].some(x => x.scrollWidth > x.clientWidth + 1));
const opts = (p, q) => p.evaluate(q => { const s = document.querySelector(q); return s ? { v: s.value, dis: s.disabled, o: [...s.options].map(o => o.textContent.trim()) } : null }, q);
const newO = async order => (await raw(PL, 'lab4New', { id: '', name: 'کار نمونه', clinic: 'کلینیک نمونه', lid: A.uuid(), sendId: A.uuid(), order })).id;
const steps = async lid => (await raw(PL, 'labOrder', { lid })).steps;
try {
  // ---- no staff yet: the start sheet says where to define them
  const L0 = await newO({ teeth: ['UR6'], for: 'deliv' }); let { p, c } = await login(1366); await p.evaluate(id => openLabOrderStart(id), L0); await p.waitForSelector('#m36asg', { state: 'attached' }); await W(300);
  let F = await p.evaluate(() => document.getElementById('m36asgN').textContent); ok(/هیچ کارمند فعالی نیست/.test(F) && /کارمندان/.test(F), 'no staff: the sheet says where to define them', F); await c.close();
  const mk = (name, pw, lab) => h.must('manager', 'userSave', { u: { name, role: 'lab', pw, lab } });
  await mk('سازنده یک', 'maker-test-41', { depts: [103] }); await mk('سازنده دو', 'maker-test-42', { depts: [103] }); await mk('طراح یک', 'design-tst-41', { depts: [102], designer: 1 }); await mk('اسکن‌کار', 'scans-test-41', { depts: [101] });
  const proc = (await h.must('lab', 'labDefs', { op: 'proc', x: { name: 'کوتاه', steps: [{ d: 103, g: 0 }, { d: 104, g: 0 }, { d: 105, g: 0 }] } })).id, wR = String((await h.must('lab', 'labDefs', { op: 'wt', x: { name: 'رزین نمونه', proc } })).id);
  for (const vw of [1366, 375]) {
    ({ p, c } = await login(vw)); const T = vw + ': ', FOR = vw > 1000 ? 'deliv' : 'abut'; /* the last work type of a purpose is remembered: a fresh purpose for each width */
    // ---- an ordinary order: names before the work type, the chosen one stays, the department first after it
    const L = await newO({ teeth: ['UR6'], for: FOR }); await p.evaluate(() => pollLab(true)); await W(800); await p.evaluate(id => openLabOrderStart(id), L); await p.waitForSelector('#m36asg'); await W(300);
    F = await opts(p, '#m36asg'); ok(F.o.length === 5 && /طراح یک · طراح/.test(F.o[1]) && F.v === '' && (await p.inputValue('#l2wt')) === '', T + 'names of all staff without a work type, designers first', F); await shot(p, vw + '-start-single');
    await p.selectOption('#m36asg', { label: 'سازنده یک' }); await p.selectOption('#l2wt', '101'); await W(200); F = await p.evaluate(() => { const s = document.getElementById('m36asg'); return { t: s.selectedOptions[0].textContent, o: [...s.options].map(o => o.textContent) } });
    ok(F.t === 'سازنده یک' && F.o[0] === 'اسکن‌کار · همین دپارتمان', T + 'the chosen person stays; the people of the department come first', F);
    await p.selectOption('#m36asg', ''); await p.selectOption('#l2wt', wR); await W(200); await p.click('#l2StOk'); await W(400);
    F = await p.evaluate(() => ({ m: document.getElementById('l2StM').textContent, h: document.getElementById('l2StSh').hidden })); ok(!F.h && /به چه کسی می‌دهید/.test(F.m), T + 'several people in the department: a clear message', F);
    await p.selectOption('#m36asg', { label: 'سازنده دو · همین دپارتمان' }); await p.click('#l2StOk'); await W(1500); F = await steps(L); ok(F.length === 3 && F[0].asg_name === 'سازنده دو', T + 'started and referred', F.map(s => [s.dname, s.asg_name]));

    // ---- groups in the new work order
    await p.evaluate(() => openNewLabOrder()); await W(2500);
    await p.evaluate(() => { labWorkflow.defs = null; labOrderDraft.teeth = ['UR6', 'UR5', 'LL6']; labOrderDraft.h9.base = ['UR6', 'UR5', 'LL6']; window.keepFns = [readWorkOrderFields, applyWorkOrderTeeth]; readWorkOrderFields = () => { }; applyWorkOrderTeeth = () => { } });
    await p.click('#l15split'); await p.waitForSelector('[data-split-wt]'); /* the definitions were not loaded yet */
    F = await p.evaluate(() => [...document.querySelectorAll('#l15SpG [data-l15sg]')].map(x => x.querySelector('b').textContent + ':' + x.dataset.group)); ok(F.join() === '۱۵:1,۱۶:1,۳۶:1', T + 'every tooth by its number', F);
    await p.click('[data-l15sg="LL6"]'); await p.selectOption('[data-split-wt="1"]', '101'); await p.selectOption('[data-split-start="1"]', '1'); await p.selectOption('[data-split-wt="2"]', wR);
    F = await p.evaluate(() => ({ g: [...document.querySelectorAll('#l15SpC .splitgroup')].map(x => x.querySelector('.splitnums').textContent + '|' + ((x.querySelector('.splitskip') || {}).textContent || '')), st: [...document.querySelector('[data-split-start="1"]').options].map(o => o.textContent), col: [...document.querySelectorAll('#l15SpG .splittooth')].map(x => getComputedStyle(x).borderTopColor) }));
    ok(F.g[0].startsWith('۱۵۱۶|') && /«اسکن»/.test(F.g[0]) && F.g[1] === '۳۶|', T + 'each group: its teeth and what is passed over', F); ok(F.st.join() === '۱. اسکن,۲. طراحی,۳. ساخت,۴. پرداخت', T + 'the departments of that work type, without the final shipment', F.st); ok(F.col[0] === F.col[1] && F.col[0] !== F.col[2], T + 'one colour per group', F.col);
    ok(!(await wide(p)), T + 'the sheet fits the width'); await shot(p, vw + '-split'); await p.click('#l15SpOk'); await W(200);
    F = await p.evaluate(() => { const body = { order: { teeth: ['UR6', 'UR5', 'LL6', 'LL7'] } }; addLabOrderTeethGroups('lab4New', body); return { s: body.order.split, t: document.getElementById('l15splitT').innerText } });
    ok(F.s.length === 2 && F.s[0].wt === 101 && F.s[0].start === 1 && String(F.s[1].wt) === wR && F.s[0].teeth.includes('LL7'), T + 'sent with the order; a tooth added later goes to the first group', F.s); ok(/گروه ۱: ۲ دندان \(۱۵ ۱۶\) — نوع کار نمونه، از «طراحی»/.test(F.t), T + 'the summary under the button', F.t);
    await shot(p, vw + '-order-form'); await p.click('#l15split'); await p.waitForSelector('[data-split-wt="2"]'); F = [await p.inputValue('[data-split-wt="1"]'), await p.inputValue('[data-split-start="1"]'), await p.inputValue('[data-split-wt="2"]')]; ok(F.join() === '101,1,' + wR, T + 'opened again: the choices are there', F);
    await p.evaluate(() => { document.querySelectorAll('.sheet').forEach(s => { s.hidden = true }) });

    // ---- the start sheet of that order
    const M = await newO({ teeth: ['UR6', 'UR5', 'LL6'], for: 'deliv', split: [{ label: 'گروه ۱', teeth: ['UR6', 'UR5'], wt: 101, start: 1 }, { label: 'گروه ۲', teeth: ['LL6'], wt: Number(wR) }] });
    await p.evaluate(() => pollLab(true)); await W(800); await p.evaluate(id => openLabOrderStart(id), M); await p.waitForSelector('#m36asg', { state: 'attached' }); await W(300);
    F = await p.evaluate(() => ({ on: document.getElementById('l6mpOn').checked, single: ['l2StF', 'm36asgF', 'l2StP'].map(i => document.getElementById(i).hidden), des: document.getElementById('l2des').closest('label').hidden,
      parts: [...document.querySelectorAll('.l6part')].map(x => ({ t: [...x.querySelectorAll('[data-pt][aria-pressed="true"] b')].map(b => b.textContent).join(), wt: x.querySelector('[data-pf="wt"]').value, st: x.querySelector('[data-pf="start"]').value, asg: x.querySelector('[data-pf="asg"]').selectedOptions[0].textContent, skip: (x.querySelector('.splitskip') || {}).textContent || '' })) }));
    ok(F.on && F.single.every(Boolean) && F.des, T + 'with parts the single choices are out of the way', F);
    ok(F.parts.length === 2 && F.parts[0].t === '۱۶,۱۵' && F.parts[0].wt === '101' && F.parts[0].st === '1' && /طراح یک/.test(F.parts[0].asg) && /رد می‌شود.*«اسکن»/.test(F.parts[0].skip) && F.parts[1].wt === wR && F.parts[1].st === '0' && !F.parts[1].skip, T + 'the parts open as chosen in the order; the only person is taken', F.parts);
    ok(!(await wide(p)), T + 'the start sheet fits the width'); await p.evaluate(() => document.querySelector('.l6mp').scrollIntoView()); await shot(p, vw + '-start-parts');
    await p.click('#l2StOk'); await W(300); F = await p.evaluate(() => document.getElementById('l2StM').textContent); ok(/«ساخت» از «گروه ۲» را به چه کسی/.test(F), T + 'the missing person is named with the part', F);
    await p.click('.l6part[data-pi="0"] [data-pt="UR5"]'); await p.click('#l2StOk'); await W(300); F = await p.evaluate(() => document.getElementById('l2StM').textContent); ok(/دندان ۱۵ در هیچ بخشی نیست/.test(F), T + 'a tooth in no part is told, nothing starts', F); ok(!(await steps(M)).length, T + '… and nothing was started');
    await p.click('.l6part[data-pi="0"] [data-pt="UR5"]'); await p.selectOption('.l6part[data-pi="1"] [data-pf="asg"]', { label: 'سازنده یک · همین دپارتمان' }); await p.click('#l2StOk'); await W(2000);
    F = await steps(M); ok(F.length === 8 && F.map(s => s.st).join() === 'skip,pend,pend,pend,pend,pend,pend,pend' && F[1].asg_name === 'طراح یک' && F[5].asg_name === 'سازنده یک', T + 'every part starts at its own department with its own person', F.map(s => [s.part, s.dname, s.st, s.asg_name]));
    ok(p.PE.length === 0, T + 'no page errors', p.PE); await c.close();
  }
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
