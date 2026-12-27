// order-stage-page.ui.test.mjs: the order page of the lab: work panel, path of stages, buttons that change the path. Run: node scripts/run-test.mjs tests/lab/order-stage-changes/order-stage-page.ui.test.mjs   (SHOTS=<folder> keeps the screenshots)
import { createRequire } from 'node:module'; import * as A from '../../harness/audit/A.mjs'; import os from 'node:os'; import path from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const raw = async (pw, action, body = {}) => (await fetch(h.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: pw, ...body }) })).json();
const P = { R: 'recep-test-11', S: 'scan-test-111', A: 'design-test-1', B: 'make-test-b11', C: 'make-test-c11', D: 'finish-test-1', X: 'super-test-11' };
const SH = process.env.SHOTS || os.tmpdir(), shot = (p, n) => p.screenshot({ path: path.join(SH, 'order-page-' + n + '.png') });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (pw, vw = 1366, role = 'lab', vh = 900) => { const c = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.PE = []; p.on('pageerror', e => p.PE.push(e.message));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', pw); await p.click('#lgGo'); await W(3500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { p, c } };
const open = async (p, lid) => { await p.evaluate(l => openLabOrderSheet(l), lid); await p.waitForSelector('#l2In .lsf-steps', { timeout: 15000 }); await W(500) };
// what the section shows
const view = p => p.evaluate(() => { const q = s => [...document.querySelectorAll('#l2In ' + s)], t = e => e.textContent.trim().replace(/\s+/g, ' ');
  return { heads: q('.lsf-t').map(t), stage: q('.lsf-stage b').map(t)[0] || '', emp: (document.getElementById('labStageEmployee') || {}).value, day: (document.getElementById('labStageDay') || {}).value, teeth: q('.lsf-tag').map(e => t(e).replace('×', '')),
    btns: q('.lsf-btns .btn').map(e => t(e) + (e.disabled ? '-' : '')), pills: q('.lsf-pills .btn').map(e => t(e) + (e.disabled ? '-' : '')), hint: q('.lsf-hint').map(t)[0] || '', path: q('.lsf-steps li').map(e => t(e.querySelector('span span') || e.querySelector('button span') || e) + ':' + e.className.replace(/lsf-/g, '')), more: q('.lsf-more').map(e => e.open)[0], tap: q('button.lsf-s').length } });
// nothing outside the window, nothing over something else
const layout = p => p.evaluate(() => { const s = document.querySelector('#l2Sheet .in'), r = s.getBoundingClientRect(), E = [...document.querySelectorAll('#l2In .lsf-t,#l2In .lsf-panel,#l2In .lsf-f,#l2In .lsf-btns .btn,#l2In .lsf-pills .btn,#l2In .lsf-steps,#l2In .lsf-more')];
  const out = E.filter(e => { const q = e.getBoundingClientRect(); return q.width && (q.left < r.left - 1 || q.right > r.right + 1) }).map(e => e.className), cross = L => L.some((a, i) => L.some((c, j) => j > i && a.bottom > c.top + 1 && c.bottom > a.top + 1 && a.right > c.left + 1 && c.right > a.left + 1));
  const R = s => [...document.querySelectorAll('#l2In ' + s)].map(e => e.getBoundingClientRect()).filter(q => q.width), cut = [...document.querySelectorAll('#l2In .lsf .btn')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent);
  const wide = [...s.querySelectorAll('*')].filter(e => { const q = e.getBoundingClientRect(); return q.width && !e.closest('.lsf-steps, .ftsc') && (q.left < r.left - 1 || q.right > r.right + 1) }).slice(0, 6).map(e => e.tagName + '.' + (e.getAttribute('class') || '') + ' ' + Math.round(e.getBoundingClientRect().left) + '..' + Math.round(e.getBoundingClientRect().right)), z = [s.scrollWidth, s.clientWidth, document.documentElement.scrollWidth, innerWidth];
  const line = [...document.querySelectorAll('#l2In .lsf-steps')].filter(e => { const c = e.querySelector('.lsf-s i').getBoundingClientRect(); return e.querySelector('li+li') && document.elementFromPoint(c.left + c.width / 4, c.top + c.height / 2) && getComputedStyle(e.querySelector('.lsf-s i')).zIndex <= getComputedStyle(e.querySelector('li+li'), '::before').zIndex }).length;
  return { wide, z, line, out, over: ['.lsf-f', '.lsf-btns .btn', '.lsf-pills .btn', '.lsf-steps li'].filter(s => cross(R(s))), cut, side: s.scrollWidth > s.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1 } });
const fits = L => !L.out.length && !L.over.length && !L.cut.length && !L.side && !L.line;
const pick = async (p, sid) => { await p.click(`#l2In .lsf-s[data-sid="${sid}"]`); await W(150) }, yes = async p => { await W(300); await p.click('#uxAskOk'); await W(2000) };
try {
  let D0 = await h.call('lab', 'labDefs', { op: 'get' });
  for (const d of D0.depts.filter(d => d.flags.upload)) await h.must('lab', 'labDefs', { op: 'dept', x: { id: d.id, name: d.name, active: true, sort: d.sort, flags: {} } });
  const mk = (name, pw, lab) => h.must('manager', 'userSave', { u: { name, role: 'lab', pw, lab } });
  await mk('پذیرش آزمایشی', P.R, { depts: [], recep: 1 }); await mk('اسکن آزمایشی', P.S, { depts: [101] }); await mk('طراح آزمایشی', P.A, { depts: [102], designer: 1 });
  await mk('ساخت ب', P.B, { depts: [103] }); await mk('ساخت ج', P.C, { depts: [103] }); await mk('پرداخت آزمایشی', P.D, { depts: [104] }); await mk('سرپرست آزمایشی', P.X, { depts: [], sup: 1 });
  D0 = await h.call('lab', 'labDefs', { op: 'get' }); const U = n => D0.staff.find(s => s.name === n).id;
  const mkOrder = async (name, start) => { const r = await raw(P.R, 'lab4New', { id: '', name, clinic: 'کلینیک نمونه', lid: A.uuid(), sendId: A.uuid(), order: { teeth: ['UR6', 'UR5', 'UR4'], shade: 'A2', note: 'x' } }); await raw(P.R, 'labStart', Object.assign({ lid: r.id }, start)); return r.id };
  const S = async lid => (await raw(P.R, 'labOrder', { lid })).steps, lid = await mkOrder('بیمار نمونه یک', { wt: 101 }); let st = await S(lid);
  await raw(P.S, 'labStep', { lid, sid: st[0].id, op: 'quick' }); await raw(P.A, 'labStep', { lid, sid: st[1].id, op: 'quick' });
  // ---- reception
  let { p, c } = await login(P.R); await open(p, lid); let v = await view(p);
  ok(v.heads.join('|') === 'جهت تکمیل این مرحله از این بخش اقدام کنید|مراحل سفارش طبق پروسه کاری' && v.stage === 'ساخت' && v.emp === '' && /^۱۴۰\d\/\d\d\/\d\d$/.test(v.day.replace(/[۰-۹]/g, x => '۰۱۲۳۴۵۶۷۸۹'.indexOf(x)).replace(/^1/, '۱').replace(/^۱4/, '۱۴').replace(/^۱۴0/, '۱۴۰')) && v.teeth.join() === '۱۴,۱۵,۱۶', 'the panel is about the current stage: employee to choose, today, all teeth', v);
  ok(v.path[0] === 'اسکن:done' && v.path[1] === 'طراحی:done' && v.path[2] === 'ساخت:cur on' && v.path[3] === 'پرداخت:' && v.path.length === 5, 'path: finished, current and coming stages', v.path);
  ok(v.btns.join() === 'تکمیل-,ثبت یادداشت,پذیرش' || v.btns.join() === 'تکمیل-,پذیرش', 'reception: no «تکمیل همه مراحل» (supervisor only)', v.btns);
  ok(v.pills.join() === 'اضافه کردن مرحله,رفتن به مرحله,حذف کردن مرحله,موازی کردن مرحله-,ارسال برای تست', 'the buttons that change the path; the stage after a finished one cannot be parallel', v.pills);
  ok(v.more === false && await p.evaluate(() => document.querySelectorAll('#l2In .lsf-more table.l2st tbody tr').length === 5 && !document.querySelector('#l2In .lsf-pills2')), 'the table of the stages is there, closed; reception has no cancel buttons');
  const rtl = await p.evaluate(() => { const x = [...document.querySelectorAll('#l2In .lsf-s i')].map(e => e.getBoundingClientRect().left); return x.every((a, i) => !i || a < x[i - 1]) }); ok(rtl, 'the path goes from right to left');
  let L = await layout(p); ok(fits(L), 'desktop: everything fits', L);
  await p.selectOption('#labStageEmployee', U('ساخت ب')); await W(2500); st = await S(lid); v = await view(p); ok(st[2].asg === U('ساخت ب') && /منتظر پذیرش ساخت ب/.test(v.hint) && v.btns.includes('پذیرش-'), 'choosing an employee refers the stage to him; reception does not start it for him', { a: st[2].asg_name, v });
  // add, parallel, undo, delete
  await pick(p, st[3].id); v = await view(p); ok(v.stage === 'پرداخت' && v.path[3] === 'پرداخت:on' && v.pills.includes('موازی کردن مرحله'), 'tapping a circle moves the panel to that stage', v);
  await p.click('[data-lsf="par"]'); await yes(p); st = await S(lid); v = await view(p); ok(st[2].grp > 0 && st[2].grp === st[3].grp && v.path[2] === 'ساخت:cur par' && v.path[3] === 'پرداخت:cur par on' && v.pills.includes('لغو موازی بودن مرحله'), 'parallel with the stage before it: blue ring on both, undo offered', v);
  await p.click('[data-lsf="add"]'); await W(500); let F = await p.evaluate(() => ({ at: [...document.querySelectorAll('#labStageAddAt option')].map(o => o.textContent), v: document.getElementById('labStageAddAt').selectedOptions[0].textContent, d: [...document.querySelectorAll('#labStageAddDept option')].map(o => o.textContent) }));
  ok(F.at.join('|') === 'پیش از ۳. ساخت|بعد از ۲. طراحی|بعد از ۳. ساخت و ۴. پرداخت' && /پرداخت$/.test(F.v) && !F.d.some(x => /ارسال کار نهایی/.test(x)), 'places for a new stage: only where nothing is finished behind; parallel stages are one place', F);
  await p.click('#labStageAddOk'); ok(/دپارتمان/.test(await p.evaluate(() => document.getElementById('labStageAddM').textContent)), 'the department is asked for'); await shot(p, 'add-window');
  await p.evaluate(() => { const s = document.getElementById('labStageAddDept'); s.value = '101'; s.dispatchEvent(new Event('change', { bubbles: true })) }); await p.click('#labStageAddOk'); await W(2200); st = await S(lid); v = await view(p);
  ok(st.length === 6 && st[4].dname === 'اسکن' && v.path[4] === 'اسکن:on' && v.stage === 'اسکن', 'the new stage is in the path and chosen', { v, s: st.map(s => s.dname) }); await shot(p, 'desktop-light');
  await p.click('[data-lsf="del"]'); await W(300); ok(/«اسکن»/.test(await p.evaluate(() => document.getElementById('uxAskSh').textContent)), 'deleting asks first'); await yes(p); st = await S(lid); v = await view(p); ok(st.length === 5 && /cur.* on$/.test(v.path[2]), 'deleted; the panel is back at the current stage', v);
  await pick(p, st[3].id); await p.click('[data-lsf="par"]'); await yes(p); st = await S(lid); ok(st.every(s => !s.grp), 'parallel undone', st.map(s => s.grp));
  // go to a stage
  await pick(p, st[0].id); v = await view(p); ok(v.pills.includes('حذف کردن مرحله-') && !v.btns.includes('پذیرش'), 'a finished stage: no start, no delete', v); await p.click('#l2In .lsf-pills [data-lb1]'); await W(700);
  ok(await p.evaluate(s => document.getElementById('lb1st').value === s && !document.getElementById('lb1u').disabled, st[0].id), '«رفتن به مرحله» opens with the chosen stage'); await p.click('#lb1No');
  await p.click('#l2In .lsf-pills [data-l6a="test"]'); await W(500); ok(await p.evaluate(() => !document.getElementById('l6TestSh').hidden), '«ارسال برای تست» opens the test window'); await p.click('#l6tX');
  ok(!p.PE.length, 'no page errors (reception)', p.PE); await c.close();
  // ---- supervisor: start for the employee, a part of the teeth, then the rest
  ({ p, c } = await login(P.X)); await open(p, lid); v = await view(p); ok(v.btns.join() === 'تکمیل-,تکمیل همه مراحل,ثبت یادداشت,پذیرش', 'supervisor: the four buttons', v.btns);
  await p.click('.lsf-btns [data-m36="accfor"]'); await W(2200); st = await S(lid); v = await view(p); ok(st[2].st === 'acc' && st[2].acc_by === U('ساخت ب') && v.btns[0] === 'تکمیل' && /در دست ساخت ب/.test(v.hint), 'started for the chosen employee', v);
  await p.click('.lsf-tag [data-k="UR4"]'); await p.click('.lsf-tag [data-k="UR5"]'); v = await view(p); ok(v.teeth.join() === '۱۶', 'teeth can be taken off', v.teeth);
  await p.click('.lsf-plus'); await p.click('.lsf-menu [data-k="UR5"]'); v = await view(p); ok(v.teeth.join() === '۱۵,۱۶', 'and put back from the list', v.teeth); await p.click('.lsf-stage');
  await p.click('.lsf-btns [data-m36="done"]'); await W(600); ok(/۲ از ۳ دندان/.test(await p.evaluate(() => document.getElementById('m36DoneSh').textContent)), 'fewer teeth: the window says the stage is not finished yet'); await p.click('#m36DoneOk'); await W(2200);
  st = await S(lid); v = await view(p); ok(st[2].st === 'acc' && Number(st[2].dc) === 2 && v.teeth.length === 1 && /انجام‌شده: ۲ از ۳/.test(v.hint), 'progress recorded, one tooth left', { dc: st[2].dc, v });
  await p.fill('#labStageDay', '۱۴۰۰/۰۱/۰۱'); await p.press('#labStageDay', 'Escape'); await p.click('.lsf-btns [data-m36="done"]'); await W(400); ok(await p.evaluate(() => { const s = document.getElementById('m36DoneSh'); return !s || s.hidden }), 'a day before the start is refused with a message');
  await p.evaluate(() => { labStageChoice.day = ''; redrawLabStageFlow() }); await p.click('.lsf-btns [data-m36="done"]'); await W(600); await p.click('#m36DoneOk'); await W(2500); st = await S(lid); v = await view(p); ok(st[2].st === 'done' && v.stage === 'پرداخت', 'finished: the panel goes on to the next stage', v);
  await p.click('.lsf-btns [data-l2step="note"]'); await W(400); await p.fill('#uxAskSh textarea', 'یادداشت آزمایشی'); await p.click('#uxAskOk'); await W(1500); st = await S(lid); ok(st[3].note === 'یادداشت آزمایشی', 'stage note', st[3].note);
  await p.evaluate(() => applyTheme('dark')); await W(300); L = await layout(p); ok(fits(L), 'dark: same layout', L); await shot(p, 'desktop-dark'); await p.evaluate(() => applyTheme('light'));
  ok(!p.PE.length, 'no page errors (supervisor)', p.PE); await c.close();
  // ---- a plain employee
  ({ p, c } = await login(P.D, 390, 'lab', 844)); await open(p, lid); v = await view(p); ok(v.stage === 'پرداخت' && v.btns.join() === 'تکمیل-,ثبت یادداشت,پذیرش,برگشت به پذیرش' && !v.pills.length && v.emp === undefined, 'employee: his stage only, no button that changes the path', v);
  L = await layout(p); ok(fits(L), 'phone, employee: everything fits', L); await shot(p, 'phone-employee');
  await pick(p, st[2].id); v = await view(p); ok(/به شما ارجاع نشده/.test(v.hint) && !v.btns.length, 'another stage: no buttons', v); await pick(p, st[3].id); await p.click('.lsf-btns [data-m36="acc"]'); await W(2200); st = await S(lid); v = await view(p); ok(st[3].st === 'acc' && v.btns[0] === 'تکمیل', 'he starts it from the panel', v);
  ok(!p.PE.length, 'no page errors (employee)', p.PE); await c.close();
  // ---- a clinic role: the path only
  ({ p, c } = await login(A.PW.manager, 1366, 'manager')); await open(p, lid); v = await view(p); ok(v.heads.length === 1 && v.path.length === 5 && !v.tap && !v.btns.length && !v.pills.length, 'clinic: the path only, nothing to press', v); ok(!p.PE.length, 'no page errors (clinic)', p.PE); await c.close();
  // ---- parts and a long path, on the phone
  const lp = await mkOrder('بیمار نمونه دو', { parts: [{ wt: 101, teeth: ['UR6'], label: 'بخش یک' }, { wt: 101, teeth: ['UR5', 'UR4'], label: 'بخش دو' }] }); st = await S(lp);
  for (const d of [103, 104, 102, 103]) await raw(P.R, 'lab5', { op: 'stageAdd', lid: lp, sid: st[2].id, at: 'after', dept: d }); st = await S(lp); const p1 = st.filter(s => s.part === 'p1'); await raw(P.R, 'lab5', { op: 'stagePar', lid: lp, sid: p1[4].id, on: 1 });
  for (const i of [0, 1]) { await raw(P.X, 'labStep', { lid: lp, sid: p1[i].id, op: 'assign', uid: U('سرپرست آزمایشی') }); await raw(P.X, 'labStep', { lid: lp, sid: p1[i].id, op: 'quick' }) }
  ({ p, c } = await login(P.X, 390, 'lab', 844)); await open(p, lp); v = await view(p);
  const Q = await p.evaluate(() => ({ parts: [...document.querySelectorAll('#l2In .lsf-part')].map(e => e.textContent.trim()), rows: [...document.querySelectorAll('#l2In .lsf-steps')].map(e => e.querySelectorAll('li').length), on: (() => { const e = document.querySelector('#l2In .lsf-on').getBoundingClientRect(), q = document.querySelector('#l2In .lsf-steps').getBoundingClientRect(); return e.left >= q.left - 1 && e.right <= q.right + 1 })() }));
  ok(Q.parts.join('|') === 'بخش یک۱۶|بخش دو۱۴ ۱۵' && Q.rows.join() === '9,5' && Q.on, 'one path for each part with its teeth; the current circle is in view', Q); L = await layout(p); ok(fits(L), 'phone: everything fits', L); await shot(p, 'phone-light');
  await p.evaluate(() => { document.querySelector('#l2Sheet .in').scrollTop = 420 }); await W(200); await shot(p, 'phone-light-2'); await p.evaluate(() => { applyTheme('dark'); document.querySelector('#l2Sheet .in').scrollTop = 0 }); await W(300); await shot(p, 'phone-dark');
  ok(!p.PE.length, 'no page errors (phone)', p.PE); await c.close(); ({ p, c } = await login(P.X)); await open(p, lp); L = await layout(p); ok(fits(L), 'desktop with parts: everything fits', L); await shot(p, 'desktop-parts'); await c.close();
} catch (e) { console.log('ERR', e && e.stack); bad++ } finally { await b.close(); h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
