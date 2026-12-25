// owed-now-after-each-session.ui.test.mjs (UI): td3 #3 / #4 / #9 / #12 / #14 — after a surgery session that is not the last: the file header shows reception's note (every role, also the surgery login, without money), «بدهکار» with what for, the next-session amount as «بدهی امروز نیست» and a fixed «تعیین تکلیف مالی» button; reception cards carry «تعیین تکلیف مالی» (in «بیشتر» when that menu has other entries, else directly) and the badges «بدهکار» + «بعداً»; the sheet asks only today's amount; «همه‌ی توضیح‌ها» labels the note «پذیرش»; the accountant's invoice list shows the badge.
// Desktop (1280) and phone (390) screenshots (OUT=<dir>). Run: WORKER=<bundle> node owed-now-after-each-session.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vp) => { const c = await br.newContext({ viewport: vp || { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const OUT = process.env.OUT; const shot = async (p, sel, name) => { if (!OUT) return; const el = await p.$(sel); if (el) await el.screenshot({ path: OUT + '/' + name + '.png' }); };
const setData = (id, f, total) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}'${total != null ? ', total=' + total : ''} where id='${id}'`); };
const inside = async (p, sel) => p.evaluate(s => { const out = []; document.querySelectorAll(s).forEach(e => { const r = e.getBoundingClientRect(), b = e.closest('.sheet .card, .sheet, .item, .pf-head, .wrap') || document.body, q = b.getBoundingClientRect(); if (r.width && (r.right > q.right + 1 || r.left < q.left - 1 || r.right > window.innerWidth + 1)) out.push(s + ' ' + Math.round(r.left) + '-' + Math.round(r.right)) }); return out }, sel);
const OLD = A.REC.queueAdd[0].req.id, NOTE = 'بیمار فشار خون دارد؛ قبل از جراحی تماس گرفته شود';
let s;
try {
  const nm = 'بیمار جلسه‌ی اول', c = await h.add(nm); await h.plan(c, nm); await h.confirm(c, nm, 'book');
  setData(c, d => { d.note = NOTE; d.pay = Object.assign({}, d.pay, { opt: '2', cs: '100', cp: '100', disc: '0', n1: '', n3: '', cash: '' }); d.parts = { S: 30000000, P: 20000000 }; d.fx6b = 1; }, 50000000);
  const tk = h.tasks(c).find(t => t.kind === 'book'); await h.appt(c, nm, 'surg', h.today(), tk.id);
  await h.must('staff', 'payAdd', { id: c, pid: 'x-' + A.uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 4000000, by: 'م', note: '' }, sendId: A.uuid() });
  await h.must('manager', 'fx4Allow', { id: c, step: 'surg', reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id: c });
  { const q = JSON.parse(JSON.stringify(A.REC.surgSave[0].req).split(OLD).join(c).split('رضا آزمایشی').join(nm)); delete q.action; q.sendId = A.uuid(); Object.assign(q, { pm: 1, dupOk: 1, finish: false, actual: 8000000, planned: 50000000, prs: 0 }); const r = await h.call('surgery', 'surgSave', q); ok(r.ok, 'session 1 saved (not finished)', r); }
  for (const [vp, tag] of [[null, 'desk'], [{ width: 390, height: 844 }, 'phone']]) {
    const p = await login('staff', vp); await p.evaluate(() => pollQueue(true)); await W(2500);
    s = await p.evaluate(id => { const out = []; document.querySelectorAll(`[data-settlemenu][data-p4rest="${id}"]`).forEach(b => { const m = b.closest('details.more .menu'); out.push({ n: m ? m.querySelectorAll('a,button').length : 0, acts: !!b.closest('.acts'), txt: b.textContent }) }); return out }, c);
    ok(s.length >= 1 && s.every(x => x.acts && x.n !== 1 && x.txt === 'تعیین تکلیف مالی'), tag + ' #3 reception cards of the patient have «تعیین تکلیف مالی», directly or among the entries of «بیشتر»', s);
    s = await p.evaluate(() => [...document.querySelectorAll('.rcmb')].map(b => b.className + ':' + b.textContent));
    ok(s.some(t => /rcmb d:بدهکار ۴٬۰۰۰٬۰۰۰/.test(t)) && s.some(t => /rcmb l:بعداً ۲۲٬۰۰۰٬۰۰۰/.test(t)), tag + ' #14 badges: «بدهکار ۴٬۰۰۰٬۰۰۰» (today) and «بعداً ۲۲٬۰۰۰٬۰۰۰» (next session)', s);
    ok(!(await inside(p, '.rcmb')).length, tag + ' the badges stay inside their cards', await inside(p, '.rcmb'));
    if (OUT) await p.screenshot({ path: OUT + '/td3-cards-' + tag + '.png', fullPage: true });
    await p.evaluate(id => openFile(id), c); await W(3500);
    s = await p.evaluate(() => { const H = document.querySelector('#pfBody .pf-head'), n = document.querySelector('#pfBody .rcnote'); return { d: (H.querySelector('.td2ow.d') || {}).textContent, why: (H.querySelector('.owew') || {}).textContent, later: (H.querySelector('.owel') || {}).textContent, btn: !!H.querySelector('.pfsettle[data-p4rest]'), note: n && n.textContent } });
    ok(/بدهکار ۴٬۰۰۰٬۰۰۰ تومان/.test(s.d || '') && /جلسه‌ی جراحی انجام‌شده/.test(s.why || ''), tag + ' #12 header: «بدهکار ۴٬۰۰۰٬۰۰۰» for the session done', s);
    ok(/برای جلسه‌ی بعد جراحی: ۲۲٬۰۰۰٬۰۰۰ تومان \(بدهی امروز نیست\)/.test((s.later || '').replace(/\s+/g, ' ')), tag + ' #12 / #14 header: the rest of the surgery part «برای جلسه‌ی بعد» is not today\'s debt', s);
    ok(s.btn, tag + ' #3 the header has a fixed «تعیین تکلیف مالی»', s);
    ok((s.note || '').includes(NOTE), tag + ' #4 the reception note shows under the header', s);
    ok(!(await inside(p, '#pfBody .pf-head .owel1, #pfBody .rcnote, #pfBody .pfsettle')).length, tag + ' header parts stay on screen', await inside(p, '#pfBody .pf-head .owel1, #pfBody .rcnote'));
    await shot(p, '#pfBody .pf-head', 'td3-head-' + tag); await shot(p, '#pfBody .rcnote', 'td3-note-' + tag);
    await p.click('#pfBody .pfsettle'); await W(3500);
    s = await p.evaluate(() => { const sh = document.getElementById('pcSheet'), o = document.getElementById('rcmOwe'); return { open: sh && !sh.hidden, cash: (document.getElementById('pc_cash') || {}).value, box: o ? o.textContent.replace(/\s+/g, ' ') : '' } });
    ok(s.open && /امروز: ۴٬۰۰۰٬۰۰۰ تومان/.test(s.box) && /برای جلسه‌ی بعد جراحی: ۲۲٬۰۰۰٬۰۰۰ تومان/.test(s.box), tag + ' #12 the sheet shows today\'s amount and the next-session amount apart', s);
    ok(s.cash === '۴٬۰۰۰٬۰۰۰', tag + ' #12 the cash field asks only today\'s 4,000,000 (not the whole surgery part)', s);
    ok(!(await inside(p, '#rcmOwe, #rcmOwe .owel1')).length, tag + ' the sheet box stays inside the sheet', await inside(p, '#rcmOwe .owel1'));
    await shot(p, '#pcSheet .card, #pcSheet > div, #pcSheet', 'td3-sheet-' + tag);
    await p.context().close();
  }
  { const p = await login('surgery'); await p.evaluate(id => openFile(id), c); await W(3500);
    s = await p.evaluate(() => ({ note: (document.querySelector('#pfBody .rcnote') || {}).textContent || '', money: !!document.querySelector('#pfBody .td2ow, #pfBody .pfsettle') }));
    ok(s.note.includes(NOTE) && !s.money, '#4 the surgery login sees the note, no money in the header', s);
    s = await p.evaluate(() => { const b = [...document.querySelectorAll('#pfBody button, #pfBody [data-pft], #pfBody .tab')].find(x => /همه‌ی توضیح‌ها/.test(x.textContent)); if (b) b.click(); return !!b }); await W(800);
    s = await p.evaluate(n => { const t = document.getElementById('pfBody').innerText; const i = t.indexOf(n); return { has: i >= 0, around: i >= 0 ? t.slice(Math.max(0, i - 120), i).replace(/\s+/g, ' ') : '' } }, NOTE);
    ok(s.has && /پذیرش/.test(s.around) && !/طرح درمان\s*$/.test(s.around.trim()), '#4 «همه‌ی توضیح‌ها» labels the note «پذیرش»', s);
    if (OUT) await p.screenshot({ path: OUT + '/td3-surgery-file-desk.png' }); await p.context().close(); }
  { const p = await login('accountant'); await p.evaluate(async () => { financeState.sec = 'inv'; await renderFinancePanel() }); await W(1500);
    s = await p.evaluate(() => { const t = document.querySelector('[data-ft="fInv"]'); return { has: !!t, b: t ? [...t.querySelectorAll('.rcmb')].map(x => x.textContent) : [] } });
    ok(s.has && s.b.some(x => /بدهکار ۴٬۰۰۰٬۰۰۰/.test(x)) && s.b.some(x => /بعداً ۲۲٬۰۰۰٬۰۰۰/.test(x)), '#9 the accountant\'s invoice list shows the same badges', s);
    if (OUT) await p.screenshot({ path: OUT + '/td3-accountant-desk.png' }); await p.context().close(); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
