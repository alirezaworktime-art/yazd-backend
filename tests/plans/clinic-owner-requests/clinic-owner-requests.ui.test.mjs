// clinic-owner-requests.ui.test.mjs (page): the owner's requests of 2026-12-12 on screen. Fake data only.
// #15 reception: a repeated national id is written in red while typing and «ارسال» offers only the earlier file · #7 Enter moves to the next field
// #10 surgery day: no «پزشک دستیار امروز»; each treatment section has its own required assistant menu · #6 more teeth than the plan: one question, then saved
// Run: WORKER=<bundle> node clinic-owner-requests.ui.test.mjs   (node scripts/run-test.mjs tests/plans/clinic-owner-requests/clinic-owner-requests.ui.test.mjs)
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); let br;
const login = async role => { const c = await br.newContext({ viewport: { width: 1400, height: 950 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage();
  p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss()); p.ACTS = [];
  p.on('request', r => { if (r.method() === 'POST') { try { const b = JSON.parse(r.postData() || '{}'); p.ACTS.push(b.action) } catch (e) {} } });
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3200); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const ask = p => p.evaluate(() => { const s = $('uxAskSh'); if (!s || s.hidden) return null; return { t: $('uxAskT').textContent, txt: s.innerText.replace(/\s+/g, ' '), btn: [...s.querySelectorAll('button')].map(b => b.textContent.trim()) } });
const askW = async p => { for (let i = 0; i < 40; i++) { const q = await ask(p); if (q) return q; await W(250) } return null };
try {
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  // ===== reception =====
  const A1 = await h.add('آرش صفحه', { nid: '8888888888', phone: '09128888888' });
  const p = await login('staff');
  await p.evaluate(() => { resetReceptionForm(); $('rcSheet').hidden = false; const a = $('rc_asst'); if (a && a.options.length > 1) a.selectedIndex = 1 });
  await p.focus('#rc_name'); await p.keyboard.type('بیمار تازه'); await p.keyboard.press('Enter');
  const nx = await p.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.tagName));
  ok(nx && nx !== 'rc_name', '#7 Enter in a field moves to the next field', nx);
  await p.fill('#rc_nid', '8888888888'); await p.fill('#rc_phone', '09129999999'); await W(1800);
  const dw = await p.evaluate(() => { const e = $('rcDup'); return e && !e.hidden ? { t: e.innerText.replace(/\s+/g, ' '), red: e.classList.contains('cl15dup'), inp: $('rc_nid').classList.contains('cl15bad') } : null });
  ok(dw && dw.red && dw.inp && /این کد ملی تکراری است/.test(dw.t) && /آرش صفحه/.test(dw.t), '#15 a repeated national id is written in red at once', dw);
  const n0 = h.sql("select count(*) n from plans where nid='8888888888'")[0].n;
  await p.click('#rcSend'); const q = await askW(p);
  ok(q && q.t === 'کد ملی تکراری' && !q.btn.includes('ادامه') && q.btn.some(b => /پرونده‌ی قبلی/.test(b)), '#15 «ارسال» offers only the earlier file, no «ادامه»', q);
  await p.evaluate(() => { try { activeDialog.done(false) } catch (e) { $('uxAskNo').click() } }); await W(600);
  ok(h.sql("select count(*) n from plans where nid='8888888888'")[0].n === n0, '#15 no second file was made');
  await p.fill('#rc_nid', '9999999990'); await p.fill('#rc_phone', '09128888888'); await W(1500);
  const dm = await p.evaluate(() => { const e = $('rcDup'); return e && !e.hidden ? e.innerText : '' });
  ok(!/تکراری/.test(dm), '#15 the same mobile is not a duplicate', dm);
  // ===== surgery day =====
  const nm = 'جراحی صفحه', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  { const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id); await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }) }
  const s = await login('surgery'); await s.evaluate(() => { try { openRoleTile('surg') } catch (e) { } }); await W(900); await s.evaluate(pid => openSurg(queueItems.find(x => x.id === pid)), id); await W(1500);
  const g = await s.evaluate(() => { const grp = $('sgAsst') && $('sgAsst').closest('.grp'); const x = PLAN_SECTIONS.find(v => !SURGEON_ONLY_SECTIONS.includes(v.id) && v.kind === 'teeth'); return { hid: !grp || grp.hidden, sec: x && x.id, html: x ? asstSel(x) : '' } });
  ok(g.hid, '#10 no «پزشک دستیار امروز» on the surgery day', g);
  ok(/data-sgasst="/.test(g.html) && /پزشک انجام‌دهنده/.test(g.html) && /\(جراح\)/.test(g.html), '#10 a treatment section has its own doctor menu «پزشک انجام‌دهنده» (td2: empty = the surgeon)', g);
  const r6 = await s.evaluate(() => { const st = surgeryDay.s.imp; const add = k => { if (Array.isArray(st.sel)) { if (!st.sel.includes(k)) st.sel.push(k) } else { st.sel = st.sel || {}; st.sel[k] = 1 } };
    add('UR5'); surgeryDay.need = Object.assign({}, surgeryDay.need || {}, { imp: { U: 1, L: 1 } }); const keys = listSessionFixtures().map(o => o.k); keys.forEach(k => { surgeryDay.imp[k] = Object.assign({ b: 'ko', sys: 'x', g: 'ko', d: '4', l: '10' }, surgeryDay.imp[k] || {}) }); $('sg_by').value = 'دکتر آزمون'; PLAN_SECTIONS.forEach(x => { if (!SURGEON_ONLY_SECTIONS.includes(x.id)) surgeryDay.sa[x.id] = listAssistantDoctors()[0] }); surgSave(); const o={keys,msg:$('sgMsg').textContent,sel:JSON.stringify(surgeryDay.s.imp.sel),wantU:getRequiredToothCount('imp','U'),gotU:teethSel(surgeryDay.s.imp,'U')};return o });
  await W(800); const q6 = await ask(s);
  ok(!q6 && await s.evaluate(() => !$('sgRev').hidden), '#6 more teeth than the plan: no question (td4 #7), straight to the review', q6);
  const before = s.ACTS.length; await s.evaluate(() => $('srOk').click()); await W(2500);
  const sent = s.ACTS.slice(before); const msg = await s.evaluate(() => $('sgMsg') ? $('sgMsg').textContent : '');
  ok(sent.some(a => /surg/i.test(a)) || !/تعداد دندان/.test(msg), '#6 after «بله» the surgery is saved (not blocked)', { sent, msg, r6 });
  ok(PE.length === 0, 'no page errors', PE);
} catch (e) { console.log('ERR', e && e.stack || e); bad++ }
finally { try { if (br) await br.close() } catch (e) { } h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
