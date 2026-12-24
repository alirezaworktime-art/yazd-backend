// lab-cartable-requests.ui.test.mjs: lab cartable requests (owner, 2026-12-13) in the page. Run: WORKER=<bundle> node lab-cartable-requests.ui.test.mjs
import { createRequire } from 'node:module'; import * as A from '../../harness/audit/A.mjs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const raw = async (pw, action, body = {}) => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: pw, ...body }) })).json();
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (pw, vw = 1366) => { const c = await b.newContext({ viewport: { width: vw, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.PE = []; p.on('pageerror', e => p.PE.push(e.message));
  await p.goto(h.url); await p.click('[data-lrole="lab"]'); await p.fill('#lg_pw', pw); await p.click('#lgGo'); await W(3500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { p, c } };
const PL = A.PW.lab, L5 = (op, x) => raw(PL, 'lab5', Object.assign({ op }, x));
try {
  const cl = (await L5('acctSave', { x: { name: 'کلینیک الف', kind: 'clinic', active: '1' } })).id; const cl2 = (await L5('acctSave', { x: { name: 'کلینیک ب', kind: 'clinic', active: '1' } })).id;
  for (const [n, p] of [['دکتر یکم', cl], ['دکتر دوم', cl], ['دکتر سوم', cl2]]) { const r = await L5('acctSave', { x: { name: n, kind: 'doctor', parent: p, active: '1' } }); ok(r.ok, 'setup: doctor ' + n, r) }
  let { p, c } = await login(PL);
  // #5 one search at the top
  ok(await p.evaluate(() => !!document.getElementById('l15gq')), '#5 the search box is at the top of the lab page');
  await p.fill('#l15gq', 'هیچ‌کس'); await p.press('#l15gq', 'Enter'); await W(1200);
  ok(await p.evaluate(() => { const s = document.getElementById('l4sSheet'); return !!s && !s.hidden && document.getElementById('l4q').value === 'هیچ‌کس' }), '#5 Enter opens «جست‌وجوی کار» with the name');
  await p.evaluate(() => { const s = document.getElementById('l4sSheet'); if (s) s.hidden = true });
  // #4 new work: clinic, then its doctors
  await p.evaluate(() => openNewLabOrder()); await W(2500);
  let F = await p.evaluate(() => ({ lbl: (document.getElementById('l5nac').closest('.grp').querySelector(':scope>span') || {}).textContent, cls: [...document.querySelectorAll('#l5nac option')].map(o => o.textContent), doc: document.getElementById('l15doc').disabled, two: (document.querySelector('#l15docG>span') || {}).textContent }));
  ok(F.lbl === '۱. کلینیک' && F.two === '۲. پزشک' && F.cls.includes('کلینیک الف') && F.doc, '#4 box 1 = clinic, box 2 = doctor (closed until a clinic is chosen)', F);
  await p.selectOption('#l5nac', cl); await W(600);
  F = await p.evaluate(() => ({ docs: [...document.querySelectorAll('#l15doc option')].map(o => o.textContent).slice(1), add: !document.getElementById('l15docAdd').hidden }));
  ok(JSON.stringify(F.docs.slice().sort()) === JSON.stringify(['دکتر یکم', 'دکتر دوم'].sort()) && F.add, '#4 only the doctors of «کلینیک الف», with «پزشک تازه»', F);
  await p.selectOption('#l15doc', 'دکتر دوم'); ok(await p.evaluate(() => labOrderDraft.h9.doc) === 'دکتر دوم', '#4 the chosen doctor goes into the work order');
  await p.click('#l15docAdd'); await W(500); await p.fill('#uxAskSh [data-ak="0"]', 'دکتر تازه'); await p.click('#uxAskOk'); await W(2500);
  F = await p.evaluate(() => ({ docs: [...document.querySelectorAll('#l15doc option')].map(o => o.textContent), v: document.getElementById('l15doc').value }));
  const A2 = (await L5('boot', {})); const nd = ((A2.accts || A2.acct || [])).find(a => a.name === 'دکتر تازه');
  ok(F.docs.includes('دکتر تازه') && F.v === 'دکتر تازه' && (!nd || nd.parent === cl), '#4 «پزشک تازه» adds a doctor under the clinic and picks him', { F, nd });
  // #6 «کار نهایی», #8 boxes, #9 split
  F = await p.evaluate(() => ({ fin: (document.getElementById('l4nSheet').innerText || '').includes('کار نهایی'), boxes: [...document.querySelectorAll('#l4nSheet [data-l15drop]')].map(b => b.dataset.kind), split: !!document.getElementById('l15split'), pk: (document.getElementById('m36pk') || { hidden: true }).hidden }));
  ok(F.fin, '#6 «کار نهایی» is an implant option', F); ok(JSON.stringify(F.boxes) === '["ophoto","pphoto","scan","other"]' && F.pk, '#8 one box per kind in the new-work form (the old photo-kind choice hidden)', F); ok(F.split, '#9 «جدا کردن دندان‌ها» in the form', F);
  await p.evaluate(() => { const b = document.querySelector('#l4nSheet [data-l15drop="l4n:scan"]'), dt = new DataTransfer(); dt.items.add(new File(['solid x'], 'u.stl')); dt.items.add(new File(['solid y'], 'l.stl'));
    b.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })); b.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })) }); await W(300);
  F = await p.evaluate(() => ({ c: document.querySelector('[data-l15c="l4n:scan"]').textContent, o: document.querySelector('[data-l15c="l4n:ophoto"]').textContent, lof: labOrderDraftFiles.length }));
  ok(/۲ تازه/.test(F.c) && /بدون فایل/.test(F.o) && F.lof === 0, '#8 dropped files land in their own box with its count (not in the general list)', F);
  await p.evaluate(() => { labOrderDraft.teeth = ['UR6', 'UR5', 'LL6']; labOrderDraft.h9.base = ['UR6', 'UR5', 'LL6'] }); await p.evaluate(() => { readWorkOrderFields = () => { }; applyWorkOrderTeeth = () => { } });
  await p.click('#l15split'); await W(500); await p.click('[data-l15sg="LL6"]'); await p.click('#l15SpOk'); await W(300);
  F = await p.evaluate(() => ({ s: newLabOrder.split, t: document.getElementById('l15splitT').textContent }));
  ok(F.s && F.s.length === 2 && JSON.stringify(F.s[1].teeth) === '["LL6"]' && /گروه ۲: ۱ دندان/.test(F.t), '#9 two groups chosen', F);
  ok(p.PE.length === 0, 'no page errors (new work)', p.PE); await c.close();
  // order sheet: boxes with counts, pontic editor
  const lid = (await raw(PL, 'lab4New', { id: '', name: 'کار برگه', clinic: 'کلینیک نمونه', lid: A.uuid(), sendId: A.uuid(), order: { teeth: ['UR6', 'UR5'] } })).id;
  const fb = await raw(PL, 'labFile', { op: 'begin', lid, kind: 'scan', name: 'a.stl', size: 3, gz: 0, n: 1 }); await raw(PL, 'labFile', { op: 'chunk', fid: fb.id || fb.fid, i: 0, d: 'QUJD' });
  ({ p, c } = await login(PL)); await p.evaluate(id => openLabOrderSheet(id), lid); await W(2500);
  F = await p.evaluate(() => ({ k: [...document.querySelectorAll('#l2In [data-l15drop]')].map(b => b.dataset.kind + ':' + b.querySelector('[data-l15c]').textContent), old: !!document.getElementById('l2fk'), pon: !!document.querySelector('#l2In [data-l15pon]') }));
  ok(F.k.length === 5 && F.k.includes('scan:۱ فایل') && F.k.includes('design:بدون فایل') && !F.old, '#8 order sheet: a box per kind with the count of each', F);
  ok(F.pon, '#7 «پایه و پونتیک» on the order sheet', F);
  await p.click('#l2In [data-l15pon]'); await W(500); await p.click('[data-l15t="UR5"]'); await p.click('[data-l15t="UR4"]'); await p.click('[data-l15t="UR4"]');
  F = await p.evaluate(() => document.getElementById('l15PonS').textContent); ok(/پایه: ۱\s*[،·]\s*پونتیک: ۲/.test(F), '#7 tap: none → پایه → پونتیک', F);
  await p.click('#l15PonOk'); await W(2500); const o = (await raw(PL, 'labOrder', { lid })).order;
  ok(JSON.stringify(o.data.teeth.slice().sort()) === '["UR4","UR5","UR6"]' && JSON.stringify(o.data.pon.slice().sort()) === '["UR4","UR5"]', '#7 saved: 3 teeth, 2 pontics', o.data);
  await p.evaluate(() => { const b = document.querySelector('#l2In [data-l15drop="l2f:design"]'), dt = new DataTransfer(); dt.items.add(new File(['solid x'], 'd.stl')); b.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })) }); await W(4000);
  const fl = (await raw(PL, 'labOrder', { lid })).files || []; ok(fl.some(f => f.name === 'd.stl' && f.kind === 'design'), '#8 a file dropped on «طراحی» is uploaded as a design file', fl.map(f => f.name + ':' + f.kind));
  ok(p.PE.length === 0, 'no page errors (order sheet)', p.PE); await c.close();
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
