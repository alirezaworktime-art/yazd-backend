// outsourcing-ui-isolated-run.test.mjs, work item fa1 Q-m27ui: department-outsourcing.ui.test.mjs failed outside the full regression («FAIL row menu has «برون‌سپاری دپارتمان» once», then a click
// timeout on [data-m27="out"]) on every date. Cause: not the date and not the page — the test starts its order with the old work type 990001,
// which a fresh site has not had since m36; only tests/harness/lab-old-shim.mjs creates it, and only reg-all loaded that shim (--import).
// Run alone (run-test.mjs / npm test) labStart answered «نوع کار را انتخاب کنید.», the order had no step, so no row menu item.
// This test runs department-outsourcing.ui.test.mjs exactly like run-test.mjs (sameday shim only, no lab-old-shim) at today's real clock and, with the night clock
// (tests/harness/night-clock.mjs: test, test server and browser shifted together), at Jalali month / year boundaries and Tehran night hours.
// Run: node scripts/run-test.mjs tests/lab/outsourcing-ui-isolated-run/outsourcing-ui-isolated-run.test.mjs
import { spawn } from 'node:child_process'; import url from 'node:url'; import path from 'node:path';
const T = url.fileURLToPath(new URL('../department-outsourcing/department-outsourcing.ui.test.mjs', import.meta.url)), CWD = url.fileURLToPath(new URL('../department-outsourcing/', import.meta.url));
const SAME = new URL('../../harness/same-day-shim.mjs', import.meta.url).href, NIGHT = new URL('../../harness/night-clock.mjs', import.meta.url).href;
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const run = at => new Promise(res => { const env = { ...process.env, WORKER: path.resolve(process.env.WORKER || 'dist/worker.mjs') }; delete env.NIGHT_OFF;
  if (at) { env.NIGHT_OFF = String(Date.parse(at) - Date.now()); env.NODE_OPTIONS = ((process.env.NODE_OPTIONS || '') + ' --import=' + NIGHT).trim(); }
  const p = spawn(process.execPath, ['--no-warnings', '--import', SAME, T], { cwd: CWD, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let o = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => o += d); p.on('close', c => res({ c, o: o.replace(/\r/g, '') })); });
// [label, UTC instant or '' for the real clock]
const C = [['real clock (today)', ''],
  ['1405/09/30 01:30 Tehran (last day of Azar; UTC still 1405/09/29)', '2026-12-20T22:00:00.000Z'],
  ['1405/10/01 00:10 Tehran (first day of Dey; UTC still 1405/09/30)', '2026-12-21T20:40:00.000Z'],
  ['1405/12/29 23:30 Tehran (last day of the year)', '2027-03-20T20:00:00.000Z'],
  ['1406/01/01 12:00 Tehran (new year)', '2027-03-21T08:30:00.000Z'],
  ['1405/07/01 03:00 Tehran (first day of the 30-day months)', '2026-09-22T23:30:00.000Z']];
for (let i = 0; i < C.length; i += 3) {
  const R = await Promise.all(C.slice(i, i + 3).map(([, at]) => run(at)));
  R.forEach((r, k) => { const [lab, at] = C[i + k], fails = r.o.split('\n').filter(l => /^FAIL|^ERR/.test(l));
    ok(r.c === 0 && /\nALL OK\n?$/.test(r.o) && !fails.length && /^ok {3}the order is started/m.test(r.o) && /^ok {3}row menu has «برون‌سپاری دپارتمان» once/m.test(r.o)
      && (!at || /^ok {3}night clock: server, test and browser on the same Tehran day/m.test(r.o)), 'department-outsourcing.ui.test.mjs alone (no lab-old-shim) ALL OK at ' + lab, fails.join(' | ') || r.o.slice(-700)); });
}
// ---- the two page races behind the random FAILs of department-outsourcing.ui.test.mjs, made certain: (1) the lab poll (pollLab, every 8 s after any change) redrew the
// list «دپارتمان‌های برون‌سپاری‌شده» and reset a status / date the user had chosen but not sent with «فیلتر» (and dropped the focus);
// (2) after «برگشت» from that list the workbench card kept «برون‌سپاری: …» until the next poll. Desktop 1400 px and phone 375 px, light and dark.
await import('../../harness/lab-old-shim.mjs');
const { h, A, W, chromium, mk } = await import('../../harness/browser/page-probe.mjs');
const SS = process.env.FA1Q_SHOTS || '';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  for (const [vw, cs] of [[1400, 'light'], [375, 'dark'], [1400, 'dark'], [375, 'light']]) {
    const tag = vw + 'px ' + cs, a = await mk('ب برون ' + vw + cs, true);
    const c = await b.newContext({ viewport: { width: vw, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: cs }); await c.route(/googleapis|gstatic/, r => r.abort());
    const p = await c.newPage(); const PE = []; p.on('pageerror', e => PE.push(e.message));
    await p.goto(h.url); await p.click('[data-lrole="lab"]'); await p.fill('#lg_pw', A.PW.lab); await p.click('#lgGo'); await W(3500); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
    const sid = h.sql(`select id from lab_step where lab='${a}' order by idx`)[0].id;
    ok((await h.call('lab', 'lab5', { lid: a, sid, op: 'out', co: 'شرکت ' + vw, note: '' })).ok, tag + ': outsourced (server)');
    await p.evaluate(() => goToLabSection('o/outs')); await W(2500);
    ok(await p.evaluate(co => [...document.querySelectorAll('.m27t tbody tr')].some(r => r.textContent.includes(co)), 'شرکت ' + vw), tag + ': the list shows it');
    await p.selectOption('#m27st', ''); await p.fill('#m27t', '۱۴۰۵/۱۲/۲۹'); await p.focus('#m27t');
    await p.evaluate(() => pollLab(true)); await W(2000);
    const st = await p.evaluate(() => ({ st: document.getElementById('m27st').value, t: document.getElementById('m27t').value, fo: (document.activeElement || {}).id }));
    ok(st.st === '' && st.t === '۱۴۰۵/۱۲/۲۹' && st.fo === 'm27t', tag + ': a poll keeps the unsent filter «همه», the typed date and the focus', st);
    if (SS) await p.screenshot({ path: `${SS}/fa1q-focus-${vw}-${cs}.png` });
    await p.keyboard.press('Escape'); await W(300); await p.evaluate(() => { const e = document.activeElement; if (e && e.blur) e.blur() }); await W(300);
    if (await p.evaluate(() => { const d = document.querySelector('.fx2dp'); return !!d && d.offsetParent !== null })) await p.mouse.click(5, 5); await W(300);
    await p.click('[data-m27go]'); await W(2000);
    ok(await p.evaluate(() => document.querySelectorAll('.m27t tbody tr').length >= 1), tag + ': «فیلتر» with «همه» and the date lists it');
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(ov <= 1, tag + ': no sideways scroll on the list', ov);
    if (SS) await p.screenshot({ path: `${SS}/fa1q-list-${vw}-${cs}.png` });
    await p.click(`[data-m27lb="${a}"]`); await W(500); await p.click('#uxAskOk'); await W(300);
    ok(JSON.parse(h.sql(`select data from labs where id='${a}'`)[0].data).outs[sid].st === 'back', tag + ': returned from the list (server)');
    await p.evaluate(() => goToLabSection('bench')); await W(1500);
    const bd = await p.evaluate(id => { const bt = document.querySelector(`#viewLab [data-l6b="more"][data-lid="${id}"]`), cd = bt && (bt.closest('.m36card') || bt.closest('tr')); return { card: !!cd, badge: !!(cd && cd.querySelector('.m27o')) } }, a);
    ok(bd.card && !bd.badge, tag + ': the workbench card has no old «برون‌سپاری» badge right after the return', bd);
    const ov2 = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(ov2 <= 1, tag + ': no sideways scroll on the workbench', ov2);
    if (SS) await p.screenshot({ path: `${SS}/fa1q-bench-${vw}-${cs}.png` });
    ok(PE.length === 0, tag + ': no page errors', PE); await c.close();
  }
} catch (e) { bad++; console.log('ERR', e.stack.slice(0, 700)) }
await b.close(); h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
