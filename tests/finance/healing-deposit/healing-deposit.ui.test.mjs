// healing-deposit.ui.test.mjs (UI): td1 #16 — the healing deposit: the surgery day shows «تعداد هیلینگ بسته‌شده» only for «فقط پایه ایمپلنت», the session keeps it,
// the patient file shows the «هیلینگ امانی» card with «ثبت عودت هیلینگ» for reception, and the plan no longer counts the healing. Run: WORKER=<bundle> node healing-deposit.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const pre = async (nm, io) => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  if (io) { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.h.iOnly = 1; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1,000,000' }); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`); }
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: A.uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
let s;
try {
  const g = await pre('بیمار فقط پایه', 1), f = await pre('بیمار کامل', 0);
  const ps = await login('surgery'); await ps.evaluate(() => pollQ(true)); await W(2000);
  await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), f); await W(3000);
  s = await ps.evaluate(() => ({ hid: document.getElementById('sgHlW').hidden })); ok(s.hid, 'a full-treatment patient: no healing count on the surgery day', s);
  await ps.evaluate(() => { const x = document.querySelector('#sgSheet .close,[data-sgclose],#sgClose'); if (x) x.click(); else { try { SURG = null } catch (e) { } } }); await W(800);
  await ps.evaluate(() => pollQ(true)); await W(1500); await ps.evaluate(id => document.querySelector(`[data-qopen="${id}"]`).click(), g); await W(3000);
  s = await ps.evaluate(() => { const w = document.getElementById('sgHlW'), r = w.getBoundingClientRect(); return { vis: !w.hidden && r.width > 0, ph: document.getElementById('sg_hl').placeholder, sug: suggestedHealingCount() } });
  ok(s.vis, '«فقط پایه»: «تعداد هیلینگ بسته‌شده» is shown', s);
  s = await ps.evaluate(() => { const i = document.getElementById('sg_hl'); i.value = '2'; i.dispatchEvent(new Event('input', { bubbles: true })); const a = surgeryHealingSessionFields(); i.value = ''; const b = surgeryHealingSessionFields(); i.value = '2'; return { a, b, sug: suggestedHealingCount() } });
  ok(s.a.hl === 2 && s.b.hl === s.sug, 'the session takes the typed count; empty = the implants closed with a healing', s);
  const el = await ps.$('#sgHlW'); if (el && process.env.OUT) await el.screenshot({ path: process.env.OUT + '/td1-hl.png' });
  s = await ps.evaluate(() => { const w = document.getElementById('sgHlW'), r = w.getBoundingClientRect(), p = w.parentElement.getBoundingClientRect(); return { over: r.right > p.right + 1 || r.left < p.left - 1 } }); ok(!s.over, 'the field stays inside its box', s);
  await ps.context().close();
  // the patient file: a session with 3 healings, then the card
  const sg = JSON.parse(h.sql(`select surg from plans where id='${g}'`)[0].surg || '{}'); sg.sessions = [{ n: 1, at: new Date().toISOString(), by: 'دکتر علویکیا', s: {}, imp: {}, hl: 3 }]; h.sql(`update plans set surg='${JSON.stringify(sg).replace(/'/g, "''")}' where id='${g}'`);
  await h.must('staff', 'hlReturn', { id: g, op: 'info' });
  const pr = await login('staff'); await pr.evaluate(id => openFile(id), g); await W(3500);
  s = await pr.evaluate(() => { const c = document.getElementById('td1HlCard'); return { has: !!c, txt: c ? c.textContent.replace(/\s+/g, ' ').slice(0, 200) : '', btn: !!document.getElementById('td1HlGo') } });
  ok(s.has && /بسته‌شده ۳/.test(s.txt) && s.btn, 'reception: the patient file shows «هیلینگ امانی» with «ثبت عودت هیلینگ»', s);
  const c2 = await pr.$('#td1HlCard'); if (c2 && process.env.OUT) await c2.screenshot({ path: process.env.OUT + '/td1-hl-card.png' });
  await pr.evaluate(() => { document.getElementById('td1HlN').value = '1'; document.getElementById('td1HlGo').click() }); await W(1200);
  await pr.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => x.offsetParent && x.textContent.trim() === 'ثبت'); if (b) b.click() }); await W(3000);
  const i = await h.must('staff', 'hlReturn', { id: g, op: 'info' }); ok(i.ret === 1 && i.out === 2, 'the button records one returned healing', i);
  await pr.context().close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
