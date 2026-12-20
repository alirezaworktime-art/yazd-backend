// department-outsourcing.ui.test.mjs: «برون‌سپاری دپارتمان» from the workbench row menu, the badge, and the list «دپارتمان‌های برون‌سپاری‌شده». Run: node scripts/run-test.mjs tests/lab/department-outsourcing/department-outsourcing.ui.test.mjs
// fa1 Q: the order is started with the old work type 990001, which a fresh site no longer has (m36); only lab-old-shim makes it (and the referral).
// The full regression loads that shim with --import, run-test.mjs / npm test did not → labStart answered «نوع کار را انتخاب کنید.», the order had no
// step, the row menu had no «برون‌سپاری دپارتمان» and the click timed out (on any date). The test loads the shim itself now (same URL as --import:
// evaluated once), checks that the order really started, and with NIGHT_OFF (tests/harness/night-clock.mjs) the browser gets the same shifted clock
// (an init script like night-clock.mjs; Playwright's clock.install keeps the real time when the test's own Date is shifted into the past).
// Two races of the page showed up as random FAILs («همه» …, «badge gone …»), see fa1 Q in m27-like-lab-s-own.js: the lab poll redrew the list
// and reset an unsent filter; after «برگشت» from the list the workbench kept the old badge until the next poll.
import '../../harness/lab-old-shim.mjs';
import { h, A, W, chromium, mk } from '../../harness/browser/page-probe.mjs';
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const a = await mk('الف برون‌سپار', true);
ok(h.sql(`select st from labs where id='${a}'`)[0].st === 'making' && h.sql(`select count(*) n from lab_step where lab='${a}'`)[0].n > 0, 'the order is started (lab steps exist)', [h.sql(`select st from labs where id='${a}'`), h.sql(`select count(*) n from lab_step where lab='${a}'`)]);
const O = () => JSON.parse(h.sql(`select data from labs where id='${a}'`)[0].data).outs || {};
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const login = async (vw) => { const c = await b.newContext({ viewport: { width: vw, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); if (globalThis.__nightClock) await c.addInitScript(d => { const RD = Date; Date = class extends RD { constructor(...a) { if (a.length === 0) super(RD.now() + d); else super(...a) } static now() { return RD.now() + d } } }, globalThis.__nightClock); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.PE = []; p.on('pageerror', e => p.PE.push(e.message));
  await p.goto(h.url); await p.click('[data-lrole="lab"]'); await p.fill('#lg_pw', A.PW.lab); await p.click('#lgGo'); await W(3500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
const menu = async p => { await p.evaluate(id => { const bt = document.querySelector(`#viewLab [data-l6b="more"][data-lid="${id}"]`); bt.click() }, a); await W(600); return p.evaluate(() => { const s = document.getElementById('l6MenuSh'); return s && !s.hidden ? [...s.querySelectorAll('.l6mbtn button')].map(x => x.textContent.trim()) : null }) };
try {
  const p = await login(1500);
  if (globalThis.__nightClock) { const bd = await p.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(new Date())); ok(bd === h.today(), 'night clock: server, test and browser on the same Tehran day ' + h.today(), [bd, h.today()]); }
  ok(await p.evaluate(() => /---------- m27 \(/.test(document.documentElement.innerHTML)), 'm27 marker in the page');
  await p.evaluate(() => goToLabSection('bench')); await W(2500);
  ok(await p.evaluate(id => !!document.querySelector(`#viewLab [data-l6b="more"][data-lid="${id}"]`), a), 'the order is on the workbench');
  let m = await menu(p); ok(m && m.filter(x => x === 'برون‌سپاری دپارتمان').length === 1, 'row menu has «برون‌سپاری دپارتمان» once', m);
  await p.click('[data-m27="out"]'); await W(500);
  let f = await p.evaluate(() => { const s = document.getElementById('uxAskSh'); return s && !s.hidden ? { t: s.querySelector('h3').textContent, lbl: [...s.querySelectorAll('label')].map(l => l.childNodes[0].textContent.trim()), ok: document.getElementById('uxAskOk').textContent, mh: document.getElementById('l6MenuSh').hidden } : null });
  ok(f && /^برون‌سپاری «/.test(f.t) && f.lbl.length === 2 && /نام شرکت/.test(f.lbl[0]) && f.ok === 'ثبت برون‌سپاری' && f.mh, 'sheet: company + note', f);
  await p.click('#uxAskOk'); await W(1000); ok(!Object.keys(O()).length && await p.evaluate(() => { const t = document.getElementById('toast'); return !t.hidden && /نام شرکت/.test(t.textContent) }), 'empty company → message, nothing stored');
  await p.evaluate(() => document.querySelectorAll('.sheet').forEach(s => { s.hidden = true })); m = await menu(p); await p.click('[data-m27="out"]'); await W(500);
  await p.fill('#uxAskSh [data-ak="0"]', 'لابراتوار تاج'); await p.fill('#uxAskSh [data-ak="1"]', 'فریم'); await p.click('#uxAskOk'); await W(2800);
  const sid = Object.keys(O())[0]; ok(sid && O()[sid].co === 'لابراتوار تاج' && O()[sid].st === 'out', 'stored from the page', O());
  /* since m36 the workbench is cards: the badge is on the order's card */
  ok(await p.evaluate(id => { const bt = document.querySelector(`#viewLab [data-l6b="more"][data-lid="${id}"]`), cd = bt && bt.closest('.m36card'), pl = cd && cd.querySelector('.m27o'); return !!pl && /برون‌سپاری: لابراتوار تاج/.test(pl.textContent) }, a), 'the workbench row shows the badge in the department cell');
  await p.screenshot({ path: '/tmp/bench.png' });
  m = await menu(p); ok(m && m.includes('برگشت از برون‌سپاری (لابراتوار تاج)') && !m.includes('برون‌سپاری دپارتمان'), 'menu now offers the return', m); await p.evaluate(() => { document.getElementById('l6MenuSh').hidden = true });
  // ---- list
  ok(await p.evaluate(() => [...document.querySelectorAll('#viewLab [data-l5go],#viewLab nav button,#viewLab .l5nav button')].some(x => /کارهای بیرون‌سپرده/.test(x.textContent)) || /کارهای بیرون‌سپرده/.test(document.getElementById('viewLab').textContent)), 'side menu has the list');
  await p.evaluate(() => goToLabSection('o/outs')); await W(2500);
  let T = await p.evaluate(() => ({ th: [...document.querySelectorAll('.m27t thead th')].map(t => t.textContent), rows: [...document.querySelectorAll('.m27t tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ')) }));
  ok(T.th.slice(0, 9).join('|') === 'ردیف|نام شرکت|تاریخ ثبت|دپارتمان|سفارش|بیمار|ثبت‌کننده|وضعیت|توضیح' && T.rows.length === 1 && /لابراتوار تاج/.test(T.rows[0]) && /الف برون‌سپار/.test(T.rows[0]) && /نزد شرکت بیرونی/.test(T.rows[0]) && /فریم/.test(T.rows[0]), 'list table like Hani', T);
  await p.screenshot({ path: '/tmp/list.png' });
  await p.selectOption('#m27st', 'back'); await p.click('[data-m27go]'); await W(2000); ok(await p.evaluate(() => document.querySelectorAll('.m27t tbody tr').length === 0 && /موردی نیست/.test(document.getElementById('m27box').textContent)), 'filter «برگشته» → empty');
  await p.selectOption('#m27st', 'out'); await p.fill('#m27f', 'چرت'); await p.click('[data-m27go]'); await W(600); ok(await p.evaluate(() => { const t = document.getElementById('toast'); return !t.hidden && /تاریخ را/.test(t.textContent) }), 'bad date → message');
  await p.fill('#m27f', ''); await p.click('[data-m27go]'); await W(2000);
  await p.click('[data-m27lb]'); await W(500); await p.click('#uxAskOk'); await W(2500);
  ok(O()[sid].st === 'back' && h.sql(`select st from lab_step where id='${sid}'`)[0].st !== 'done', 'return from the list: marked back, step still open', O()[sid]);
  ok(await p.evaluate(() => document.querySelectorAll('.m27t tbody tr').length) === 0, 'it leaves the «نزد شرکت بیرونی» list');
  await p.selectOption('#m27st', ''); await p.click('[data-m27go]'); await W(2000); ok(await p.evaluate(() => { const r = document.querySelector('.m27t tbody tr'); return !!r && /برگشته/.test(r.textContent) && !r.querySelector('[data-m27lb]') }), '«همه» shows it as returned without the button');
  await p.evaluate(() => goToLabSection('bench')); await W(2500); ok(await p.evaluate(() => !document.querySelector('#viewLab .m27o')), 'badge gone from the workbench');
  // phone
  const q = await login(390); await q.evaluate(() => goToLabSection('o/outs')); await W(2500); ok(await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'phone: no sideways scroll on the list', await q.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])); await q.screenshot({ path: '/tmp/list-phone.png' });
  ok(p.PE.length === 0 && q.PE.length === 0, 'no page errors', [p.PE, q.PE]);
} catch (e) { bad++; console.log('ERR', e.stack.slice(0, 700)) }
await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
