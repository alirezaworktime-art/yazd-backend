// step-go-back.ui.test.mjs: «برگشت به مراحل قبلی» in the lab workbench (page). Run: node scripts/run-test.mjs tests/lab/step-go-back/step-go-back.ui.test.mjs   (SHOTS=<folder> keeps the screenshots)
import { createRequire } from 'node:module'; import * as A from '../../harness/audit/A.mjs'; import os from 'node:os'; import path from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const raw = async (pw, action, body = {}) => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: pw, ...body }) })).json();
const P = { R: 'recep-test-11', S: 'scan-test-111', A: 'design-test-1', B: 'make-test-b11', C: 'make-test-c11', D: 'finish-test-1' };
const SH = process.env.SHOTS || os.tmpdir(), shot = (p, n) => p.screenshot({ path: path.join(SH, 'lb1-' + n + '.png') });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (pw, vw = 1400, vh = 900) => { const c = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.PE = []; p.on('pageerror', e => p.PE.push(e.message));
  await p.goto(h.url); await p.click('[data-lrole="lab"]'); await p.fill('#lg_pw', pw); await p.click('#lgGo'); await W(3500); await p.waitForSelector('.m36card', { timeout: 20000 }).catch(() => { }); await W(300); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { p, c } };
const btns = p => p.evaluate(() => [...document.querySelectorAll('.m36card')].map(c => [...c.querySelectorAll('.m36acts .btn')].map(x => x.textContent.trim())));
// layout check of the open window: nothing outside the screen, no overlapping fields, text not cut
const layout = p => p.evaluate(() => { const s = document.querySelector('#lb1Sh .in'), r = s.getBoundingClientRect(), vw = innerWidth, E = [...s.querySelectorAll('h3,.note,label.f,select,textarea,.lb1fx:not([hidden]),.btns .btn')];
  const out = E.filter(e => { const q = e.getBoundingClientRect(); return q.width && (q.left < r.left - 1 || q.right > r.right + 1 || q.right > vw + 1 || q.left < -1) }).map(e => e.id || e.className || e.tagName);
  const F = [...s.querySelectorAll('.fields > *:not([hidden])')].map(e => e.getBoundingClientRect()), ov = F.some((a, i) => F.some((c, j) => j > i && a.bottom > c.top + 1 && c.bottom > a.top + 1 && a.right > c.left + 1 && c.right > a.left + 1));
  const cut = [...s.querySelectorAll('select')].some(e => e.scrollWidth > e.clientWidth + 30);
  return { out, ov, cut, w: Math.round(r.width), vw, scrollX: document.documentElement.scrollWidth > vw + 1 } });
try {
  let D0 = await h.call('lab', 'labDefs', { op: 'get' });
  for (const d of D0.depts.filter(d => d.flags.upload)) await h.must('lab', 'labDefs', { op: 'dept', x: { id: d.id, name: d.name, active: true, sort: d.sort, flags: {} } });
  const mk = (name, pw, lab) => h.must('manager', 'userSave', { u: { name, role: 'lab', pw, lab } });
  await mk('پذیرش آزمایشی', P.R, { depts: [], recep: 1 }); await mk('اسکن آزمایشی', P.S, { depts: [101] }); await mk('طراح آزمایشی', P.A, { depts: [102], designer: 1 });
  await mk('ساخت ب', P.B, { depts: [103] }); await mk('ساخت ج', P.C, { depts: [103] }); await mk('پرداخت آزمایشی', P.D, { depts: [104] });
  D0 = await h.call('lab', 'labDefs', { op: 'get' }); const U = n => D0.staff.find(s => s.name === n).id;
  let r = await raw(P.R, 'lab4New', { id: '', name: 'بیمار نمونه یک', clinic: 'کلینیک نمونه', lid: A.uuid(), sendId: A.uuid(), order: { teeth: ['UR6', 'UR5'], note: 'x' } }); const lid = r.id;
  await raw(P.R, 'labStart', { lid, wt: 101 }); let st = (await raw(P.R, 'labOrder', { lid })).steps;
  await raw(P.S, 'labStep', { lid, sid: st[0].id, op: 'quick' }); await raw(P.A, 'labStep', { lid, sid: st[1].id, op: 'quick', next: U('ساخت ج') }); await raw(P.C, 'labStep', { lid, sid: st[2].id, op: 'accept' });
  // plain employee: no button
  let { p, c } = await login(P.C); let B = await btns(p); ok(B.length === 1 && !B[0].includes('برگشت به مراحل قبلی'), 'the employee holding the work does not see the button', B); await c.close();
  // reception, desktop 1400
  ({ p, c } = await login(P.R)); B = await btns(p);
  ok(B.length === 1 && B[0].includes('برگشت به مراحل قبلی'), 'reception sees «برگشت به مراحل قبلی» on the card in «در دست کارمندان»', B);
  await p.click('.m36card [data-lb1]'); await W(700);
  let S = await p.evaluate(() => ({ t: document.querySelector('#lb1Sh h3').textContent, now: document.querySelector('#lb1Sh .note').textContent, o: [...document.querySelectorAll('#lb1st option')].map(o => o.textContent), u: document.getElementById('lb1u').disabled }));
  ok(/برگشت به مراحل قبلی/.test(S.t) && /«ساخت» در دست ساخت ج/.test(S.now) && S.u, 'window: title, where the work is now, employee waits for the stage', S);
  ok(S.o.length === 4 && /^۱\. اسکن — انجام شد · اسکن آزمایشی$/.test(S.o[1]) && /^۲\. طراحی — انجام شد · طراح آزمایشی$/.test(S.o[2]) && /^۴\. پرداخت — جلوتر$/.test(S.o[3]) && !S.o.some(x => /ساخت|ارسال/.test(x)), 'stage list: done stages with who did them, later stages; not the current one nor «ارسال کار نهایی»', S.o);
  await p.selectOption('#lb1st', st[0].id); await W(200);
  S = await p.evaluate(() => ({ fx: document.getElementById('lb1fx').textContent, cls: document.getElementById('lb1fx').className, u: document.getElementById('lb1u').value, ut: document.getElementById('lb1u').selectedOptions[0].textContent, uo: [...document.querySelectorAll('#lb1u option')].map(o => o.textContent) }));
  ok(/«اسکن»، «طراحی»، «ساخت»، «پرداخت» دوباره در نوبت/.test(S.fx) && /lb1fx-back/.test(S.cls), 'choosing an earlier stage says which stages wait again', S);
  ok(S.u === U('اسکن آزمایشی') && /اسکن آزمایشی · همین دپارتمان/.test(S.ut) && S.uo.length === 7, 'employee list: the person who did it is preselected, same department first, everyone listed', S);
  let L = await layout(p); ok(!L.out.length && !L.ov && !L.cut && !L.scrollX, 'desktop 1400 light: window fits, nothing overlaps or is cut', L); await shot(p, '1400-light');
  await p.evaluate(() => applyTheme('dark')); await W(300); L = await layout(p); ok(!L.out.length && !L.ov, 'desktop 1400 dark: same layout', L);
  const cs = await p.evaluate(() => { const f = getComputedStyle(document.getElementById('lb1fx')), i = getComputedStyle(document.querySelector('#lb1Sh .in')); return { fc: f.color, fb: f.backgroundColor, ib: i.backgroundColor } });
  ok(cs.fc !== cs.fb && cs.fb !== 'rgba(0, 0, 0, 0)' && cs.ib !== 'rgb(255, 255, 255)', 'dark: theme colours (text readable on its box, dark sheet)', cs); await shot(p, '1400-dark');
  await p.selectOption('#lb1st', st[3].id); await W(200); S = await p.evaluate(() => ({ fx: document.getElementById('lb1fx').textContent, cls: document.getElementById('lb1fx').className, u: document.getElementById('lb1u').value }));
  ok(/پرش به جلو/.test(S.fx) && /«ساخت» «رد شد»/.test(S.fx) && /lb1fx-fwd/.test(S.cls) && S.u === U('پرداخت آزمایشی'), 'choosing a later stage says which stages are skipped; the only person of that department is preselected', S); await shot(p, '1400-dark-fwd');
  await p.evaluate(() => applyTheme('light'));
  await p.selectOption('#lb1st', st[0].id); await p.selectOption('#lb1u', ''); await p.click('#lb1Ok'); await W(200);
  S = await p.evaluate(() => document.getElementById('lb1M').textContent); ok(/کارمند را انتخاب کنید/.test(S), 'no employee: clear message, nothing sent', S);
  await p.selectOption('#lb1u', U('اسکن آزمایشی')); await p.fill('#lb1tx', 'اسکن دوباره لازم است'); await p.click('#lb1Ok'); await W(2500);
  st = (await raw(P.R, 'labOrder', { lid })).steps; const o = await raw(P.R, 'labOrder', { lid });
  ok(st[0].st === 'pend' && st[0].asg === U('اسکن آزمایشی') && st[2].st === 'pend' && !st[2].acc_by, 'sent back to «اسکن» and referred to its person', st.map(s => [s.st, s.asg_name]));
  ok(o.order.log.some(g => /^برگشت کار از «ساخت» \(در دست ساخت ج\) به مرحله‌ی «اسکن» — ارجاع به اسکن آزمایشی: اسکن دوباره لازم است$/.test(g.note || '')), 'history line with the reason', o.order.log.slice(-1));
  const card = await p.evaluate(() => [...document.querySelectorAll('.m36card .m36st')].map(s => s.className.replace('m36st m36st-', '') + ':' + s.textContent));
  ok(/^c:۱\. اسکنارجاع به اسکن آزمایشی/.test(card[0]) && /^w:/.test(card[2]), 'card path refreshed: the work is at «اسکن» again', card);
  ok(p.PE.length === 0, 'no page errors (desktop)', p.PE); await c.close();
  // phone 375, light and dark
  ({ p, c } = await login(P.R, 375, 812)); await p.click('.m36card [data-lb1]'); await W(700); await p.selectOption('#lb1st', st[3].id); await W(200);
  L = await layout(p); ok(!L.out.length && !L.ov && !L.cut && !L.scrollX, 'phone 375 light: window fits, nothing overlaps or is cut', L); await shot(p, '375-light');
  await p.evaluate(() => applyTheme('dark')); await W(300); L = await layout(p); ok(!L.out.length && !L.ov && !L.scrollX, 'phone 375 dark: same layout', L); await shot(p, '375-dark');
  await p.click('#lb1No'); await W(200); ok(await p.evaluate(() => document.getElementById('lb1Sh').hidden), '«انصراف» closes without change');
  await p.evaluate(() => document.querySelector('.m36card').scrollIntoView()); await shot(p, '375-dark-card');
  const bw = await p.evaluate(() => { const e = document.querySelector('.m36card [data-lb1]').getBoundingClientRect(); return { r: e.right, l: e.left, vw: innerWidth, h: e.height } });
  ok(bw.l >= 0 && bw.r <= bw.vw && bw.h >= 40, 'phone: the card button fits the screen and is easy to tap', bw);
  ok(p.PE.length === 0, 'no page errors (phone)', p.PE); await c.close();
} catch (e) { console.log('ERR', e && e.stack); bad++ } finally { await b.close(); h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
