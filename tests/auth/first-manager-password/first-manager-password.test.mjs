// first-manager-password.test.mjs (page + server): first setup of a site with no manager (e.g. a new staging). The consultant's settings show
// «رمز ورود مدیر» only while no manager can log in (no shared manager password, no active manager account); the consultant sets it once,
// then the manager sets the surgery / inventory / lab passwords and every role logs in. Once set, the consultant no longer sees the box,
// and the server still refuses a consultant who tries. A manager personal account also hides it. The doctor still sees no password box.
// Run: WORKER=<bundle> node first-manager-password.test.mjs   (node scripts/run-test.mjs tests/auth/first-manager-password/first-manager-password.test.mjs)
import { freePort } from '../../harness/free-port.mjs';
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { DatabaseSync } from 'node:sqlite';
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const BE = path.resolve(here, '../../..');
const req = createRequire(process.env.NODE_TOOLS || path.join(BE, 'package.json')); const { chromium } = req('playwright-core');
let bad = 0; const J = x => String(JSON.stringify(x)).slice(0, 400); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const SHOT = process.env.SHOTS || path.join(os.tmpdir(), 'stgpw-shots'); fs.mkdirSync(SHOT, { recursive: true });
const PW = { consultant: 'tcons7xx', staff: 'tstaff7x', doctor: 'tdoc7xxx', manager: 'tmgr7xxxx', surgery: 'tsurg7xx', inventory: 'tinv7xxx', lab: 'tlab7xxx' };
const H = pw => crypto.createHash('sha256').update('ipk|' + pw).digest('hex');
let srv, br;
const start = async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stgpw-')), app = path.join(dir, 'app'); fs.mkdirSync(app); fs.copyFileSync(process.env.WORKER, path.join(app, 'worker.js'));
  const port = await freePort(), db = path.join(dir, 'd.db'), url = `http://127.0.0.1:${port}/`;
  const s = spawn(process.execPath, ['--no-warnings', path.join(BE, 'ops/iran-server/server.mjs')], { env: { ...process.env, APP_DIR: app, DB_FILE: db, RUN_DIR: dir, PORT: String(port), HOST: '127.0.0.1', IMPORT_KEY: '', BACKUP_HASH: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; s.stdout.on('data', d => log += d); s.stderr.on('data', d => log += d); for (let i = 0; i < 150 && !/listening/.test(log); i++) await W(100);
  await fetch(url, { method: 'POST', body: '{"action":"ping"}', headers: { 'Content-Type': 'application/json' } });
  const d = new DatabaseSync(db); for (const r of ['consultant', 'staff', 'doctor']) d.prepare("INSERT OR REPLACE INTO kv (k,v,t) VALUES (?,?,0)").run('pw:' + r, H(PW[r])); d.close();
  return { s, db, url } };
const can = async (url, pw) => { const j = await (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'settings', password: pw }) })).json(); return j.error !== 'auth' };
const call = async (url, pw, action, body = {}) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: pw, ...body }) })).json();
try {
  br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const PE = [];
  const page = async (url, role, vw = 1400, vh = 900, dark = false) => { const c = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', colorScheme: dark ? 'dark' : 'light' }); const p = await c.newPage();
    p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss());
    await p.goto(url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', PW[role]); await p.click('#lgGo'); await W(2500);
    await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(e => e.remove())); if (dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark' });
    await p.evaluate(() => document.getElementById('tabSet').click()); await W(1500); return { c, p } };
  const box = p => p.evaluate(() => { const i = document.getElementById('set_mgrpw'), l = i && i.closest('label'), n = document.getElementById('set_mgrpwN');
    return { shown: !!l && l.offsetParent !== null && getComputedStyle(l).display !== 'none', note: n && n.offsetParent !== null ? n.textContent : '' } });
  // ---- a new site: only consultant, reception and doctor have passwords
  ({ s: srv, ...globalThis.A } = await start()); const { db, url } = globalThis.A;
  ok(!(await can(url, PW.manager)), 'at first nobody can log in as manager');
  for (const [vw, vh, dark] of [[375, 812, false], [375, 812, true], [1400, 900, false]]) {
    const { c, p } = await page(url, 'consultant', vw, vh, dark); const b = await box(p);
    ok(b.shown && /هنوز رمزی برای مدیر تعیین نشده/.test(b.note), `${vw}x${vh}${dark ? ' dark' : ''}: consultant's settings show «رمز ورود مدیر» while no manager can log in`, b);
    await p.evaluate(() => document.getElementById('set_mgrpw').scrollIntoView({ block: 'center' })); await W(200); await p.screenshot({ path: path.join(SHOT, `consultant-${vw}${dark ? '-dark' : ''}.png`) });
    if (vw === 1400) { await p.fill('#set_mgrpw', PW.manager); await p.evaluate(() => document.getElementById('sSave').click()); await W(2500);
      const m = await p.evaluate(() => document.getElementById('sMsg').textContent); ok(/ذخیره شد/.test(m), 'the consultant saves the manager password', m); }
    await c.close(); }
  ok(await can(url, PW.manager), '… and the manager can log in with it');
  { const { c, p } = await page(url, 'consultant'); const b = await box(p); ok(!b.shown && !b.note, 'once set, the consultant no longer sees the box', b); await c.close(); }
  { const j = await call(url, PW.consultant, 'settings', { settings: { mgrPw: 'tother7xx' } }); ok(!j.ok && /مدیر/.test(j.error || ''), 'the server still refuses a consultant who tries to change it', j);
    ok(await can(url, PW.manager) && !(await can(url, 'tother7xx')), '… the manager password is unchanged'); }
  // ---- the manager sets the three other shared passwords from settings
  { const { c, p } = await page(url, 'manager'); await p.evaluate(() => { document.getElementById('sSheet').hidden = true; document.getElementById('tabUsers').click() }); await W(2000);
    for (const [id, f, r] of [['ua_surgpw', 'surgPw', 'surgery'], ['ua_invpw', 'invPw', 'inventory'], ['ua_labpw', 'labPw', 'lab']]) { await p.fill('#' + id, PW[r]); await p.click(`[data-rolepw="${f}"]`); await W(1500);
      const m = await p.evaluate(() => document.getElementById('uaRoleMsg').textContent); ok(/عوض شد/.test(m), 'the manager sets the ' + r + ' password («کاربران»)', m) }
    await c.close(); }
  for (const r of ['surgery', 'inventory', 'lab', 'manager', 'consultant', 'staff', 'doctor']) ok(await can(url, PW[r]), r + ' can log in');
  { const s = new DatabaseSync(db); const n = s.prepare("SELECT COUNT(*) n FROM kv WHERE k IN ('pw:manager','pw:surgery','pw:inventory','pw:lab')").get().n; s.close(); ok(n === 4, 'four new password rows (hashed)', n) }
  { const { c, p } = await page(url, 'doctor'); const b = await box(p); ok(!b.shown, 'the doctor still sees no password box', b); await c.close(); }
  srv.kill();
  // ---- a site with a manager personal account but no shared manager password: the box stays hidden
  ({ s: srv, ...globalThis.B } = await start()); { const { db: db2, url: url2 } = globalThis.B;
    const s = new DatabaseSync(db2); const cols = s.prepare("PRAGMA table_info(users)").all().map(c => c.name);
    const row = { id: 'u-stgpw', name: 'مدیر نمونه', role: 'manager', active: 1, ph: H('tmgrp7xxx'), pk: '' }; const k = cols.filter(c => c in row);
    s.prepare(`INSERT INTO users (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(c => row[c])); s.close();
    const { c, p } = await page(url2, 'consultant'); const b = await box(p); ok(!b.shown, 'with an active manager account (no shared password), the consultant does not see the box', b); await c.close();
    const j = await call(url2, PW.consultant, 'settings', { settings: { mgrPw: 'tother7xx' } }); ok(!j.ok, '… and the server refuses it', j); }
  ok(PE.length === 0, 'no page errors', PE.slice(0, 5));
} catch (e) { ok(false, 'test crashed: ' + (e && e.stack || e)) }
finally { try { br && await br.close() } catch (e) { } try { srv && srv.kill() } catch (e) { } }
console.log(bad ? `\n${bad} FAILED` : '\nALL OK'); process.exit(bad ? 1 : 0);
