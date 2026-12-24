// reload-load-order.ui.test.mjs (page): a page reloaded with a plan / the surgery sheet open is drawn while its later scripts are still loading. Nothing it calls
// may be missing then, also not inside a try / catch: every ReferenceError of the page's own scripts is caught by the debugger (owner, 2026-12-22: setAllOnXBrandTitles, mountConsultantMoreButton)
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 1500))); if (!c) bad++ };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const run = async (role, id, open) => { const c = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); const E = new Map(); p.on('dialog', d => d.accept());
  const s = await c.newCDPSession(p); await s.send('Emulation.setCPUThrottlingRate', { rate: 3 }) /* a slow tablet: more is drawn between two scripts */; await s.send('Debugger.enable'); await s.send('Debugger.setPauseOnExceptions', { state: 'all' });
  s.on('Debugger.paused', async e => { const d = String((e.data && e.data.description) || ''); if (/^ReferenceError/.test(d)) E.set(d.split('\n')[0], (e.callFrames || []).slice(0, 3).map(f => f.functionName).join(' < ')); await s.send('Debugger.resume').catch(() => { }) });
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); if (open) { await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); await open(p, id); }
  const view = () => p.evaluate(() => [...document.querySelectorAll('[id^="view"]')].filter(x => !x.hidden).map(x => x.id).join()); const v0 = await view(); await p.reload(); await W(3500);
  const v1 = await view(); await c.close(); return { E: [...E], v0, v1 } };
const openPlan = async (p, id) => { await p.evaluate(() => pollQueue(true)); await W(2000); await p.evaluate(() => { showView('queue'); renderQueue() }); await W(300); await p.click(`[data-qopen="${id}"]`); await W(1800);
  await p.evaluate(() => { const S = getActiveSections(); S.aox.sel = { '0:6': true }; rerenderPlanSection('aox'); markPlanChanged(); recalcPlanForm() }); await W(800) };
try {
  const nm = 'بیمار بارگذاری دوباره', id = await h.add(nm); await h.plan(id, nm);
  const R = await Promise.all([['consultant', openPlan], ['staff'], ['doctor'], ['surgery'], ['manager'], ['lab'], ['acct']].filter(x => A.PW[x[0]]).map(async ([r, o]) => { try { return [r, await run(r, id, o)] } catch (e) { return [r, { err: String(e.message).slice(0, 300) }] } }));
  for (const [r, x] of R) ok(!x.err && !x.E.length, r + ': no missing name while loading or after a reload (' + x.v0 + ' → ' + x.v1 + ')', x.err || x.E);
  const c = Object.fromEntries(R).consultant; ok(c && /viewForm/.test(c.v0 || ''), 'a plan was open before the reload', c && c.v0);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await b.close(); await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
