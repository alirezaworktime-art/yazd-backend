// settlement-previous-note.ui.test.mjs (page), work item fa1 R-pcprev-note — reception's «تعیین تکلیف مالی» sheet (openPostConfirm, #pcSheet): the yellow note #pcPrev
// («برای این بیمار قبلاً ثبت شده: ... فقط مانده‌ی نقد پیشنهاد شد.», loadRegisteredPaymentsIntoSheet) was squeezed to one thin line and its text ran out under the box
// (light and dark): the sheet's .in is a scrolling flex column and .msg has an explicit min-height, so a .msg there shrank below its text.
// Checks, desktop 1400px and phone 375px, light and dark theme: the note's text (Range box) is fully inside the note box, nothing hidden
// (scrollHeight), the note does not overlap the next box; the same for a long message in #pcMsg and for .msg / .msg.err / .msg.ok / .msg.warn in
// another tall sheet (createSheet); an empty .msg keeps its one-line height; no horizontal page scroll, no page errors. (The sticky button bar at the bottom of a sheet may float over a box while scrolling: not counted.)
// Run: WORKER=<bundle> node settlement-previous-note.ui.test.mjs   (node scripts/run-test.mjs tests/finance/settlement-previous-note/settlement-previous-note.ui.test.mjs)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A;
let bad = 0; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await A.start(); const M = 1e6;
const pay = (id, amount) => h.must('consultant', 'payAdd', { id, pid: uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'مشاور', note: '' }, sendId: uuid() });
const SHOT = process.env.SHOTS || join(tmpdir(), 'fa1r-shots'); try { mkdirSync(SHOT, { recursive: true }) } catch (e) {}
// one box: its text (Range) inside its padding box, nothing hidden, not over the next sibling
const fit = sel => [...document.querySelectorAll(sel)].filter(e => e.offsetParent && e.textContent.trim()).map(e => {
  const R = e.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(), nx = e.nextElementSibling, N = nx && nx.offsetParent && getComputedStyle(nx).position !== 'sticky' ? nx.getBoundingClientRect() : null;
  const out = []; if (t.top < R.top - 0.5 || t.bottom > R.bottom + 0.5) out.push(['text out of box', Math.round(t.top - R.top), Math.round(R.bottom - t.bottom)]);
  if (t.left < R.left - 0.5 || t.right > R.right + 0.5) out.push(['text out of box sideways']);
  if (e.scrollHeight > e.clientHeight + 1) out.push(['hidden', e.scrollHeight, e.clientHeight]);
  if (N && N.height && N.top < R.bottom - 0.5 && N.bottom > R.top) out.push(['over next box', nx.id || nx.className]);
  return { id: e.id || e.className, h: Math.round(R.height), th: Math.round(t.height), out } });
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  const nm = 'بیمار یادداشت قبلی', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); await pay(id, 5 * M); await pay(id, 2 * M);
  for (const dark of [false, true]) for (const [vw, vh] of [[1400, 900], [375, 812]]) {
    const tag = (dark ? 'dark ' : 'light ') + vw, PE = [];
    const c = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: dark ? 'dark' : 'light' }); await c.route(/googleapis|gstatic/, r => r.abort());
    const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.dismiss());
    await p.goto(h.url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', A.PW.staff); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
    await p.evaluate(t => { document.documentElement.dataset.theme = t }, dark ? 'dark' : 'light');
    await p.evaluate(async id => { const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})) }, id); await W(2500);
    const s0 = await p.evaluate(() => { const n = document.getElementById('pcPrev'), I = document.querySelector('#pcSheet .in'); return { note: n ? n.textContent : '', vis: !!(n && n.offsetParent), tall: I ? I.scrollHeight > I.clientHeight : false } });
    ok(s0.vis && /قبلاً ثبت شده/.test(s0.note) && /۷٬?۰۰۰٬?۰۰۰|7,000,000|۷,۰۰۰,۰۰۰/.test(s0.note), tag + ': the note #pcPrev is shown with the 7,000,000 already paid', s0);
    if (vw > 500) ok(s0.tall, tag + ': the sheet scrolls (the case where the note was squeezed)', s0);
    const m1 = await p.evaluate(fit, '#pcPrev');
    ok(m1.length === 1 && !m1[0].out.length && m1[0].h >= m1[0].th, tag + ': the note\'s whole text is inside its box', m1);
    await p.locator('#pcPrev').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOT, 'pcprev-' + tag.replace(' ', '-') + '.png') });
    // a long message under the list (#pcMsg) in the same sheet, and an empty .msg keeps one line
    const e0 = await p.evaluate(() => { const m = document.getElementById('pcMsg'); return m ? Math.round(m.getBoundingClientRect().height) : -1 });
    ok(e0 >= 10 && e0 <= 30, tag + ': empty #pcMsg keeps its one-line height', e0);
    await p.evaluate(() => { const m = document.getElementById('pcMsg'); m.className = 'msg err'; m.textContent = 'ثبت انجام نشد: ' + 'مبلغ نقد با مانده‌ی طرح نمی‌خواند؛ دوباره بررسی کنید و اگر لازم است با مدیر هماهنگ کنید. '.repeat(3) });
    const m2 = await p.evaluate(fit, '#pcSheet .in>.msg');
    ok(m2.length === 2 && m2.every(x => !x.out.length), tag + ': #pcPrev and a long #pcMsg fully inside their boxes', m2);
    // another tall sheet (createSheet) with every kind of .msg
    await p.evaluate(() => { const L = 'این یک پیام طولانی برای آزمایش است که باید کامل در کادر خودش دیده شود و بیرون نزند. '.repeat(3);
      const s = createSheet('fa1rSheet', '<h3>آزمایش</h3>' + '<div class="fields"><label class="f">فیلد<input></label></div>'.repeat(14) + ['msg', 'msg err', 'msg ok', 'msg warn'].map((k, i) => `<div class="${k}" id="fa1rM${i}">${L}</div>`).join('') + '<div class="msg" id="fa1rE"></div><div class="btns"><button class="btn" type="button">ذخیره</button></div>'); s.hidden = false });
    await W(300);
    const s3 = await p.evaluate(() => { const I = document.querySelector('#fa1rSheet .in'); return I.scrollHeight > I.clientHeight });
    ok(s3, tag + ': the test sheet scrolls', s3);
    const m3 = await p.evaluate(fit, '#fa1rSheet .in>.msg'), e3 = await p.evaluate(() => Math.round(document.getElementById('fa1rE').getBoundingClientRect().height));
    ok(m3.length === 4 && m3.every(x => !x.out.length), tag + ': .msg / err / ok / warn in a tall sheet fully inside their boxes', m3);
    ok(e3 >= 10 && e3 <= 30, tag + ': an empty .msg in a tall sheet keeps its one-line height', e3);
    await p.locator('#fa1rM3').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(SHOT, 'msgs-' + tag.replace(' ', '-') + '.png') });
    const sw = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    ok(sw[0] <= sw[1], tag + ': no horizontal page scroll', sw);
    ok(!PE.length, tag + ': no page errors', PE);
    await c.close() }
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 900)); bad++ }
await br.close(); h.stop(); console.log('shots: ' + SHOT); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
