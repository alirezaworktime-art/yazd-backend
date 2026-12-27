// settlement-button-on-cards.ui.test.mjs (browser + server): a «بیشتر» menu with one entry is shown as that entry (owner, 2026-12-25). The «صف من» cards of a surgery
// appointment and of a discharge show «تعیین تکلیف مالی» directly and it opens the sheet; no menu of the page has one entry; no card has the button twice (discharge card with
// a balance row, booking and appointment cards of an unpaid surgery part); the longer menus stay. 390 and 1366 px, light and dark; surgery and doctor logins have no button.
// Screenshots: OUT=<dir>. Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/settlement-button-on-cards/settlement-button-on-cards.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), OUT = process.env.OUT;
const login = async (role, w = 1366, scheme = 'light') => { const c = await br.newContext({ viewport: { width: w, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: scheme }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: A.uuid() });
const booked = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const t = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), t.id, '00:00'); return id }; /* «صف من» shows an appointment from 30 minutes before its time: 00:00 is there at any hour */
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
/* the visible settlement buttons of a card, in and out of its menu */
const card = (p, sel) => p.evaluate(sel => { const c = document.querySelector(sel); if (!c) return null; const B = [...c.querySelectorAll('[data-p4rest]')], one = b => b.textContent.trim() + (b.closest('details.more') ? ' (menu)' : '');
  const R = c.getBoundingClientRect(), out = [...c.querySelectorAll('.acts > *')].filter(x => { const r = x.getBoundingClientRect(); return r.width && (r.left < R.left - 1 || r.right > R.right + 1 || (x.matches('a,button') && x.scrollWidth > x.clientWidth + 2)) }).map(x => x.textContent);
  return { b: B.map(one), out, menus: [...c.querySelectorAll('details.more')].map(d => d.querySelectorAll('.menu > a, .menu > button').length), h: B.map(b => Math.round(b.getBoundingClientRect().height)) } }, sel);
let s;
try {
  const today = await booked('بیمار نوبت امروز'); await pay(today, total(today));
  const owes = await booked('بیمار بدهکار'); await h.must('staff', 'q9Allow', { id: owes, reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id: owes }); await h.surg(owes, 'بیمار بدهکار');
  const unpaid = await h.add('بیمار پرداخت ناقص'); await h.plan(unpaid, 'بیمار پرداخت ناقص'); await h.confirm(unpaid, 'بیمار پرداخت ناقص', 'book');
  const unpaidDay = await booked('بیمار نوبت ناقص');
  /* operated and exactly paid: no balance row on the discharge card */
  const even = await booked('بیمار بی‌مانده'); await h.must('staff', 'q9Allow', { id: even, reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id: even }); await h.surg(even, 'بیمار بی‌مانده');
  { const q = await h.call('staff', 'queue', {}), x = (q.items || []).find(v => v.id === even); await pay(even, x.owe) }
  for (const [w, scheme] of [[1366, 'light'], [390, 'light'], [390, 'dark'], [1366, 'dark']]) { const g = w + ' ' + scheme, p = await login('staff', w, scheme); await p.evaluate(() => { pollQueue(true) }); await W(2000);
    await p.evaluate(() => { document.querySelectorAll('.hintc').forEach(x => x.remove()); document.querySelectorAll('#myq .mqi').forEach(x => { x.dataset.tst = x.querySelector('.nm').textContent.includes('بیمار نوبت امروز') ? 'today' : x.querySelector('.nm').textContent.includes('بیمار بدهکار') ? 'owes' : '' }) });
    for (const [k, m] of [['today', 'surgery appointment'], ['owes', 'discharge']]) { s = await card(p, `#myq [data-tst="${k}"]`); ok(s && s.b.join() === 'تعیین تکلیف مالی' && !s.menus.length && !s.out.length, g + ': «صف من», ' + m + ': «تعیین تکلیف مالی» directly, nothing cut', s) }
    s = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth })); ok(s.sw <= s.vw + 1, g + ': no sideways scroll', s); if (OUT) await (await p.$('#myq')).screenshot({ path: `${OUT}/queue-${w}-${scheme}.png` });
    s = await p.evaluate(() => [...document.querySelectorAll('details.more .menu')].filter(m => m.querySelectorAll('a,button').length < 2).map(m => m.closest('.item,.mqi').textContent.slice(0, 80))); ok(!s.length, g + ': no menu of the page has a single entry', s);
    if (scheme === 'light') { await p.click('#myq [data-tst="today"] [data-settlemenu]'); await W(2500); s = await p.evaluate(() => !document.getElementById('pcSheet').hidden); ok(s, g + ': it opens the sheet of the payments'); await p.evaluate(() => { document.getElementById('pcSheet').hidden = true; paymentSheet = null }) }
    await p.evaluate(() => openRoleTile('sdone')); await W(1200);
    s = await card(p, `#sdList [data-sd="${owes}"]`); ok(s && s.b.join() === 'تعیین تکلیف مالی' && !s.menus.length && !s.out.length, g + ': discharge card with a balance: one button', s);
    s = await card(p, `#sdList [data-sd="${even}"]`); ok(s && s.b.join() === 'تعیین تکلیف مالی' && !s.menus.length && !s.out.length, g + ': discharge card without a balance: one button', s); if (OUT) await (await p.$('#sdList')).screenshot({ path: `${OUT}/discharge-${w}-${scheme}.png` });
    await p.evaluate(() => openRoleTile('surg')); await W(1200);
    s = await p.evaluate(id => { const L = [...document.querySelectorAll('.item.task')].filter(c => c.querySelector(`[data-booklost="${id}"]`)); L.forEach(c => { c.dataset.tst = 'unpaid' }); return L.length }, unpaid); ok(s === 1, g + ': the booking card is there', s);
    s = await card(p, '[data-tst="unpaid"]'); ok(s && s.b.join() === 'تعیین تکلیف مالی' && s.menus.length === 1 && s.menus[0] >= 3, g + ': booking card not fully paid: the main button only; its menu keeps the other entries', s);
    s = await p.evaluate(id => { const L = [...document.querySelectorAll('.item.appt')].filter(c => c.querySelector(`[data-tosurg="${id}"]`)); if (L[0]) L[0].dataset.tst = 'unpaidDay'; return L.length }, unpaidDay); s = [s, await card(p, '[data-tst="unpaidDay"]')]; ok(s[1] && s[1].b.length === 1 && /^تعیین تکلیف مالی \(.*مانده\)$/.test(s[1].b[0]) && s[1].menus[0] >= 2, g + ': appointment card not fully paid: the main button only', s);
    s = await p.evaluate(id => { const c = [...document.querySelectorAll('.item.appt')].find(c => c.querySelector(`[data-tosurg="${id}"]`)); c.dataset.tst = 'day'; return 1 }, today); s = await card(p, '[data-tst="day"]'); ok(s && s.b.join() === 'تعیین تکلیف مالی (menu)' && s.menus[0] > 2, g + ': a paid appointment keeps it in its longer menu', s);
    if (OUT) await p.screenshot({ path: `${OUT}/surgery-tile-${w}-${scheme}.png`, fullPage: true }); await p.context().close() }
  /* a finished appointment in the file: its only entry is shown as itself */
  { const aid = h.sql(`select id from appts where plan='${today}'`)[0].id; h.sql(`update appts set st='noshow' where id='${aid}'`); const p = await login('staff', 390); await p.evaluate(id => openFile(id), today); await W(2500); await p.evaluate(() => { currentPatientFile.tab = 'ap'; const b = [...document.querySelectorAll('#pfBody button')].find(x => /^نوبت‌ها/.test(x.textContent.trim())); b.click() }); await W(800);
    s = await p.evaluate(() => { const b = document.querySelector('#pfBody [data-ast="set"]'); return b && { menu: !!b.closest('details'), t: b.textContent } }); ok(s && !s.menu && s.t === 'برگرداندن', 'file, «نوبت‌ها»: «برگرداندن» directly', s); await p.context().close() }
  for (const r of ['surgery', 'doctor']) { const p = await login(r); s = await p.evaluate(() => document.querySelectorAll('[data-settlemenu]').length); ok(s === 0, r + ': no «تعیین تکلیف مالی»', s); await p.context().close() }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
