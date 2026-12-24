// invoice-two-forms.ui.test.mjs (page): two accountants have the same invoice open; the later save is refused with a message, and «ویرایش» on the list behind it
// then opens the invoice as it is now (the first one's discount is in it). The same for the form «1». Run: WORKER=<bundle> node invoice-two-forms.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => { window.printHTML = () => { } }); return p };
const until = async f => { for (let i = 0; i < 40; i++) { if (await f()) return true; await W(250) } return false };
try {
  const nm = 'نمونه دو فرم', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  const svc = h.sql(`select id from fin_svc where name='معاینه'`)[0].id;
  const iv = (await h.must('accountant', 'finInvSave', { inv: { id: '', sendId: uuid(), day: h.today(), plan: id, lines: [{ svc, payee: 'py0', qty: 1, price: 1000000 }], discC: 0, discD: 0, parts: 0, note: '', pays: [] } })).id;
  const row = () => h.sql(`select discC, note from fin_inv where id='${iv}'`)[0], open = p => until(() => p.evaluate(() => !!$('fiSheet') && !$('fiSheet').hidden && !!$('fi_dc') && !!financeState.inv && !!financeState.inv.id));
  const list = async p => { await p.evaluate(async () => { showView('fin'); financeState.sec = 'inv'; await renderFinancePanel() }); await p.waitForSelector(`[data-fied="${iv}"]`) }, msg = p => p.evaluate(() => $('fiMsg').textContent);
  const a = await login('accountant'), b = await login('accountant');
  for (const p of [a, b]) { await list(p); await p.click(`[data-fied="${iv}"]`); await open(p); await W(800) }
  await a.fill('#fi_dc', '200000'); await a.click('#fiSave'); await until(() => a.evaluate(() => $('fiSheet').hidden)); ok(row().discC === 200000, 'the first one saves a discount', row());
  await b.fill('#fi_note', 'یادداشت'); await b.click('#fiSave'); await until(async () => /عوض شده|خطا/.test(await msg(b)));
  ok(/دوباره باز کنید/.test(await msg(b)) && row().discC === 200000 && !row().note, 'the older form is refused and says why', { m: await msg(b), r: row() });
  await b.click('#fiClose'); await b.click(`[data-fied="${iv}"]`); await open(b); await W(800); ok(await b.evaluate(() => readMoneyInput('fi_dc')) === 200000, 'opened again from the same list it shows the saved discount');
  await b.fill('#fi_note', 'یادداشت'); await b.click('#fiSave'); await until(() => b.evaluate(() => $('fiSheet').hidden)); ok(row().discC === 200000 && row().note === 'یادداشت', 'and saves with both changes', row());
  // ---- the form «1»
  for (const p of [a, b]) { await p.evaluate(id => openExcelEntryForm(id, getTehranDayIso()), id); await open(p); await W(500) }
  const at = () => h.sql(`select at from fin_inv where id='${iv}'`)[0].at, t0 = at(); await a.click('#fiSave'); await until(() => a.evaluate(() => $('fiSheet').hidden)); const t1 = at();
  await b.click('#fiSave'); await until(async () => /عوض شده|خطا/.test(await msg(b))); ok(t1 !== t0 && at() === t1 && /دوباره باز کنید/.test(await msg(b)), 'the form «1» is refused the same way', { t0, t1, m: await msg(b) });
  ok(PE.length === 0, 'no page error', PE);
} catch (e) { ok(false, 'exception ' + (e && e.stack || e)) }
await br.close(); h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
