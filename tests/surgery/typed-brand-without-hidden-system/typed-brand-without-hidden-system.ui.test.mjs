// typed-brand-without-hidden-system.ui.test.mjs: implant window — a brand typed by hand is recorded without the system of the brand shown before it; a typed brand already stored with a system keeps it while its name is not changed.
// Run: node scripts/run-test.mjs tests/surgery/typed-brand-without-hidden-system/typed-brand-without-hidden-system.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const { markPlanWorks } = await import(new URL('../../harness/mark-plan-works.mjs', import.meta.url).href);
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const PE = []; const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const h = await A.start();
await h.call('manager', 'settings', { settings: { catalog: [{ b: 'IZEN', sys: '', g: 'ko', d: ['4', '4.5'], l: ['8', '10', '11.5'], h: [] }, { b: 'Dentium', sys: 'SuperLine', g: 'ko', d: ['4', '4.5'], l: ['8', '10'], h: [] }, { b: 'JD', sys: 'Plus', g: 'it', d: ['3.7', '4.3'], l: ['8', '10'], h: [] }, { b: 'JD', sys: 'Icon', g: 'it', d: ['3.7', '4.3'], l: ['8', '10'], h: [] }] } });
const id = await h.add('نمونه برند'); await h.plan(id, 'نمونه برند'); await h.confirm(id, 'نمونه برند', 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, 'نمونه برند', 'surg', h.today(), tk.id);
await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 90000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  const c = await br.newContext({ viewport: { width: 1180, height: 820 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="surgery"]'); await p.fill('#lg_pw', A.PW.surgery); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  await h.must('inventory', 'invMove', { type: 'in', spec: { kind: 'fix', b: 'BrandX', sys: '', d: '4', l: '10' }, n: 5, price: 100, sendId: uuid() });
  await p.evaluate(id => { try { localStorage.removeItem(getSurgeryDraftKey(id)) } catch (e) { } openSurg(queueItems.find(x => x.id === id)) }, id); await W(1200); await p.evaluate(() => pollInv(true));
  await markPlanWorks(p); const K = await p.evaluate(() => Object.keys(surgeryDay.s.imp.sel).filter(k => surgeryDay.s.imp.sel[k] && isTooth(k)));
  const open = async k => { await p.evaluate(k => openImp(k, 'imp'), k); await W(300) }, stored = k => p.evaluate(k => surgeryDay.imp[k], k), save = async () => { await p.click('#impOk'); await W(500) }, line = () => p.evaluate(() => document.getElementById('impStock').hidden ? '' : document.getElementById('impStock').textContent);
  const choose = async re => { await p.evaluate(src => { const S = document.getElementById('imp_cat'), o = [...S.options].find(o => new RegExp(src).test(o.textContent)); S.value = o.value; S.dispatchEvent(new Event('change', { bubbles: true })) }, re); await W(200) };
  const size = async (d, l) => { await p.fill('#imp_d', d); await p.fill('#imp_l', l); await p.evaluate(() => showImplantStock()) };
  await open(K[0]); await choose('^JD · Plus'); await p.evaluate(() => { for (const id of ['imp_dS', 'imp_lS']) { const s = document.getElementById(id); s.selectedIndex = 1; s.dispatchEvent(new Event('change', { bubbles: true })) } }); await save(); ok((await stored(K[0])).sys === 'Plus', 'a listed brand is stored with its system', await stored(K[0]));
  await open(K[0]); await choose('نوشتن دستی'); await p.fill('#imp_b', 'BrandX'); await size('4', '10'); ok(/۵/.test(await line()), 'the stock line reads the item of the typed brand', await line()); await save();
  let m = await stored(K[0]); ok(m.b === 'BrandX' && m.sys === '' && m.d === '4' && m.l === '10', 'the same tooth changed to a typed brand: no system of the earlier brand', m);
  await open(K[1]); await choose('^JD · Icon'); await choose('نوشتن دستی'); await p.fill('#imp_b', 'BrandX'); await size('4', '10'); await save(); m = await stored(K[1]); ok(m.b === 'BrandX' && m.sys === '', 'a new tooth: the same', m);
  await p.evaluate(k => { surgeryDay.imp[k] = Object.assign({}, surgeryDay.imp[k], { b: 'BrandY', sys: 'S1' }) }, K[1]); await open(K[1]); await save(); m = await stored(K[1]); ok(m.b === 'BrandY' && m.sys === 'S1', 'a stored typed brand opened and saved again keeps its own system', m);
  await open(K[1]); await p.fill('#imp_b', 'BrandZ'); await save(); m = await stored(K[1]); ok(m.b === 'BrandZ' && m.sys === '', 'another name typed over it: the system is gone', m);
  ok(!PE.length, 'no page errors', PE);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 700)); bad++ }
await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
