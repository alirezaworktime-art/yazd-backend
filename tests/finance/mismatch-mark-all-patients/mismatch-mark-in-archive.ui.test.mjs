// mismatch-mark-in-archive.ui.test.mjs (page): the mark «مغایرت» of a patient who is on no cartable shows in the archive list, also right after a search, once, and
// nothing on the card overlaps, on a phone and on a computer.  Run: WORKER=<bundle> node mismatch-mark-in-archive.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
import { start, PW } from '../../harness/audit/A.mjs';
let bad = 0; const PE = [], W = ms => new Promise(r => setTimeout(r, ms)), ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const h = await start(), name = 'بیمار مغایرت آزمایشی', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
await h.must('staff', 'payAdd', { id, pay: { kind: 'chq', part: 's', amount: 1000000, due: h.today(), no: '4434567890123411', bank: 'ملی', ctype: 'sayad', payee: 'نگارین', note: '(مغایرت)' } });
h.sql(`update plans set queue='done', doneDay='2026-01-01' where id='${id}'`); h.sql(`delete from tasks where plan='${id}'`); h.sql(`delete from appts where plan='${id}'`);
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const vw of [390, 1366]) {
  const c = await br.newContext({ viewport: { width: vw, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', PW.staff); await p.click('#lgGo'); await W(3000); await p.evaluate(() => { document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()); $('tabList').click() }); await W(1500);
  await p.fill('#q', 'مغایرت آزمایشی'); await W(400);
  const k = await p.evaluate(i => { const it = [...document.querySelectorAll('#list .item')].find(x => x.querySelector(`[data-file="${i}"]`)); if (!it) return null; it.scrollIntoView({ block: 'center' }); const P = [...it.querySelectorAll('.m12p')], T = [...it.querySelector('.row1').children].map(e => e.getBoundingClientRect()), r = P[0] && P[0].getBoundingClientRect();
    const over = T.some((a, i) => T.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); return { n: P.length, t: P[0] && P[0].textContent, in: !!r && r.left >= 0 && r.right <= innerWidth, over, nm: Math.round(it.querySelector('.nm').getBoundingClientRect().height), page: document.documentElement.scrollWidth <= innerWidth } }, id);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/mismatch-' + vw + '.png' });
  ok(k && k.n === 1 && /مغایرت جراحی: مانده/.test(k.t) && k.in && !k.over && k.page && k.nm < 70, vw + ' the archive shows the mark once', k); await c.close() }
ok(!PE.length, 'no page errors', PE); await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
