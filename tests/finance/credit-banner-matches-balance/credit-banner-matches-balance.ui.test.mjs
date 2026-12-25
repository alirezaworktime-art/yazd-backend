// credit-banner-matches-balance.ui.test.mjs (page): patient file «پرداخت‌ها» — an overpayment already recorded as a refund waiting to be paid is not in the
// «بستانکار است» banner (the server takes it out of the credit: the file header and the transfer box state the amount without it); it is named apart. 1280 and 390.
// Run: WORKER=<bundle> node credit-banner-matches-balance.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const M = 1e6;
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const tot = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const pay = (id, amount, x = {}) => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '', ...x }, sendId: uuid() });
const bal = async id => (await h.must('consultant', 'get', { id })).bal;
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (role, vw) => { const c = await br.newContext({ viewport: vw, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); return p };
const payTab = async (p, id) => { await p.evaluate(id => openFile(id, 'x', 'pay'), id); await W(2500); await p.evaluate(() => { const b = document.querySelector('#pfSheet [data-pft="pay"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click() }); await W(800) };
/* the info banners of the payments tab: text with plain digits, and whether one runs out of the screen */
const banners = p => p.evaluate(() => [...document.querySelectorAll('#pfSheet .banner.info')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return { t: toEnglishDigits(b.textContent).replace(/[,٬]/g, ''), out: r.right > innerWidth + 1 || r.left < -1 || b.scrollWidth > b.clientWidth + 1 } }));
const says = (B, re, n) => B.filter(b => re.test(b.t) && b.t.includes(String(n) + ' تومان')).length === 1;
const CREDIT = /بستانکار است/, REFUND = /استرداد/;
try {
  const b = await pre('نمونه استرداد باز'), Tb = tot(b); await pay(b, Tb + 9 * M); await h.must('consultant', 'fx4Refund', { id: b, amount: 6 * M, note: 'استرداد آزمون', by: 'م' });
  const c = await pre('نمونه بستانکار ساده'), Tc = tot(c); await pay(c, Tc + 3 * M);
  const d = await pre('نمونه استرداد کامل'), Td = tot(d); await pay(d, Td + 9 * M); await h.must('consultant', 'fx4Refund', { id: d, amount: 9 * M, note: 'استرداد آزمون', by: 'م' });
  const e = await pre('نمونه بدهکار'); await pay(e, 10 * M);
  const Bb = await bal(b), Bc = await bal(c), Bd = await bal(d);
  ok(Bb.credit === 3 * M && Bb.rest === -9 * M && Bb.rfOpen === 6 * M && Bc.credit === 3 * M && Bd.credit === 0 && Bd.rest === -9 * M, 'the server: credit 3,000,000 (open refund 6,000,000) / 3,000,000 / 0 (open refund 9,000,000)', { Bb, Bc, Bd });
  for (const vw of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) { const w = vw.width, p = await login('staff', vw); let B;
    await payTab(p, b); B = await banners(p);
    ok(says(B, CREDIT, 3 * M) && says(B, REFUND, 6 * M) && !B.some(x => x.t.includes(String(9 * M))) && B.length === 2, w + ' open refund of 6,000,000: «بستانکار است» 3,000,000 as everywhere else, the refund named apart', B);
    const head = await p.evaluate(() => toEnglishDigits((document.querySelector('#pfSheet .td2ow.c') || {}).textContent || '').replace(/[,٬]/g, ''));
    ok(head.includes(String(3 * M)), w + ' the file header says the same 3,000,000', head);
    ok(!B.some(x => x.out), w + ' the banners fit the screen', B);
    await payTab(p, c); B = await banners(p); ok(says(B, CREDIT, 3 * M) && B.length === 1, w + ' a plain overpayment: «بستانکار است» 3,000,000 as before', B);
    await payTab(p, d); B = await banners(p); ok(!B.some(x => CREDIT.test(x.t)) && says(B, REFUND, 9 * M) && B.length === 1, w + ' the whole overpayment is an open refund: no «بستانکار است», the refund of 9,000,000 named', B);
    await payTab(p, e); B = await banners(p); ok(B.length === 0, w + ' a file that owes has no such banner', B);
    await p.context().close(); }
  ok(PE.length === 0, 'no page error', PE);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
await br.close(); h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
