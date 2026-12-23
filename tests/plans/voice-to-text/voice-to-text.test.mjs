// voice-to-text.test.mjs (page + Yazd host + deploy step), work item stt1 — voice to text in every note box, on the device itself.
// 1) ops/iran-server/stt-install.sh: joins static/stt parts, checks every sha256 of MANIFEST, installs <app>/stt; a second run does nothing;
//    a damaged part or a bad MANIFEST line installs nothing and keeps the old folder.
// 2) ops/iran-server/server.mjs (the real production host, not a copy): GET/HEAD /stt/<name> = the file, with a long immutable cache,
//    nosniff, same-origin CORP; MANIFEST, unknown names, "..", sub-folders, encoded slashes → not served (the site's 404); POST /stt/… goes
//    to the worker as before; the page itself unchanged.
// 3) the page in Chrome with a fake microphone that plays the model's own test recording («من عرضه این کارو ندارم»):
//    a focused editable note box shows the microphone button in its top-left corner, inside the box, never over the text (the box keeps
//    48 px free there); press → first use downloads the model with a progress line, then «بگویید…», red button; press again → the
//    recognised Persian text is put at the cursor (with a space), the box's input event fires, the microphone is released; leaving the box
//    stops; readonly boxes, the Android app shell (window.ImplantApp) and pages without the microphone API show nothing; a refused
//    microphone gives a clear message; every request made for voice to text goes to the site itself (no voice, no file elsewhere);
//    the model is kept by the browser (a second use downloads nothing). Screenshots 1400x900, 375x812, 1920x1080, light and dark.
// 4) review fixes: the host closes the file of a cut download and allows at most 8 model downloads per address / 12 at once (503 above;
//    the small engine file is never limited),
//    nginx is told not to keep a copy on disk; deploy fast paths retry the install; the button shows only where /stt/ is really served;
//    a model that fails to load gives a message and a new press tries again; nothing (a fixed bar) is ever under the button; a box
//    scrolled half out of its sheet keeps the button in its visible part; the RTL scrollbar stays free; a box hidden while listening
//    stops listening; Alt+M toggles; an error stays while the model downloads in the background; dark red button contrast >= 3.
// Run: WORKER=<bundle> node voice-to-text.test.mjs   (node scripts/run-test.mjs tests/plans/voice-to-text/voice-to-text.test.mjs)
import { freePort } from '../../harness/free-port.mjs';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { DatabaseSync } from 'node:sqlite';
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
import { FE } from '../../harness/frontend-dir.mjs';
const BE = path.resolve(here, '../../..');
const req = createRequire(process.env.NODE_TOOLS || path.join(BE, 'package.json')); const { chromium } = req('playwright-core');
let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const SHOT = process.env.SHOTS || path.join(os.tmpdir(), 'stt1-shots'); fs.mkdirSync(SHOT, { recursive: true });
const BASH = process.platform === 'win32' ? ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe'].find(p => fs.existsSync(p)) : 'bash';
const sh = (...a) => { const r = spawnSync(BASH, a.map(x => x.replace(/\\/g, '/')), { encoding: 'utf8' }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') } };
const INST = path.join(BE, 'ops/iran-server/stt-install.sh');
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stt1-')), app = path.join(dir, 'app'); fs.mkdirSync(app);
const MAN = Object.fromEntries(fs.readFileSync(path.join(FE, 'static/stt/MANIFEST'), 'utf8').trim().split('\n').map(l => l.split(/\s+/).reverse()));
let srv, br;
try {
  // ---------- 1) the deploy step
  ok(!!BASH && fs.existsSync(INST), 'bash and ops/iran-server/stt-install.sh found', BASH);
  let r = sh(INST, FE, app); ok(r.code === 0 && /installed and checked \(2 files\)/.test(r.out), 'stt-install: installs the two files', r);
  const got = fs.existsSync(path.join(app, 'stt')) ? fs.readdirSync(path.join(app, 'stt')).sort() : [];
  ok(J(got) === J(['MANIFEST', 'fa-0.42.tar.gz', 'vosk-0.0.8.js']), 'app/stt holds exactly MANIFEST + the two files (parts joined)', got);
  ok(got.length === 3 && sha(path.join(app, 'stt/fa-0.42.tar.gz')) === MAN['fa-0.42.tar.gz'] && sha(path.join(app, 'stt/vosk-0.0.8.js')) === MAN['vosk-0.0.8.js'], 'both files match MANIFEST (sha256)');
  r = sh(INST, FE, app); ok(r.code === 0 && /already installed/.test(r.out), 'a second run changes nothing', r.out);
  { // a damaged copy of the frontend: one byte of a part changed → nothing installed, the good folder stays
    const fe2 = path.join(dir, 'fe2'), s2 = path.join(fe2, 'static/stt'); fs.mkdirSync(s2, { recursive: true });
    for (const f of fs.readdirSync(path.join(FE, 'static/stt'))) fs.copyFileSync(path.join(FE, 'static/stt', f), path.join(s2, f));
    const p1 = path.join(s2, 'fa-0.42.tar.gz.part01'), b = fs.readFileSync(p1); b[1000] ^= 1; fs.writeFileSync(p1, b);
    fs.writeFileSync(path.join(s2, 'MANIFEST'), fs.readFileSync(path.join(s2, 'MANIFEST'), 'utf8').replace(/^[0-9a-f]{64}/, '0'.repeat(64)));
    r = sh(INST, fe2, app); ok(r.code === 1 && /not installed/.test(r.out), 'a file that does not match its sha256: refused', r);
    ok(sha(path.join(app, 'stt/fa-0.42.tar.gz')) === MAN['fa-0.42.tar.gz'] && !fs.existsSync(path.join(app, '.stt.new')), '… the installed folder is untouched, no half folder left');
    fs.writeFileSync(path.join(s2, 'MANIFEST'), '0'.repeat(64) + '  ../worker.js\n'); r = sh(INST, fe2, app); ok(r.code === 1 && /bad line/.test(r.out), 'a MANIFEST name with a path: refused', r.out);
    fs.rmSync(path.join(s2, 'MANIFEST')); r = sh(INST, fe2, app); ok(r.code === 0 && /no static\/stt\/MANIFEST/.test(r.out) && fs.existsSync(path.join(app, 'stt/vosk-0.0.8.js')), 'a frontend without the files: a note, nothing removed', r.out);
  }
  { const dp = fs.readFileSync(path.join(BE, 'ops/production/deploy-prod.sh'), 'utf8'), ds = fs.readFileSync(path.join(BE, 'ops/staging/deploy-staging.sh'), 'utf8');
    const a = dp.indexOf('if [ $DO_IRAN = 0 ] && [ -f $B/ops/iran-server/stt-install.sh ]'), b = dp.indexOf('nothing to do"; echo PROD-DEPLOY-DONE');
    ok(a > 0 && a < b && /stt-install\.sh [^\n]*\|\| echo "note/.test(dp.slice(a, b)), 'production: the same commits again still retry the voice files (never stopping the deploy)');
    const c2 = ds.indexOf('stt-install.sh $FE $S/app'), d2 = ds.indexOf('nothing to do"; echo "live md5');
    ok(c2 > 0 && c2 < d2 && (ds.match(/stt-install\.sh \$FE \$S\/app[^\n]*\|\| echo "note/g) || []).length === 2, 'staging: the same, on its fast path too');
    ok(/trap 'rm -rf "\$NEW"' EXIT/.test(fs.readFileSync(INST, 'utf8')), 'stt-install: a half-built copy is always removed (trap)'); }
  // ---------- 2) the real Yazd host
  fs.copyFileSync(process.env.WORKER, path.join(app, 'worker.js'));
  const port = await freePort(), db = path.join(dir, 'd.db'), url = `http://127.0.0.1:${port}/`;
  srv = spawn(process.execPath, ['--no-warnings', path.join(BE, 'ops/iran-server/server.mjs')], { env: { ...process.env, APP_DIR: app, DB_FILE: db, RUN_DIR: dir, PORT: String(port), HOST: '127.0.0.1', IMPORT_KEY: '', BACKUP_HASH: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
  for (let i = 0; i < 150 && !/listening/.test(log); i++) await W(100);
  const call = async (role, action, body = {}) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: role ? PW[role] : undefined, ...body }) })).json();
  const PW = { staff: 'tstaff1xx', manager: 'tmgr1xxxx', consultant: 'tcons1xxx' };
  await call(null, 'ping');
  { const s = new DatabaseSync(db); for (const [k, pw] of Object.entries(PW)) s.prepare("INSERT OR REPLACE INTO kv (k, v, t) VALUES (?, ?, 0)").run('pw:' + k, crypto.createHash('sha256').update('ipk|' + pw).digest('hex')); s.close(); }
  let x = await fetch(url + 'stt/vosk-0.0.8.js'); let body = Buffer.from(await x.arrayBuffer());
  ok(x.status === 200 && /^application\/javascript/.test(x.headers.get('content-type')) && body.length === fs.statSync(path.join(app, 'stt/vosk-0.0.8.js')).size, 'GET /stt/vosk-0.0.8.js: the file, as javascript', [x.status, x.headers.get('content-type'), body.length]);
  ok(/immutable/.test(x.headers.get('cache-control')) && x.headers.get('x-content-type-options') === 'nosniff' && x.headers.get('cross-origin-resource-policy') === 'same-origin', 'long immutable cache, nosniff, same-origin CORP', Object.fromEntries(x.headers));
  x = await fetch(url + 'stt/fa-0.42.tar.gz'); body = Buffer.from(await x.arrayBuffer());
  ok(x.status === 200 && x.headers.get('content-type') === 'application/gzip' && crypto.createHash('sha256').update(body).digest('hex') === MAN['fa-0.42.tar.gz'], 'GET /stt/fa-0.42.tar.gz: the model, byte-exact', [x.status, x.headers.get('content-type'), body.length]);
  x = await fetch(url + 'stt/fa-0.42.tar.gz', { method: 'HEAD' }); ok(x.status === 200 && +x.headers.get('content-length') === body.length, 'HEAD: size, no body', [x.status, x.headers.get('content-length')]);
  x = await fetch(url + 'stt/vosk-0.0.8.js'); await x.arrayBuffer(); ok(x.headers.get('x-accel-buffering') === 'no', 'nginx is told not to keep a copy of the download on disk (X-Accel-Buffering: no)', x.headers.get('x-accel-buffering'));
  { const http = await import('node:http');
    const open = (ip, keep) => new Promise(res => { const q = http.get(url + 'stt/fa-0.42.tar.gz', { headers: { 'x-real-ip': ip } }, rs => { if (rs.statusCode !== 200 || !keep) { rs.resume(); rs.on('end', () => res({ code: rs.statusCode, ra: rs.headers['retry-after'] })); rs.on('error', () => res({ code: rs.statusCode })); return } rs.once('data', () => { rs.pause(); res({ code: 200, q, rs }) }) }); q.on('error', () => res({ code: 0 })) });
    for (let i = 0; i < 6; i++) { const a = await open('7.7.7.7', true); a.q && a.q.destroy() } await W(400);
    const pids = process.platform === 'linux' ? fs.readdirSync('/proc/' + srv.pid + '/fd').length : -1;
    const held = []; for (let i = 0; i < 8; i++) held.push(await open('9.9.9.9', true));
    ok(held.every(h => h.code === 200), 'six cut downloads leave nothing held: eight new model downloads from one address start', held.map(h => h.code));
    const ninth = await open('9.9.9.9', false); ok(ninth.code === 503 && ninth.ra === '20', 'a 9th model download at once from the same address: 503, Retry-After 20', ninth);
    const js = await new Promise(res => http.get(url + 'stt/vosk-0.0.8.js', { headers: { 'x-real-ip': '9.9.9.9' } }, rs => { rs.resume(); rs.on('end', () => res(rs.statusCode)) })); ok(js === 200, '… the small engine file is still served to that address', js);
    const other = await open('8.8.8.8', true); ok(other.code === 200, 'another device can still download', other.code); other.q && other.q.destroy();
    if (pids >= 0) { const fd2 = fs.readdirSync('/proc/' + srv.pid + '/fd').length; ok(fd2 - pids <= 20, 'open files of the host: only the held downloads', [pids, fd2]) }
    for (const h of held) h.q && h.q.destroy(); await W(400);
    const again = await open('9.9.9.9', false); ok(again.code === 200, 'cut downloads free their place: the device can download again', again.code);
  }
  x = await fetch(url + 'stt/vosk-0.0.8.js?v=1'); ok(x.status === 200, 'a query string is ignored', x.status);
  for (const u of ['stt/MANIFEST', 'stt/', 'stt', 'stt/nope.js', 'stt/..%2fworker.js', 'stt/%2e%2e/worker.js', 'stt/a/b.js', 'stt/.stt.new', 'stt/Vosk-0.0.8.js', 'stt//vosk-0.0.8.js']) {
    x = await fetch(url + u); const t = await x.text(); ok(x.status === 404 && !t.includes('LoadVosk') && !t.includes('ASSETS'), 'not served: /' + u, [x.status, t.slice(0, 60)]); }
  x = await fetch(url + 'stt/vosk-0.0.8.js', { method: 'POST', body: '{"action":"ping"}', headers: { 'Content-Type': 'application/json' } }); { const t = await x.text(), y = await (await fetch(url, { method: 'POST', body: '{"action":"ping"}', headers: { 'Content-Type': 'application/json' } })).text(); ok(x.status === 200 && t === y && !t.includes('LoadVosk'), 'POST /stt/… still goes to the worker (same answer as POST /)', [x.status, t.slice(0, 80), y.slice(0, 80)]) }
  x = await fetch(url); const pg = await x.text(); ok(x.status === 200 && pg.includes("LIB='/stt/vosk-0.0.8.js'"), 'the page is served by the worker and carries stt1', x.status);
  ok(/microphone=\(self\)/.test(x.headers.get('permissions-policy') || ''), 'the page allows the microphone for itself (Permissions-Policy)', x.headers.get('permissions-policy'));
  // ---------- 3) the page with a fake microphone (the model's own test recording, looped)
  const wav = path.join(dir, 'test.wav');
  // the test recording of the original model (vosk-model-small-fa-0.42/test/test.wav, Apache-2.0; not shipped in static/stt)
  const WAV = process.env.STT_WAV || path.join(here, 'test-fa.wav'); ok(fs.existsSync(WAV), 'the Persian test recording is there (tests/plans/voice-to-text/test-fa.wav)', WAV); fs.copyFileSync(WAV, wav);
  br = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'], executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav, '--autoplay-policy=no-user-gesture-required'] });
  const PE = [];
  const login = async (vw, vh, o = {}) => {
    const c = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: o.dark ? 'dark' : 'light', hasTouch: !!o.touch });
    if (o.init) await c.addInitScript(o.init);
    const reqs = []; c.on('request', q => reqs.push(q.url()));
    const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss());
    await p.goto(url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', PW.staff); await p.click('#lgGo'); await W(2500);
    await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(e => e.remove()));
    if (o.dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark' });
    return { c, p, reqs } };
  const openRc = async p => { await p.evaluate(() => { document.querySelector('[data-rfab="rc"]').click() }); await W(500); await p.focus('#rc_note'); await W(300) };
  const geo = p => p.evaluate(() => { const b = document.querySelector('.stt1b'), t = document.getElementById('rc_note'), tip = document.querySelector('.stt1t');
    const br = b && b.getBoundingClientRect(), tr = t.getBoundingClientRect(), cs = getComputedStyle(t);
    const top = br && document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
    return { on: document.documentElement.classList.contains('stt1on'), shown: !!b && !b.hidden, b: br && [br.left, br.top, br.width, br.height].map(Math.round), t: [tr.left, tr.top, tr.width, tr.height].map(Math.round),
      inside: !!br && br.left >= tr.left && br.right <= tr.left + 52 * ((window.ZM && ZM()) || 1) && br.top >= tr.top && br.bottom <= tr.bottom, onTop: !!top && (top === b || b.contains(top)), pad: cs.paddingLeft,
      label: b && b.getAttribute('aria-label'), rec: !!b && b.classList.contains('stt1rec'), busy: !!b && b.classList.contains('stt1ld'), tip: tip && !tip.hidden ? tip.textContent : '', focus: document.activeElement === t,
      hs: document.documentElement.scrollWidth > innerWidth + 1, zm: (window.ZM && ZM()) || 1 } });
  const waitFor = async (p, f, ms, step = 200) => { for (let i = 0; i < ms / step; i++) { const g = await geo(p); if (f(g)) return g; await W(step) } return geo(p) };
  // ---- a) 1400x900: first use (download with progress), listen, stop → text in the box
  { const { c, p, reqs } = await login(1400, 900); await openRc(p);
    let g = await geo(p); ok(g.on && g.shown && g.focus, 'a focused note box shows the microphone button', g);
    ok(g.inside && g.onTop, '… in the box\'s top-left corner, inside the box, on top', g); ok(g.pad === '48px', '… the box keeps 48 px free there (no text under the button)', g.pad);
    ok(g.label === 'تبدیل صدا به متن' && !g.hs, '… labelled «تبدیل صدا به متن»; no horizontal scroll', g);
    await p.screenshot({ path: path.join(SHOT, 'idle-1400.png') });
    await p.evaluate(() => { const t = document.getElementById('rc_note'); t.value = 'بیمار گفت'; t.setSelectionRange(t.value.length, t.value.length); window.__inp = 0; t.addEventListener('input', () => window.__inp++) });
    const n0 = reqs.length; await p.click('.stt1b'); await W(150);
    g = await geo(p); ok(g.focus, 'pressing the button keeps the cursor in the box', g);
    const seenProg = []; for (let i = 0; i < 300; i++) { g = await geo(p); if (g.tip) seenProg.push(g.tip); if (g.rec) break; await W(100) }
    ok(seenProg.some(s => /آماده‌سازی تبدیل صدا \(فقط بار اول روی این دستگاه\): [۰-۹]+٪ از ۵۳ مگابایت/.test(s)), 'first use: a progress line «… فقط بار اول … ٪ از ۵۳ مگابایت»', seenProg.slice(0, 3));
    ok(g.rec && g.label === 'پایان ضبط صدا' && /بگویید|[\u0600-\u06FF]/.test(g.tip), 'then listening: red button «پایان ضبط صدا», a status line', g);
    await p.screenshot({ path: path.join(SHOT, 'listen-1400.png') });
    await W(7000); g = await geo(p); ok(g.rec, 'still listening after 7 s', g);
    await p.screenshot({ path: path.join(SHOT, 'partial-1400.png') });
    await p.click('.stt1b'); g = await waitFor(p, g => !g.rec && !g.busy, 4000);
    const v = await p.evaluate(() => ({ v: document.getElementById('rc_note').value, inp: window.__inp, live: window.__tracks }));
    ok(/^بیمار گفت [؀-ۿ]/.test(v.v) && /عرضه/.test(v.v) && /ندارم/.test(v.v), 'the spoken Persian is put at the cursor, after a space: «… من عرضه این کار رو ندارم …»', v.v);
    ok(v.inp >= 1, 'the box\'s input event fired (drafts and checks see the text)', v.inp);
    ok(!g.rec && g.shown && g.focus && g.label === 'تبدیل صدا به متن', 'stopped: the button is back to the microphone, the box still focused', g);
    const urls = reqs.slice(n0), foreign = urls.filter(u => !u.startsWith(url) && !u.startsWith('blob:') && !u.startsWith('data:'));
    ok(foreign.length === 0, 'every request made for voice to text went to the site itself', foreign.slice(0, 5));
    ok(urls.filter(u => u.includes('/stt/fa-0.42.tar.gz')).length >= 1 && urls.some(u => u.includes('/stt/vosk-0.0.8.js')), 'the engine and the model came from /stt/ of the site', urls.filter(u => u.includes('/stt/')));
    // a second use in the same page: no new download, ready at once
    const n1 = reqs.length; await p.click('.stt1b'); g = await waitFor(p, g => g.rec, 15000); ok(g.rec, 'second use: listening again', g);
    ok(!reqs.slice(n1).some(u => u.includes('/stt/')), '… without downloading anything again', reqs.slice(n1).filter(u => u.includes('/stt/')));
    // leaving the box stops listening and releases the microphone
    await W(6500); await p.evaluate(() => { document.activeElement.blur() }); g = await waitFor(p, g => !g.rec && !g.busy, 4000);
    ok(!g.rec && !g.shown, 'leaving the box stops listening and hides the button', g);
    const v2 = await p.evaluate(() => document.getElementById('rc_note').value); // the fake microphone loops the recording, so 6.5 s may catch one sentence and part of the next: at least one more, the first text kept
    ok(v2.startsWith(v.v) && (v2.match(/عرضه/g) || []).length >= 2, '… and still puts what was said (second sentence added)', v2);
    // a new page load on this device: the model is kept (IndexedDB) — no progress line, no download
    const p2 = await c.newPage(); p2.on('pageerror', e => PE.push(e.message.slice(0, 200))); const r2 = []; p2.on('request', q => r2.push(q.url()));
    await p2.goto(url); await W(2500); await p2.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(e => e.remove()));
    if (await p2.isVisible('[data-lrole="staff"]')) { await p2.click('[data-lrole="staff"]'); await p2.fill('#lg_pw', PW.staff); await p2.click('#lgGo'); await W(2500); }
    await openRc(p2); const tips = []; await p2.click('.stt1b'); for (let i = 0; i < 200; i++) { const q = await geo(p2); if (q.tip) tips.push(q.tip); if (q.rec) break; await W(100) }
    ok((await geo(p2)).rec && !tips.some(s => /٪/.test(s)), 'next page load on this device: ready without the download progress', tips.slice(0, 3));
    await p2.click('.stt1b'); await W(1600); await p2.close();
    await c.close(); }
  // ---- a2) a Save pressed while still speaking: the words heard so far are already in the box when its click runs; no word twice
  { const { c, p } = await login(1400, 900); await openRc(p);
    await p.evaluate(() => { const t = document.getElementById('rc_note'); t.value = 'شروع'; t.setSelectionRange(4, 4);
      const b = document.createElement('button'); b.id = '__save'; b.textContent = 'ذخیره'; b.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:99999'; b.onclick = () => { window.__saved = document.getElementById('rc_note').value }; document.body.appendChild(b) });
    await p.click('.stt1b'); let g = await waitFor(p, g => g.rec, 20000);
    let heardP = ''; for (let i = 0; i < 60; i++) { g = await geo(p); if (g.rec && /[؀-ۿ]{2,}/.test(g.tip) && !/بگویید/.test(g.tip)) { heardP = g.tip; break } await W(100) }
    await p.click('#__save'); const sv = await p.evaluate(() => window.__saved); await W(4500);
    const fin = await p.evaluate(() => document.getElementById('rc_note').value);
    ok(heardP && sv.length > 'شروع'.length + 2 && /^شروع [؀-ۿ]/.test(sv), 'Save pressed while speaking: the words heard so far are in the box when Save runs', { heardP, sv });
    const w = fin.replace(/^شروع /, '').split(' '), dup = w.some((x, i) => i > 0 && x === w[i - 1] && x.length > 1);
    ok(/^شروع [؀-ۿ]/.test(fin) && !dup && fin.length >= sv.length - 3, '… then the final form replaces them, nothing twice', { sv, fin });
    await c.close(); }
  // ---- b) 375x812 phone (touch) and 1920x1080 (zoomed page), dark: the button stays in the box
  for (const [vw, vh, dark] of [[375, 812, false], [375, 812, true], [1920, 1080, false], [1920, 1080, true]]) {
    const { c, p } = await login(vw, vh, { dark, touch: vw < 500 }); await openRc(p);
    const g = await geo(p); ok(g.shown && g.inside && g.onTop && !g.hs, `${vw}x${vh}${dark ? ' dark' : ''}: the button is in the box's top-left corner (page zoom ${g.zm})`, g);
    await p.screenshot({ path: path.join(SHOT, `idle-${vw}${dark ? '-dark' : ''}.png`) });
    await p.click('.stt1b'); const g2 = await waitFor(p, g => g.rec, 20000); ok(g2.rec && g2.inside, `${vw}x${vh}${dark ? ' dark' : ''}: listening, the button still in place`, g2);
    const tipBox = await p.evaluate(() => { const t = document.querySelector('.stt1t'); if (!t || t.hidden) return null; const r = t.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round) });
    ok(!tipBox || (tipBox[0] >= 0 && tipBox[2] <= vw && tipBox[1] >= 0 && tipBox[3] <= vh), `${vw}x${vh}${dark ? ' dark' : ''}: the status line is fully on screen`, tipBox);
    { await W(500); const cr = await p.evaluate(() => { const b = document.querySelector('.stt1b'), cs = getComputedStyle(b); const L = s => { const m = s.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2] };
        const a = L(cs.color), bg = L(cs.backgroundColor); return (Math.max(a, bg) + 0.05) / (Math.min(a, bg) + 0.05) });
      ok(cr >= 3, `${vw}x${vh}${dark ? ' dark' : ''}: the stop sign on the red button is clear (contrast ${cr.toFixed(1)} >= 3)`, cr); }
    await p.screenshot({ path: path.join(SHOT, `listen-${vw}${dark ? '-dark' : ''}.png`) });
    await p.click('.stt1b'); await W(1700); await c.close(); }
  // ---- c) where it must not show
  { const { c, p } = await login(1400, 900); await openRc(p);
    await p.evaluate(() => { const t = document.getElementById('rc_note'); t.readOnly = true; t.blur(); t.focus() }); await W(300);
    let g = await geo(p); ok(!g.shown, 'a readonly box: no button', g);
    await p.evaluate(() => { const t = document.getElementById('rc_note'); t.readOnly = false; t.blur(); document.getElementById('rc_name').focus() }); await W(300);
    g = await geo(p); ok(!g.shown, 'a text field (input) that is not a note box: no button', g); await c.close(); }
  { const { c, p } = await login(1400, 900, { init: () => { window.ImplantApp = { saveFile() {} } } }); await openRc(p);
    const g = await geo(p); ok(!g.on && !g.shown, 'inside the Android app shell (window.ImplantApp): nothing shown, no free corner', g); await c.close(); }
  { const { c, p } = await login(1400, 900, { init: () => { Object.defineProperty(navigator, 'mediaDevices', { value: undefined }) } }); await openRc(p);
    const g = await geo(p); ok(!g.on && !g.shown, 'a browser without the microphone API: nothing shown', g); await c.close(); }
  { const { c, p } = await login(1400, 900, { init: () => { const md = navigator.mediaDevices; md.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')) } }); await openRc(p);
    await p.click('.stt1b'); const g = await waitFor(p, g => /اجازه‌ی میکروفون داده نشد/.test(g.tip), 20000);
    ok(/اجازه‌ی میکروفون داده نشد/.test(g.tip) && !g.rec && !g.busy, 'a refused microphone: «اجازه‌ی میکروفون داده نشد …», the button back to normal', g);
    await W(2500); const g3 = await geo(p); ok(/اجازه‌ی میکروفون داده نشد/.test(g3.tip), '… the message stays (the background download does not overwrite it)', g3.tip);
    await p.screenshot({ path: path.join(SHOT, 'refused-1400.png') }); await c.close(); }
  // ---- d) where /stt/ is not really served (a copy without the files, or one that answers with a page)
  for (const [nm, f] of [['404', r => r.fulfill({ status: 404, body: 'no' })], ['a page instead of the file', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' })]]) {
    const c = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR' }); await c.route('**/stt/vosk-0.0.8.js', f);
    const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss());
    await p.goto(url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', PW.staff); await p.click('#lgGo'); await W(2500);
    await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(e => e.remove())); await openRc(p);
    const g = await geo(p); ok(!g.on && !g.shown && g.pad !== '48px', 'a site copy whose /stt/ gives ' + nm + ': no button, no free corner', g); await c.close(); }
  { const c = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fa-IR' }); await c.addInitScript(() => { localStorage.setItem('stt1.ok', '1') });
    await c.route('**/stt/vosk-0.0.8.js', r => r.request().method() === 'HEAD' ? r.fulfill({ status: 502, body: 'bad gateway' }) : r.continue());
    const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss());
    await p.goto(url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', PW.staff); await p.click('#lgGo'); await W(2500);
    await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(e => e.remove())); await openRc(p);
    const g = await geo(p); ok(g.on && g.shown, 'the check answers 502 (a restart during a deploy) on a device that had it: the button stays', g); await c.close(); }
  // ---- e) the model fails to load: a message, and a new press tries again
  { const { c, p } = await login(1400, 900);
    let bad = true; await c.route('**/stt/fa-0.42.tar.gz', r => bad ? r.fulfill({ status: 200, contentType: 'application/gzip', body: Buffer.from('not a model') }) : r.continue());
    await p.evaluate(() => { localStorage.setItem('stt1.fa-0.42', '1') }); /* skip the page's own download: the engine itself gets the broken file */
    await openRc(p); await p.click('.stt1b'); let g = await waitFor(p, g => /ممکن نشد/.test(g.tip), 60000);
    ok(/آماده‌سازی تبدیل صدا ممکن نشد/.test(g.tip) && !g.busy && !g.rec, 'a model that cannot be read: «آماده‌سازی تبدیل صدا ممکن نشد …», the button back to normal', g);
    bad = false; await p.click('.stt1b'); g = await waitFor(p, g => g.rec, 60000); ok(g.rec, '… a new press tries again and listens', g);
    await p.keyboard.press('Alt+KeyM'); g = await waitFor(p, g => !g.rec && !g.busy, 5000); ok(!g.rec && g.shown, 'Alt+M in the box stops listening', g);
    await p.keyboard.press('Alt+KeyM'); g = await waitFor(p, g => g.rec, 15000); ok(g.rec, 'Alt+M starts it again', g);
    // the box is hidden while listening (a sheet closed by code, the focus not moved): listening stops, the microphone is released
    await p.evaluate(() => { window.__live = () => 0; const t = document.getElementById('rc_note'); t.style.display = 'none' }); g = await waitFor(p, g => !g.rec && !g.busy, 4000);
    ok(!g.rec && !g.shown, 'a box hidden while listening: listening stops, no button left on screen', g);
    await p.evaluate(() => { document.getElementById('rc_note').style.display = '' }); await c.close(); }
  // ---- f) the button's place: nothing over it, the visible part of a scrolled box, the RTL scrollbar free
  { const { c, p } = await login(1400, 900); await openRc(p);
    const at = () => p.evaluate(() => { const b = document.querySelector('.stt1b'), t = document.getElementById('rc_note'); const r = t.getBoundingClientRect(), q = b && !b.hidden ? b.getBoundingClientRect() : null;
      const bar = document.getElementById('__bar'), br2 = bar && bar.getBoundingClientRect(); let sc = t.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      return { q: q && [q.left, q.top, q.right, q.bottom].map(Math.round), t: [r.left, r.top, r.right, r.bottom].map(Math.round), bar: br2 && [br2.left, br2.top, br2.right, br2.bottom].map(Math.round), sc: sc && sc.tagName !== 'HTML' ? [sc.getBoundingClientRect().top, sc.getBoundingClientRect().bottom].map(Math.round) : null,
        hits: [5, 11, 17, 23, 29, 35, 41].map(d => { const e = document.elementsFromPoint(r.left + 25, r.top + d).filter(e => e !== b)[0]; return d + ':' + (e ? e.tagName + '#' + e.id + '.' + e.className : '-') }),
        sb: t.offsetWidth - t.clientWidth - (parseFloat(getComputedStyle(t).borderLeftWidth) || 0) - (parseFloat(getComputedStyle(t).borderRightWidth) || 0), k: (window.ZM && ZM()) || 1 } });
    await p.evaluate(() => { const t = document.getElementById('rc_note'), r = t.getBoundingClientRect(); const d = document.createElement('div'); d.id = '__bar';
      d.style.cssText = 'position:fixed;z-index:50;background:#888;left:' + (r.left - 4) + 'px;top:' + (r.top - 4) + 'px;width:80px;height:30px'; document.body.appendChild(d) }); await W(1200);
    let a = await at(); const over = a.q && a.bar && !(a.q[2] <= a.bar[0] || a.q[0] >= a.bar[2] || a.q[3] <= a.bar[1] || a.q[1] >= a.bar[3]);
    ok(!over && (!a.q || (a.q[1] >= a.t[1] && a.q[3] <= a.t[3])), 'a fixed bar over the box\'s corner: the button never on it (moved down inside the box, or hidden)', a);
    await p.screenshot({ path: path.join(SHOT, 'covered-1400.png') });
    await p.evaluate(() => document.getElementById('__bar').remove()); await W(1200); a = await at(); ok(a.q && a.q[1] - a.t[1] <= 8, '… bar gone: back in the corner', a);
    // a box with many lines: the RTL scrollbar (left) stays free
    await p.evaluate(() => { const t = document.getElementById('rc_note'); t.value = Array.from({ length: 40 }, (_, i) => 'خط ' + i).join('\n'); t.style.height = '90px'; t.style.maxHeight = '90px'; t.dispatchEvent(new Event('input', { bubbles: true })); t.scrollTop = 0 }); await W(600);
    a = await at(); ok(a.sb > 0 && a.q && a.q[0] >= a.t[0] + a.sb * a.k, 'a long note: the button is right of the left scrollbar, not on it', a);
    await p.screenshot({ path: path.join(SHOT, 'scrollbar-1400.png') });
    await p.evaluate(() => { const t = document.getElementById('rc_note'); t.value = '' }); await c.close(); }
  { const { c, p } = await login(375, 812, { touch: true }); await openRc(p);
    const r = await p.evaluate(() => { const t = document.getElementById('rc_note'); let sc = t.parentElement; while (sc && !/auto|scroll/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
      if (!sc || sc === document.documentElement || sc === document.body) return null; const sp = document.createElement('div'); sp.id = '__sp'; sp.style.height = '1200px'; t.parentElement.insertBefore(sp, t); t.parentElement.insertBefore(sp.cloneNode(), t.nextSibling);
      sc = t.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      if (!sc || sc === document.documentElement || sc === document.body) return null;
      const st = sc.getBoundingClientRect(), s0 = sc.scrollTop; sc.scrollTop += t.getBoundingClientRect().top - st.top + 30; window.__scd = [sc.className, s0, sc.scrollTop, sc.scrollHeight, sc.clientHeight]; return document.activeElement === t });
    if (r) { await W(800); const a = await p.evaluate(() => { const b = document.querySelector('.stt1b'), t = document.getElementById('rc_note'); let sc = t.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
        const s = sc.getBoundingClientRect(), q = b && !b.hidden ? b.getBoundingClientRect() : null, tr = t.getBoundingClientRect(); return { scd: window.__scd, q: q && [q.top, q.bottom].map(Math.round), s: [s.top, s.bottom].map(Math.round), t: [tr.top, tr.bottom].map(Math.round) } });
      ok(a.t[0] < a.s[0] && (!a.q || (a.q[0] >= a.s[0] && a.q[1] <= Math.min(a.s[1], a.t[1]))), 'a box scrolled half out of its sheet: the button stays in the part that is on screen', a);
      await p.screenshot({ path: path.join(SHOT, 'scrolled-375.png') }); }
    else ok(true, 'the note box has no scrolling sheet here (nothing to check)');
    await c.close(); }
  ok(PE.length === 0, 'no page errors', PE);
  console.log('screenshots: ' + SHOT);
} catch (e) { console.log('ERR ' + (e && e.stack || e).toString().slice(0, 600)); bad++ }
finally { try { br && await br.close() } catch (e) {} try { srv && srv.kill('SIGTERM') } catch (e) {} }
console.log(bad ? `FAILED ${bad}` : 'ALL OK'); process.exit(bad ? 1 : 0);
