// decimal-rates.ui.test.mjs (page + server): rates and hours with a decimal part keep it in the finance forms.
//  A) «تنظیمات مالی ← عمومی»: the stored rates are shown exactly, an untouched save changes nothing, «۷٫۵» / «7.5» / «۷/۵» is 7.5;
//  B) payroll: the overtime hours are shown exactly and «۷٫۵» is 7.5 hours;
//  C) a percent typed as «۷٫۵» in the doctor-share sheet is 7.5, not 75;
//  D) the invoice quantity and the discount percents of a paper file: the same; an amount typed with separators stays whole.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [];
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const part = async (name, f) => { try { await f() } catch (e) { bad++; console.log('ERR ' + name, String(e && e.stack || e).slice(0, 700)) } };
const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss().catch(() => { }));
await p.goto(h.url); await p.click('[data-lrole="accountant"]'); await p.fill('#lg_pw', A.PW.accountant); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
const K = ['vatRate', 'insEmp', 'insEr', 'taxRate', 'otRate', 'stdHours'], cat = async () => (await h.must('accountant', 'finCatalog', {})).set, pick = s => K.map(k => s[k]).join();
const form = async () => { await p.evaluate(async () => { showView('fin'); await loadFinanceCatalog(true); financeState.sec = 'set'; financeState.stab = 'gen'; await renderFinancePanel() }); await W(1200) };
const save = async () => { await p.evaluate(() => $('gsSave').click()); await W(1500) };

await part('A', async () => {
  const s0 = await cat(); ok(s0.otRate === 1.4, 'the stored factor is 1.4', s0); await form();
  const v = await p.inputValue('#gs_otRate'); ok(v === '۱.۴', 'the form shows ۱.۴', v); await save(); ok(pick(await cat()) === pick(s0), 'saved without a change: every rate stays', [pick(await cat()), pick(s0)]);
  for (const [t, n] of [['۷٫۵', 7.5], ['7.5', 7.5], ['۷/۵', 7.5], ['۸', 8]]) { await form(); await p.fill('#gs_insEmp', t); await save(); const s = await cat(); ok(s.insEmp === n && s.otRate === 1.4, 'typed ' + t + ': ' + n, s) }
  await form(); await p.fill('#gs_insEmp', '7'); await save() });

await part('B', async () => {
  await h.must('accountant', 'finCatSave', { t: 'emp', x: { name: 'کارمند آزمایشی', base: 0, hourly: 500000, allow: 0, insured: false } });
  const pay = async () => { await p.evaluate(() => { financeState.sec = 'emp'; return renderFinancePanel() }); await W(1200) }, val = () => p.inputValue('[data-pr="otH"]'), row = () => p.evaluate(() => ({ h: financeState.prows[0].otH, ot: financeState.prows[0].ot }));
  const set = async t => { await p.fill('[data-pr="otH"]', t); await p.evaluate(() => { document.querySelector('[data-pr="otH"]').dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('[data-prsave="0"]').click() }); await W(1800) };
  await pay(); await set('10'); let r = await row(); ok(r.ot === 7000000, '10 hours × 500,000 × 1.4 = 7,000,000', r);
  await set('۷٫۵'); r = await row(); ok(r.h === 7.5 && r.ot === 5250000 && (await val()) === '۷.۵', '«۷٫۵» is 7.5 hours, shown as ۷.۵', { r, v: await val() });
  const t = await p.evaluate(() => [...document.querySelectorAll('p.note')].map(x => x.textContent).find(x => /اضافه‌کار = /.test(x)) || ''); ok(/× ۱\.۴\./.test(t), 'the note shows the factor ۱.۴', t) });

await part('C', async () => {
  const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="manager"]'); await p.fill('#lg_pw', A.PW.manager); await p.click('#lgGo'); await W(3000); await p.evaluate(() => { document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()); $('m43Open').click() }); await W(1500);
  await p.evaluate(() => document.querySelector('[data-m43t="share"]').click()); await W(500); const svc = await p.evaluate(() => document.querySelector('[data-m43row]').dataset.m43row), row = `[data-m43row="${svc}"] `;
  await p.selectOption(row + '[data-m43m]', 'p'); await p.fill(row + '[data-m43v]', '۷٫۵'); await p.evaluate(() => $('m43Save').click()); await W(2500);
  const r = h.sql(`select mode, val from fin_share where svc='${svc}' and payee='*'`); ok(r.length === 1 && r[0].mode === 'p' && r[0].val === 7.5, 'a share of «۷٫۵» percent is 7.5', r); await c.close() });

await part('D', async () => {
  const q = await p.evaluate(async () => { await openInvoiceForm({}); const x = financeState.cat.svc.find(z => z.active); financeState.inv.lines = [{ svc: x.id, payee: '', qty: 1, init: '' }]; renderInvoiceForm(); const i = document.querySelector('[data-fil="qty"]'); i.value = '۱٫۵'; i.dispatchEvent(new Event('change', { bubbles: true })); const o = { q: financeState.inv.lines[0].qty, v: document.querySelector('[data-fil="qty"]').value }; $('fiClose').click(); return o }); ok(q.q === 1.5 && q.v === '۱.۵', 'invoice quantity «۱٫۵» is 1.5', q);
  const d = await p.evaluate(() => { const keep = paperFile, type = (a, v) => { const i = document.createElement('input'); a(i); document.body.append(i); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.remove() }; const g = document.createElement('b'); g.id = 'a9gdo'; document.body.append(g);
    paperFile = { lines: [{ id: 'l1', ds: { c: { m: 'p', v: '' }, d: { m: 'a', v: '' } } }], gd: { m: 'p', v: '' }, disc: { c: {}, d: {} } }; try { type(i => { i.dataset.a8v = 'c'; i.dataset.l = 'l1' }, '۷٫۵'); type(i => { i.dataset.a8v = 'd'; i.dataset.l = 'l1' }, '۱,۲۵۰,۰۰۰'); type(i => { i.id = 'a9gd' }, '۷/۵'); return [paperFile.lines[0].ds.c.v, paperFile.lines[0].ds.d.v, paperFile.gd.v].join() } finally { paperFile = keep; g.remove() } }); ok(d === '7.5,1250000,7.5', 'paper file: a percent keeps its decimal part, an amount stays whole', d) });

ok(!PE.length, 'no page errors', PE); await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
