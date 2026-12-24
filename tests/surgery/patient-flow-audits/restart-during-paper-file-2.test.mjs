// repro: a publish (service restart with a new bundle) while reception is typing a paper file. OLD=<bundle> NEW=<bundle> node restart-during-paper-file.test.mjs
import { freePort } from '../../harness/free-port.mjs';
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href);
const W = ms => new Promise(r => setTimeout(r, ms)); const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'au-')), app = path.join(dir, 'app'); fs.mkdirSync(app);
const port = await freePort(), db = path.join(dir, 'd.db'), clock = path.join(dir, 'clock'); fs.writeFileSync(clock, '0');
const url = `http://127.0.0.1:${port}/`; let p, log = '';
async function up(bundle) { fs.copyFileSync(bundle, path.join(app, 'worker.js')); log = '';
  p = spawn(process.execPath, ['--no-warnings', '--import', new URL('../../harness/same-day-shim.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), new URL('../../harness/audit/server-clock.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')], { env: { ...process.env, APP_DIR: app, DB_FILE: db, RUN_DIR: dir, PORT: String(port), HOST: '127.0.0.1', IMPORT_KEY: '', BACKUP_HASH: '', CLOCK: clock }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d); for (let i = 0; i < 150 && !/listening/.test(log); i++) await W(100) }
const call = async (role, action, body = {}) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: role ? A.PW[role] : undefined, ...body }) })).json();
await up(process.env.OLD); await call(null, 'ping');
{ const s = new DatabaseSync(db); for (const [r, pw] of Object.entries(A.PW)) s.prepare("INSERT OR REPLACE INTO kv (k, v, t) VALUES (?, ?, 0)").run('pw:' + r, sha('ipk|' + pw)); s.close() }
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const c = await br.newContext({ viewport: { width: 1180, height: 860 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, x => x.abort()); const pg = await c.newPage(); const PE = []; pg.on('pageerror', e => PE.push(e.message.slice(0, 200))); pg.on('dialog', d => { console.log('DIALOG', d.type(), d.message().slice(0, 120)); d.accept().catch(() => { }) });
await pg.goto(url); await pg.click('[data-lrole="staff"]'); await pg.fill('#lg_pw', A.PW.staff); await pg.click('#lgGo'); await W(3000); await pg.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
await pg.evaluate(() => openPaperFileEditor(null)); await W(2500);
await pg.fill('[data-a6h="name"]', 'نمونه آزمایشی'); await pg.click('[data-a6h="pfile"]'); await pg.keyboard.type('5566'); await pg.click('[data-a6h="phone"]'); await pg.keyboard.type('09130000000'); await W(4000);
const st = async tag => console.log(tag, JSON.stringify(await pg.evaluate(() => { const vis = id => { const e = document.getElementById(id); return !!e && !e.hidden }; const q = s => (document.querySelector(s) || {}).value;
  return { arc6: vis('viewArc6'), login: vis('viewLogin'), A6: typeof paperFile !== 'undefined' && paperFile ? { name: paperFile.name, pfile: paperFile.pfile, dirty: paperFile.dirty } : null, name: q('[data-a6h="name"]'), pfile: q('[data-a6h="pfile"]'), bar: !!document.getElementById('lf3Bar'), role: typeof currentRole !== 'undefined' ? currentRole : '?', toast: (document.getElementById('toast') || {}).hidden ? '' : (document.getElementById('toast') || {}).textContent, sheets: [...document.querySelectorAll('.sheet:not([hidden]),.uxask:not([hidden])')].map(x => x.id).slice(0, 5), draft: Object.keys(localStorage).filter(k => /M4A6/.test(k)) } })));
await st('before  ');
p.kill('SIGTERM'); await W(2500); await st('down    '); await up(process.env.NEW); await st('up      ');
await W(20000); await pg.click('#a6Save'); await W(5000); await st('saved   ');
console.log('msg', JSON.stringify(await pg.evaluate(() => ({ m: (document.getElementById('a6Msg') || {}).textContent, pf: !document.getElementById('pfSheet').hidden, t: document.getElementById('pfTitle').textContent, body: document.getElementById('pfBody').textContent.slice(0, 200), outbox: typeof pendingSendJobs !== 'undefined' ? pendingSendJobs.length : -1 }))));
{ const d = new DatabaseSync(db); console.log('db', JSON.stringify(d.prepare("select name, queue, json_extract(data,'$.h.pfile') pf from plans").all())); d.close() }
console.log('pageerrors', JSON.stringify(PE).slice(0, 600));
await br.close(); p.kill('SIGTERM'); process.exit(0);
