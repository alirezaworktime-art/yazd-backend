// cash-seventy-percent-and-discount.ui.test.mjs (UI): td2 #7 option 3 — «تعیین تکلیف مالی» (opened from «بیشتر» of the booking card, #11) shows the 30% of the surgery part, not settled —
// td3 #14: due on the uncovering / impression day, not today (badge «بعداً», cash field 0, header «امروز بدهی ندارد» + the 30% line);
// #9 the file header shows «بدهکار» for reception and nothing for the surgery login; the card badge; #8 the invoice form shows the «تخفیف نقدی» row.
// Desktop and phone screenshots (OUT=<dir>). Run: WORKER=<bundle> node cash-seventy-percent-and-discount.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const OUT = process.env.OUT; const shot = async (p, sel, name) => { if (!OUT) return; const el = await p.$(sel); if (el) await el.screenshot({ path: OUT + '/' + name + '.png' }); };
const setData = (id, f, total) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}'${total != null ? ', total=' + total : ''} where id='${id}'`); };
const inside = async (p, sel) => p.evaluate(s => { const out = []; document.querySelectorAll(s).forEach(e => { const r = e.getBoundingClientRect(), b = e.closest('.sheet .card, .sheet, .item, .pf-head') || document.body, q = b.getBoundingClientRect(); if (r.width && (r.right > q.right + 1 || r.left < q.left - 1 || r.right > window.innerWidth + 1)) out.push(s) }); return out }, sel);
let s;
try {
  const nm = 'بیمار هفتاد درصد', c = await h.add(nm); await h.plan(c, nm); await h.confirm(c, nm, 'book');
  setData(c, d => { d.pay = Object.assign({}, d.pay, { opt: '3', c3: '70', n1: '', n3: '', cash: '', rcv: '' }); d.parts = { S: 30000000, P: 21000000 }; }, 51000000);
  await h.must('staff', 'payAdd', { id: c, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 21000000, by: 'م', note: '' }, sendId: A.uuid() });
  for (const [vp, tag] of [[null, 'desk'], [{ width: 390, height: 844 }, 'phone']]) {
    const p = await login('staff', vp); await p.evaluate(() => pollQueue(true)); await W(2500);
    s = await p.evaluate(() => [...document.querySelectorAll('.mqi')].map(x => { const b = x.querySelector('.rcmb'); return b ? b.textContent : '' }).filter(Boolean));
    ok(s.some(t => /بعداً ۹٬۰۰۰٬۰۰۰/.test(t)) && !s.some(t => /بدهکار/.test(t)), tag + ' #14 the «صف من» card shows «بعداً ۹٬۰۰۰٬۰۰۰», not «بدهکار»', s);
    if (OUT) await p.screenshot({ path: OUT + '/td2-myq-' + tag + '.png', fullPage: true });
    await p.evaluate(() => openRoleTile('surg')); await W(1500);
    s = await p.evaluate(id => { const b = [...document.querySelectorAll(`details.more [data-settlemenu][data-p4rest="${id}"]`)].find(x => x.closest('.item.task') && x.closest('.item').offsetParent), card = b && b.closest('.item'); return { has: !!b, txt: b && b.textContent, badge: card && card.querySelector('.rcmb') ? card.querySelector('.rcmb').textContent : '' } }, c);
    ok(s.has && s.txt === 'تعیین تکلیف مالی', tag + ' #11 «بیشتر» of the booking card has «تعیین تکلیف مالی»', s);
    ok(/بعداً ۹٬۰۰۰٬۰۰۰/.test(s.badge), tag + ' #14 the card badge shows the 30% as owed later', s);
    await p.evaluate(id => { const b = [...document.querySelectorAll(`details.more [data-settlemenu][data-p4rest="${id}"]`)].find(x => x.closest('.item.task') && x.closest('.item').offsetParent); b.closest('details').querySelector('summary').click(); b.closest('.item').scrollIntoView({ block: 'center' }) }, c); await W(500);
    if (OUT) await p.screenshot({ path: OUT + '/td2-menu-' + tag + '.png' });
    s = await p.evaluate(id => { const m = document.querySelector(`details.more[open] [data-settlemenu][data-p4rest="${id}"]`).closest('.menu'), r = m.getBoundingClientRect(); return { r: r.right, l: r.left, w: window.innerWidth } }, c); ok(s.l >= 0 && s.r <= s.w + 1, tag + ' the open menu stays on screen', s);
    { const bt = p.locator(`details.more[open] [data-settlemenu][data-p4rest="${c}"]`); ok(await bt.isVisible(), tag + ' #11 the menu item is visible in the open «بیشتر»', 0); await bt.click(); } await W(3500);
    s = await p.evaluate(() => { const sh = document.getElementById('pcSheet'), n = document.getElementById('pl11Note'); return { open: sh && !sh.hidden, note: n ? n.textContent.replace(/\s+/g, ' ') : '', cash: (document.getElementById('pc_cash') || {}).value, part: paymentSheet && paymentSheet.part } });
    ok(s.open, tag + ' #11 the menu item opens the same «دریافت نقد و چک‌ها» sheet', s);
    ok(/مانده‌ی پارت جراحی ۹٬۰۰۰٬۰۰۰ تومان — تا روز آنکاوری\/قالب‌گیری/.test(s.note) && /تسویه نشده/.test(s.note) && s.cash === '۰', tag + ' #14 the sheet shows the remaining 30% (until the uncovering day), today\'s cash 0', s);
    await p.evaluate(() => document.querySelector('#pl11Pt [data-pl11pt="b"]').click()); await W(500);
    s = await p.evaluate(() => ({ note: document.getElementById('pl11Note').textContent.replace(/\s+/g, ' '), cash: document.getElementById('pc_cash').value }));
    ok(/پارت پروتز: مانده ۲۱٬۰۰۰٬۰۰۰ تومان/.test(s.note) && s.cash === '۲۱٬۰۰۰٬۰۰۰', tag + ' #14 «هر دو»: the prosthesis part only (the 30% waits)', s);
    await p.evaluate(() => document.querySelector('#pl11Pt [data-pl11pt="s"]').click()); await W(400);
    ok(!(await inside(p, '#pl11Note, #pl11Pt')).length, tag + ' the note stays inside the sheet', await inside(p, '#pl11Note'));
    await shot(p, '#pcSheet .card, #pcSheet > div, #pcSheet', 'td2-sheet-' + tag);
    await p.evaluate(() => { document.getElementById('pcSheet').hidden = true; paymentSheet = null }); await W(300);
    await p.evaluate(id => openFile(id), c); await W(3500);
    s = await p.evaluate(() => { const x = document.querySelector('#pfBody .pf-head .td2ow'), l = document.querySelector('#pfBody .pf-head .owel'); return { t: x ? x.textContent : '', cls: x ? x.className : '', l: l ? l.textContent.replace(/\s+/g, ' ') : '' } });
    ok(/امروز بدهی ندارد/.test(s.t) && /۳۰٪ پارت جراحی — تا روز آنکاوری\/قالب‌گیری: ۹٬۰۰۰٬۰۰۰ تومان \(بدهی امروز نیست\)/.test(s.l), tag + ' #14 the file header: no debt today, the 30% listed with when it is due', s);
    ok(!(await inside(p, '#pfBody .pf-head .td2ow')).length, tag + ' the header amount stays inside the header', 0);
    await shot(p, '#pfBody .pf-head', 'td2-head-' + tag);
    await p.context().close();
  }
  const ps = await login('surgery'); await ps.evaluate(id => openFile(id), c); await W(3500);
  s = await ps.evaluate(() => ({ ow: !!document.querySelector('.td2ow'), head: !!document.querySelector('#pfBody .pf-head') })); ok(s.head && !s.ow, '#9 the surgery login sees no balance in the file', s); await ps.context().close();
  /* #8 the invoice form names the cash discount as a part of the clinic discount (not a row that is taken off again); the print has its row */
  const pa = await login('accountant');
  s = await pa.evaluate(async () => { const iv = { id: '', day: getTehranDayIso(), plan: '', pname: 'نمونه', discC: 2000000, discD: 0, cd: '{"a":2000000,"b":34000000,"p":5}', parts: 0, lines: [] }; await openInvoiceForm(iv); await new Promise(r => setTimeout(r, 800)); const r = document.querySelector('#fiB .cdpart'); return { row: r ? r.textContent.replace(/\s+/g, ' ') : '', print: buildInvoicePrintHtml(Object.assign({}, iv, { total: 34000000, net: 32000000, lines: [] })).includes('تخفیف نقدی ۵٪') } });
  ok(/۲٬۰۰۰٬۰۰۰ تومان آن تخفیف پرداخت نقدی ۵٪/.test(s.row) && !/\(۲٬۰۰۰٬۰۰۰\)/.test(s.row) && s.print, '#8 the invoice form shows the cash discount inside the clinic discount, the print as its row', s);
  await shot(pa, '#fiB .fsum', 'td2-invoice-desk'); await pa.context().close();
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
