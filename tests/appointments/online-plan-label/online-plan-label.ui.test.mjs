// online-plan-label.ui.test.mjs (page): the tick «طرح درمان آنلاین» of a surgery appointment says what it means — the plan was written without the patient being
// present — in the appointment sheet and on the card, on a phone and on a computer. Nothing else changes: the tick is stored as before.
// Run: WORKER=<bundle> node online-plan-label.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
import { start, PW } from '../../harness/audit/A.mjs';
let bad = 0; const PE = [], W = ms => new Promise(r => setTimeout(r, ms)), ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const h = await start(), id = await h.add('بیمار آنلاین'); await h.plan(id, 'بیمار آنلاین'); await h.confirm(id, 'بیمار آنلاین', 'book'); await h.appt(id, 'بیمار آنلاین', 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
const ap = () => h.sql(`select id, onl from appts where plan='${id}' and st='set'`)[0], aid = ap().id;
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const vw of [390, 1366]) { h.sql(`update appts set onl='0' where id='${aid}'`);
  const c = await br.newContext({ viewport: { width: vw, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', PW.staff); await p.click('#lgGo'); await W(3000); await p.evaluate(() => { document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()); $('tabCal').click() }); await W(1500);
  await p.evaluate(a => [...document.querySelectorAll(`[data-aedit="${a}"]`)].find(x => x.closest('.item').offsetParent).click(), aid); await W(800);
  const s = await p.evaluate(() => { const l = $('apOnlW'), r = l.getBoundingClientRect(), q = $('ap_onl').getBoundingClientRect(); return { t: l.innerText.replace(/\s+/g, ' ').trim(), hid: l.hidden, in: r.left >= 0 && r.right <= innerWidth && l.scrollWidth <= l.clientWidth + 1, box: Math.round(q.width) } });
  if (process.env.SHOT) { await p.evaluate(() => $('apOnlW').scrollIntoView({ block: 'center' })); await p.screenshot({ path: process.env.SHOT + '/online-sheet-' + vw + '.png' }) }
  ok(!s.hid && /طرح درمان آنلاین/.test(s.t) && /بدون حضور بیمار/.test(s.t) && s.in && s.box === 20, vw + ' the sheet explains the tick', s);
  await p.click('#apOnlW'); await p.click('#apSave'); await W(2000); ok(ap().onl === '1', vw + ' the tick is stored as before', ap());
  const k = await p.evaluate(a => { const i = [...document.querySelectorAll('.item.appt')].find(x => x.offsetParent && x.querySelector(`[data-aedit="${a}"]`)), l = i && [...i.querySelectorAll('.pill')].find(x => /آنلاین/.test(x.textContent)); if (!l) return null; const T = [...i.querySelectorAll('.row1 .meta')].flatMap(e => { const g = document.createRange(); g.selectNodeContents(e); return [...g.getClientRects()] }), hit = [...i.querySelectorAll('.pill')].some(z => { const r = z.getBoundingClientRect(); return T.some(q => q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1) }); return { t: i.querySelector('.row1').innerText.replace(/\s+/g, ' '), in: !hit, page: document.documentElement.scrollWidth <= innerWidth } }, aid);
  if (process.env.SHOT) { await p.evaluate(() => [...document.querySelectorAll('.item.appt')].find(x => x.offsetParent).scrollIntoView({ block: 'center' })); await p.screenshot({ path: process.env.SHOT + '/online-card-' + vw + '.png' }) }
  ok(k && /طرح آنلاین دارد/.test(k.t) && /بدون حضور بیمار/.test(k.t) && k.in && k.page, vw + ' the card says it too, and nothing on it overlaps', k); await c.close() }
ok(!PE.length, 'no page errors', PE); await br.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
