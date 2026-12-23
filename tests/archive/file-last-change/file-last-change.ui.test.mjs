// file-last-change.ui.test.mjs (page + server): opening a patient file loads its history once the file itself has arrived, so the «آخرین تغییر» line
// and the history count are always shown. Before, the history was asked for on a 50 ms timer that only fired if the file had already loaded;
// on a slower network the line never appeared. The file's own request is slowed here to prove it.
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
try {
  const nm = 'بیمار آخرین تغییر', id = await h.add(nm); await h.plan(id, nm);
  for (const role of ['staff', 'consultant']) {
    const c = await br.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort());
    let evReq = 0;
    await c.route(u => true, async r => { const b = r.request().postData() || ''; if (/"action":"events"/.test(b)) evReq++; if (/"action":"get"/.test(b)) await W(400); return r.continue() });
    const p = await c.newPage(); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000);
    await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
    await p.evaluate(([i, n]) => openFile(i, n), [id, nm]); await W(3000);
    const r = await p.evaluate(() => ({ ev: !!(currentPatientFile && Array.isArray(currentPatientFile.ev)), last: (document.querySelector('#pfBody .evlast') || {}).textContent || '' }));
    ok(evReq >= 1, role + ': the file history is asked for after the file arrives (slow file request)', evReq);
    ok(r.ev && /آخرین تغییر/.test(r.last), role + ': the «آخرین تغییر» line is shown', r);
    await c.close() }
} catch (e) { ok(false, 'error', e && e.stack) } finally { await br.close(); await h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
