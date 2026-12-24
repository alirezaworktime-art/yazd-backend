// Frontend safety net (phase 2 refactor): screenshots + page→server request trace of every role's views, on a fixed fake
// database and a fixed clock, so a build before and a build after a refactor step can be compared exactly.
//   node scripts/fe-safety/snap.mjs seed  <out-db>                     build the fake database once (fake patients only)
//   node scripts/fe-safety/snap.mjs shoot <bundle> <seed-db> <out-dir>  screenshots + trace for every role and view
//   node scripts/fe-safety/snap.mjs cmp   <dirA> <dirB> [report.html]   compare two runs; writes a side-by-side report
// No real data: the seed is made by scripts/staging-db.mjs (fake patients through the app's own API).
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url'; import os from 'node:os'; import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process'; import { DatabaseSync } from 'node:sqlite'; import { createRequire } from 'node:module';
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..', '..');
const req = createRequire(path.join(root, 'package.json')); const { chromium } = req('playwright-core');
const PW = { staff: 'tstaff1xx', doctor: 'tdoc1xxxx', consultant: 'tcons1xxx', surgery: 'tsurg1xxx', manager: 'tmgr1xxxx', lab: 'tlab1xxxx', inventory: 'tinv1xxxx', accountant: 'tacc1xxxx' };
const ROLES = Object.keys(PW);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const W = ms => new Promise(r => setTimeout(r, ms));
const [cmd, ...a] = process.argv.slice(2);
const chrome = () => process.env.CHROME || [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
  .flatMap(d => [d + '\\Google\\Chrome\\Application\\chrome.exe', d + '\\Microsoft\\Edge\\Application\\msedge.exe']).find(p => fs.existsSync(p)) || '/usr/bin/google-chrome';

if (cmd === 'seed') {
  const out = path.resolve(a[0]); fs.mkdirSync(path.dirname(out), { recursive: true });
  const r = spawnSync(process.execPath, ['--no-warnings', path.join(root, 'scripts', 'staging-db.mjs'), out], { stdio: 'inherit', env: process.env });
  if (r.status) process.exit(r.status);
  fs.writeFileSync(out + '.time', String(Date.now()));   // the moment the fake data was made: every shoot runs "at" this moment
  console.log('seed ready', out);
}

if (cmd === 'shoot') {
  const [bundle, seed, outDir] = a.map(x => path.resolve(x)); const T = Number(fs.readFileSync(seed + '.time', 'utf8'));
  fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(path.join(outDir, 'png'), { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-')), app = path.join(dir, 'app'); fs.mkdirSync(app);
  fs.copyFileSync(bundle, path.join(app, 'worker.js')); const db = path.join(dir, 'd.db'); fs.copyFileSync(seed, db);
  const s = new DatabaseSync(db); for (const [r, pw] of Object.entries(PW)) s.prepare("INSERT OR REPLACE INTO kv (k, v, t) VALUES (?, ?, 0)").run('pw:' + r, sha('ipk|' + pw)); s.close();
  const clock = path.join(dir, 'clock'); fs.writeFileSync(clock, String((T - Date.now()) / 864e5));   // server "now" = seed time
  const port = 23000 + Math.floor(Math.random() * 1500);
  const srv = spawn(process.execPath, ['--no-warnings', path.join(root, 'tests', 'harness', 'audit', 'server-clock.mjs')], { env: { ...process.env, APP_DIR: app, DB_FILE: db, RUN_DIR: dir, PORT: String(port), HOST: '127.0.0.1', CLOCK: clock }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
  for (let i = 0; i < 150 && !/listening/.test(log); i++) await W(100);
  const base = `http://127.0.0.1:${port}/`;
  const call = async (role, action, body = {}) => (await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: role ? PW[role] : undefined, ...body }) })).json();
  await call('manager', 'userSave', { u: { name: 'حسابدار تست', role: 'accountant', pw: PW.accountant } });
  fs.writeFileSync(clock, String((T - Date.now()) / 864e5));
  const b = await chromium.launch({ executablePath: chrome(), args: ['--no-sandbox', '--font-render-hinting=none', '--disable-lcd-text'] });
  const shots = [], trace = [], errors = [], caught = [];
  const page = async (role, vw, vh) => {
    const c = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await c.route(/googleapis|gstatic/, r => r.abort());
    const p = await c.newPage(); await p.clock.install({ time: T }); await p.clock.pauseAt(T + 60e3);
    p.on('pageerror', e => errors.push(role + ': ' + e.message.slice(0, 200)));
    // every exception, also the ones a try/catch swallows (a merged function calling a name it cannot see fails silently)
    const cdp = await c.newCDPSession(p); await cdp.send('Debugger.enable'); await cdp.send('Debugger.setPauseOnExceptions', { state: 'all' });
    cdp.on('Debugger.paused', ev => { try { const d = ev.data || {}; caught.push(`${role} | ${p.__at || ''} | ${String(d.description || d.className || d.value || '').split('\n')[0].slice(0, 220)}`) } catch (e) { } cdp.send('Debugger.resume').catch(() => { }) });
    p.on('request', r => { if (r.method() === 'POST' && r.url().startsWith(base)) trace.push({ role, at: p.__at || '', body: r.postData() || '' }); });
    p.__at = 'login'; await p.goto(base); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', PW[role]); await p.click('#lgGo');
    await p.clock.runFor(4000); await W(2500);
    await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
    return { c, p };
  };
  const settle = async p => { await p.clock.runFor(2500); await W(1500); await p.clock.runFor(300); await W(300);   // second tick: work queued by late responses (requestAnimationFrame passes like fixChangedTextNodes) runs before the shot
  await p.evaluate(() => { document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()); document.activeElement && document.activeElement.blur && document.activeElement.blur(); }); };
  const shot = async (p, name) => { const f = `${name}.png`; await p.screenshot({ path: path.join(outDir, 'png', f), fullPage: true, animations: 'disabled', caret: 'hide' }); shots.push(f);
    const txt = await p.evaluate(() => document.body.innerText); fs.writeFileSync(path.join(outDir, 'png', `${name}.txt`), txt); };
  for (const [vw, vh, tag] of [[1280, 800, 'desk'], [390, 844, 'phone']]) for (const role of ROLES) {
    if (process.env.SNAP_ONLY && !new RegExp(process.env.SNAP_ONLY).test(tag + "-" + role)) continue;   // e.g. SNAP_ONLY="phone-(accountant|surgery)"
    let { c, p } = await page(role, vw, vh); await settle(p); await shot(p, `${tag}-${role}-00-home`);
    const tiles = await p.evaluate(() => [...document.querySelectorAll('.htile[data-tile]')].filter(x => x.offsetParent).map(x => x.dataset.tile));
    let i = 0;
    for (const t of tiles) { i++;
      p.__at = 'tile:' + t; const el = await p.$(`.htile[data-tile="${t}"]`); if (!el) continue;
      await el.click().catch(() => {}); await settle(p); await shot(p, `${tag}-${role}-${String(i).padStart(2, '0')}-${t.replace(/[^a-z0-9]+/gi, '_')}`);
    }
    if (process.env.SNAP_RELOAD) { p.__at = 'reload'; await p.reload(); await p.clock.runFor(4000); await W(2500); await settle(p); await shot(p, `${tag}-${role}-zz-reload`); }   // snap-fin: page refresh with the saved session (boot path with a stored login)
    await c.close();
    if (['staff', 'consultant', 'manager', 'surgery', 'doctor'].includes(role)) {   // the patient file and each of its tabs
      ({ c, p } = await page(role, vw, vh)); await settle(p); p.__at = 'file';
      const fe = await p.$$('[data-file]'); let opened = false;
      for (const e of fe) { if (await e.isVisible()) { await e.click().catch(() => { }); opened = true; break } }
      if (opened) { await settle(p); await shot(p, `${tag}-${role}-pf-00`);
        const tabs = await p.evaluate(() => [...document.querySelectorAll('[data-pft]')].filter(x => x.offsetParent).map(x => x.dataset.pft));
        let k = 0; for (const t of tabs) { k++; p.__at = 'pft:' + t; const el = await p.$(`[data-pft="${t}"]`); if (!el) continue; await el.click().catch(() => { }); await settle(p); await shot(p, `${tag}-${role}-pf-${String(k).padStart(2, '0')}-${t}`) } }
      await c.close();
    }
  }
  await b.close(); srv.kill('SIGTERM');
  await W(800); fs.copyFileSync(db, path.join(outDir, 'final.db'));   // snap-fin: final database for the money check (untracked copy of snap.mjs)
  fs.writeFileSync(path.join(outDir, 'trace.json'), JSON.stringify(trace, null, 1));
  fs.writeFileSync(path.join(outDir, 'errors.json'), JSON.stringify(errors, null, 1));
  fs.writeFileSync(path.join(outDir, 'caught.json'), JSON.stringify(caught, null, 1));
  console.log(`shots ${shots.length}, requests ${trace.length}, page errors ${errors.length}, caught exceptions ${caught.length} → ${outDir}`);
}

if (cmd === 'cmp') {
  const [A, B] = a.slice(0, 2).map(x => path.resolve(x)), rep = a[2] && path.resolve(a[2]);
  const norm = s => s.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<uuid>').replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z?/g, '<ts>').replace(/\b1\d{12}\b/g, '<ms>')
    .replace(/"qh":"[^"]*"/g, '"qh":"<qh>"');   // qh: the queue cache hash, differs between two runs of the same code
  const tr = d => { const m = {}; for (const x of JSON.parse(fs.readFileSync(path.join(d, 'trace.json'), 'utf8'))) { const k = x.role + ' | ' + x.at + ' | ' + norm(x.body); m[k] = (m[k] || 0) + 1; } return m; };
  const ta = tr(A), tb = tr(B); const trDiff = [...new Set([...Object.keys(ta), ...Object.keys(tb)])].filter(k => (ta[k] || 0) !== (tb[k] || 0)).map(k => `${ta[k] || 0} → ${tb[k] || 0}  ${k.slice(0, 300)}`);
  const pa = fs.readdirSync(path.join(A, 'png')).filter(f => f.endsWith('.png')).sort(), pb = new Set(fs.readdirSync(path.join(B, 'png')).filter(f => f.endsWith('.png')));
  const rows = []; let same = 0;
  for (const f of pa) { const fa = path.join(A, 'png', f), fb = path.join(B, 'png', f);
    if (!pb.has(f)) { rows.push({ f, st: 'missing in new' }); continue; } pb.delete(f);
    const eq = Buffer.compare(fs.readFileSync(fa), fs.readFileSync(fb)) === 0;
    const te = fs.readFileSync(fa.replace(/\.png$/, '.txt'), 'utf8') === fs.readFileSync(fb.replace(/\.png$/, '.txt'), 'utf8');
    if (eq) same++; rows.push({ f, st: eq ? 'same' : te ? 'pixels differ (text same)' : 'DIFFERENT' }); }
  for (const f of pb) rows.push({ f, st: 'new only' });
  const ea = JSON.parse(fs.readFileSync(path.join(A, 'errors.json'), 'utf8')), eb = JSON.parse(fs.readFileSync(path.join(B, 'errors.json'), 'utf8'));
  const bad = rows.filter(r => r.st !== 'same');
  console.log(`screens: ${same}/${rows.length} identical; ${bad.length} differ`); bad.slice(0, 40).forEach(r => console.log('  ' + r.st + '  ' + r.f));
  console.log(`requests: ${trDiff.length} differences`); trDiff.slice(0, 40).forEach(x => console.log('  ' + x));
  console.log(`page errors: ${ea.length} → ${eb.length}`);
  const cr = d => { try { return JSON.parse(fs.readFileSync(path.join(d, 'caught.json'), 'utf8')) } catch { return [] } }, ca = cr(A), cb = cr(B), cnt = L => L.reduce((m, x) => (m[x] = (m[x] || 0) + 1, m), {});
  const ma = cnt(ca), mb = cnt(cb), newC = Object.keys(mb).filter(k => (mb[k] || 0) > (ma[k] || 0));
  console.log(`caught exceptions: ${ca.length} → ${cb.length}; new kinds: ${newC.length}`); newC.slice(0, 40).forEach(k => console.log(`  NEW ${ma[k] || 0} → ${mb[k]}  ${k}`));
  if (rep) { const rel = f => "data:image/png;base64," + fs.readFileSync(f).toString("base64");   // self-contained report
    const h = `<!doctype html><meta charset=utf-8><title>Safety net compare</title><style>body{font:14px system-ui;margin:16px;background:#fff;color:#111}@media(prefers-color-scheme:dark){body{background:#111;color:#eee}}h2{font-size:15px;margin:22px 0 6px}.g{display:grid;grid-template-columns:1fr 1fr;gap:8px}img{width:100%;border:1px solid #8884}.st{font-weight:600}.ok{color:#178a3a}.no{color:#c0262d}pre{white-space:pre-wrap;font-size:12px}</style>
<h1>Safety net: golden (left) vs new (right)</h1><p>screens identical: ${same}/${rows.length} · request differences: ${trDiff.length} · page errors: ${ea.length} → ${eb.length}</p>
${trDiff.length ? '<h2>Request differences</h2><pre>' + trDiff.map(x => x.replace(/</g, '&lt;')).join('\n') + '</pre>' : ''}
${rows.map(r => `<h2>${r.f} — <span class="st ${r.st === 'same' ? 'ok' : 'no'}">${r.st}</span></h2><div class=g><img loading=lazy src="${rel(path.join(A, 'png', r.f))}"><img loading=lazy src="${rel(path.join(B, 'png', r.f))}"></div>`).join('\n')}`;
    fs.writeFileSync(rep, h); console.log('report', rep); }
  process.exit(bad.length || trDiff.length || eb.length > ea.length || newC.length ? 1 : 0);
}
