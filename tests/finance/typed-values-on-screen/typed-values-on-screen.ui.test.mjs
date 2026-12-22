// typed-values-on-screen.ui.test.mjs: what the page shows and sends is what was typed and what is open now — percents with a Persian decimal sign,
// doctor shares not saved yet, the discharge line of the open file, the period of «گزارش پزشکان», and the invoice form of the lab ledger
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ }; const PE = [];
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async role => { const c = await b.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3200); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return { c, p } };
const part = async (t, f) => { try { await f() } catch (e) { console.log('ERR ' + t, e.stack.slice(0, 500)); bad++ } };
const { c, p } = await login('manager');
await part('shares', async () => {
  await p.evaluate(() => document.getElementById('m43Open').click()); await W(1800);
  const g = await p.evaluate(() => window.m43c.state().d), ir = g.svc.find(x => x.name === 'هزینه جراحی ایرانی'), D = g.payees.filter(x => x.kind === 'doctor' && x.active !== 0);
  const M = `#m43Body [data-m43row="${ir.id}"] [data-m43m]`, V = `#m43Body [data-m43row="${ir.id}"] [data-m43v]`, share = () => h.sql(`select mode, val from fin_share where svc='${ir.id}' and payee='${D[0].id}'`)[0] || {}, val = () => p.evaluate(s => document.querySelector(s).value, V);
  const who = i => p.click(`#m43Body [data-m43who="${D[i].id}"]`).then(() => W(400)), open = () => p.evaluate(() => { const s = document.getElementById('m4Sh'); return !!s && !s.hidden }), ans = async a => { if (await open()) await p.click(`#m4Sh [data-m4a="${a}"]`); await W(a === 'save' ? 4000 : 500) };
  const msg = () => p.evaluate(() => document.getElementById('m43Msg').textContent), live = () => p.evaluate(i => document.querySelector(`#m43Body [data-m43row="${i}"] [data-m43o]`).textContent.replace(/[^۰-۹]/g, ''), ir.id), fa = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  await who(0); await p.selectOption(M, 'p');
  for (const t of ['۲٫۵', '۲/۵', '۲,۵', '2.5']) { await p.fill(V, t); await W(100); ok(await live() === fa(Math.round(ir.price * .025)), `«${t}» percent shows the share of 2.5%`, await live()) }
  await p.fill(V, '۲٫۵٫۱'); await p.click('#m43Save'); await W(600); ok(share().val === undefined && /درست/.test(await msg()), 'two decimal points are refused', [share(), await msg()]);
  await p.fill(V, '۲٫۵'); await p.click('#m43Save'); await W(4000); ok(share().mode === 'p' && share().val === 2.5, '«۲٫۵» is stored as 2.5 percent', share());
  // unsaved values
  await who(1); ok(!(await open()), 'nothing typed: another doctor opens without a question'); await who(0);
  await p.fill(V, '30'); await who(1); ok(await open(), 'typed and not saved: another doctor asks first'); await ans('back'); ok(await val() === '30', '«انصراف»: the typed value stays', await val());
  await p.click('#m43Body [data-m43t="price"]'); await W(400); ok(await open(), 'another tab asks first'); await ans('back');
  await p.click('#m43Close'); await W(400); ok(await open(), '«بستن» asks first'); await ans('back'); ok(await p.evaluate(() => !document.getElementById('m43Sh').hidden), 'the window is still open');
  await p.keyboard.press('Escape'); await W(400); ok(await open(), 'Escape asks first'); await p.keyboard.press('Escape'); await W(400); ok(!(await open()) && await p.evaluate(() => !document.getElementById('m43Sh').hidden) && await val() === '30', 'Escape in the question stays in the window');
  await p.mouse.click(4, 4); await W(400); ok(await open() && await p.evaluate(() => !document.getElementById('m43Sh').hidden), 'a click outside asks first'); await ans('back');
  await who(1); await ans('save'); ok(share().val === 30 && await p.evaluate(i => m43c.state().who === i, D[1].id), '«بله»: saved, then the other doctor', share());
  await who(0); await p.fill(V, '150'); await who(1); await ans('save'); ok(share().val === 30 && await val() === '150' && /۱۰۰/.test(await msg()), '«بله» with a refused value: stays with the reason', await msg());
  await who(1); await ans('drop'); await who(0); ok(await val() === '30' && share().val === 30, '«خیر»: the stored value is back', await val());
  await p.click('#m43Close'); await W(300); ok(!(await open()) && await p.evaluate(() => document.getElementById('m43Sh').hidden), 'nothing changed: closes at once') });
await part('paper file percent', async () => {
  const r = await p.evaluate(() => { const o = A6, x = {}; try { A6 = { lines: [{ id: 'l1', k: 'imp', n: 1, teeth: ['UR6'], price: 1000000 }], disc: { c: { m: 'p', v: '' }, d: { m: 'a', v: '' } }, gd: { m: 'p', v: '' } };
    const put = (h, v) => { const d = document.createElement('div'); d.id = 'a6Root'; d.innerHTML = h; const e = document.getElementById('a6Root'); (e || document.body).appendChild(d); const i = d.querySelector('input'); i.value = v; try { i.dispatchEvent(new Event('input', { bubbles: true })) } catch (z) { } d.remove() };
    A6.lines[0].ds = { c: { m: 'p', v: '' } }; put('<div class="a8r"><input data-a8v="c" data-l="l1"></div>', '۲٫۵'); x.line = A6.lines[0].ds.c.v; put('<input id="a9gd"><b id="a9gdo"></b>', '۲/۵'); x.gd = A6.gd.v; put('<input data-a6dv="c">', '۲٫۵'); x.file = A6.disc.c.v } finally { A6 = o } return x });
  ok(r.line === '2.5' && r.gd === '2.5' && r.file === '2.5', 'paper file: the percent discounts of a line, of the file and of the clinic share read 2.5', r) });
await part('discharge line', async () => {
  const mk = async (name, rx) => { const id = await h.add(name); h.sql(`update plans set surg=json('${JSON.stringify({ sessions: [{ at: new Date().toISOString() }], ...(rx ? { dis: { at: new Date().toISOString(), by: 'x', rxc: rx } } : {}) })}') where id='${id}'`); return id };
  const a = await mk('ترخیص یک', '777111'), d = await mk('ترخیص دو', '888222'), n = await mk('بدون ترخیص', ''), txt = () => p.evaluate(() => (document.getElementById('m35Rx') || {}).textContent || '');
  const go = async (id, nm) => { await p.evaluate(([id, nm]) => { openFile(id, nm) }, [id, nm]); await W(1800); return txt() };
  ok(/۷۷۷۱۱۱/.test(await go(a, 'ترخیص یک')), 'file A shows its own code'); const t2 = await go(d, 'ترخیص دو'); ok(/۸۸۸۲۲۲/.test(t2) && !/۷۷۷۱۱۱/.test(t2), 'file B shows its own code', t2); const t3 = await go(n, 'بدون ترخیص'); ok(t3 === '', 'a file without discharge shows no discharge line', t3);
  await go(a, 'ترخیص یک'); await c.route('**/*', async r => { if (r.request().method() === 'POST' && (r.request().postData() || '').includes(d)) await W(1500); return r.continue() }); await p.evaluate(id => { openFile(id, 'ترخیص دو') }, d); await W(300); ok(await txt() === '', 'while B is loading, the line of A is gone', await txt()); await W(3500); await c.unroute('**/*'); await p.evaluate(() => { document.getElementById('pfSheet').hidden = true }) });
await part('period', async () => {
  const day = await p.evaluate(() => i2Range('t').from); await p.evaluate(() => goTile('dr')); await W(2500);
  await c.route('**/*', async r => { const t = r.request().postData() || ''; if (r.request().method() === 'POST' && /"drRep"/.test(t) && t.includes(`"from":"${day}"`)) await W(2500); return r.continue() });
  await p.click('[data-drpre="t"]'); await W(200); const pre = await p.evaluate(() => [...document.querySelectorAll('[data-drpre]')].map(x => x.dataset.drpre).find(k => k !== 't' && k !== 'c' && i2Range(k).from !== i2Range('t').from)); await p.click(`[data-drpre="${pre}"]`); await W(200);
  ok(await p.evaluate(() => !document.getElementById('drDayT') && /در حال بارگذاری/.test(document.getElementById('drRoot').innerText)), 'the old table is not shown under the new period'); await W(5000);
  const s = await p.evaluate(() => ({ d: [DR.d.from, DR.d.to], per: [DR.per.from, DR.per.to], busy: /در حال بارگذاری/.test(document.getElementById('drRoot').innerText) })); ok(JSON.stringify(s.d) === JSON.stringify(s.per) && !s.busy, 'the last chosen period is the one in the table', s); await c.unroute('**/*') });
await part('lab ledger', async () => {
  const L5 = (op, x) => h.must('lab', 'lab5', { op, ...x }), ac = (await L5('acctSave', { x: { name: 'کلینیک الف', kind: 'clinic', active: '1' } })).id, now = new Date().toISOString();
  h.sql(`insert into labs (id, name, data, created) values ('t-lab','بیمار لب','${JSON.stringify({ no: 501, acct: ac })}','${now}')`);
  await L5('madd', { lid: 't-lab', acct: ac, p: 1000000, q: 2, note: 'ردیف یک' }); const row = h.sql(`select id from lab_inv where acct='${ac}'`)[0].id;
  const { p: q } = await login('lab'); await q.evaluate(ac => { goTile('lab'); }, ac).catch(() => { }); await q.evaluate(ac => { const d = document.createElement('div'); d.id = 'tL'; document.body.appendChild(d); Object.assign(L6.mo, { v: 'moein', acct: ac }); return l5Ledger(d) }, ac); await W(1500);
  await q.fill('#tL #l6ft', 'فاکتور دی'); await q.fill('#tL #l6fdisc', '۳۰۰٬۰۰۰'); await q.fill('#tL #l6an', 'یادداشت'); await q.fill(`#tL [data-l6m="q"][data-id="${row}"]`, '۳'); await q.press(`#tL [data-l6m="q"][data-id="${row}"]`, 'Tab'); await W(1500);
  const f = await q.evaluate(() => ['l6ft', 'l6fdisc', 'l6an', 'l6fsum'].map(i => document.querySelector('#tL #' + i).value)); ok(f[0] === 'فاکتور دی' && f[1] === '۳۰۰٬۰۰۰' && f[2] === 'یادداشت' && /۳٬۰۰۰٬۰۰۰/.test(f[3]), 'after a row is edited the typed title, discount and note stay, the sum is new', f);
  await q.fill(`#tL [data-l6m="dpct"][data-id="${row}"]`, '۲٫۵'); await q.press(`#tL [data-l6m="dpct"][data-id="${row}"]`, 'Tab'); await W(1500); const r1 = h.sql(`select dpct, total from lab_inv where id='${row}'`)[0]; ok(r1.dpct === 2.5 && r1.total === 2925000, 'a row discount of «۲٫۵» percent is 2.5', r1);
  await q.fill(`#tL [data-l6m="q"][data-id="${row}"]`, '۴'); await q.press(`#tL [data-l6m="q"][data-id="${row}"]`, 'Tab'); await W(1500); const r2 = h.sql(`select dpct, total from lab_inv where id='${row}'`)[0]; ok(r2.dpct === 2.5 && r2.total === 3900000, 'and stays 2.5 when the count changes', r2);
  await q.evaluate(() => { l6Pref('mcols', { dpct: false }); return L6.mo.run() }); await W(800); await q.fill(`#tL [data-l6m="q"][data-id="${row}"]`, '۲'); await q.press(`#tL [data-l6m="q"][data-id="${row}"]`, 'Tab'); await W(1500); const r3 = h.sql(`select dpct, total from lab_inv where id='${row}'`)[0]; ok(r3.dpct === 2.5 && r3.total === 1950000, 'a hidden percent column keeps the row discount', r3);
  await q.evaluate(() => { l6Pref('mcols', {}); return L6.mo.run() }); await W(800); await q.fill(`#tL [data-l6m="q"][data-id="${row}"]`, '۴'); await q.press(`#tL [data-l6m="q"][data-id="${row}"]`, 'Tab'); await W(1500);
  await q.click('#tL #l6fmk'); await W(2000); const F = h.sql(`select title, sum, disc, total from lab_fac where acct='${ac}'`)[0] || {}; ok(F.title === 'فاکتور دی' && F.disc === 300000 && F.total === 3600000, 'the invoice is issued with the title and the discount', F);
  await q.evaluate(ac => { Object.assign(L6.mo, { v: 'moein', acct: ac }); return l5Ledger(document.getElementById('tL')) }, ac); await W(1200); ok(await q.evaluate(() => document.querySelector('#tL #l6ft').value === '' && document.querySelector('#tL #l6fdisc').value === '۰'), 'the next invoice starts with an empty form');
  await q.evaluate(() => { const s = document.querySelector('#tL #l6ao'); s.value = ''; document.querySelector('#tL #l6aon').value = '501' }); await q.fill('#tL #l6ft', 'عنوان'); await q.fill('#tL #l6ap', '500000'); await q.evaluate(() => { LB.items.push({ id: 't-lab', no: 501 }) }); await q.click('#tL #l6aok'); await W(1500);
  const m = await q.evaluate(() => ['l6ft', 'l6ap', 'l6aon'].map(i => document.querySelector('#tL #' + i).value)); ok(m[0] === 'عنوان' && m[1] === '' && m[2] === '', 'a recorded manual row clears its own fields only', m) });
ok(!PE.length, 'no page errors', PE.slice(0, 3)); await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
