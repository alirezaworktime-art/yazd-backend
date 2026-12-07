// t-stt2 (page + server), work item stt2 — dental terms in voice to text (stt1).
// 1) ui/stt2-dental-terms.js alone (node vm): correction table (whole words, longest first, comments and bad lines ignored), extra terms,
//    the term recognizer's grammar (unique phrases, «[unk]» last), hits (longest saying, [unk] breaks a run), merge (a clear term replaces
//    the main words heard at its time; low confidence, times that do not match, or a short term over a long stretch change nothing).
// 2) every built-in saying is made only of words the Persian model knows (its Gr.fst word list) — a word it does not know could never be heard.
// 3) the server: action stt2 — every role reads, only the manager writes; control characters removed, sizes capped; kv stt2.
// 4) the page in Chrome with the fake microphone (the model's test recording «من عرضه این کارو ندارم»): with empty tables the text is the
//    same as stt1 (nothing replaced by mistake); with the clinic's tables a term heard clearly replaces the main words and the correction
//    table is applied; the settings sheet shows the two boxes only to the manager, and they are saved and read back.
// Run: WORKER=<bundle> node t-stt2.mjs   (node scripts/run-test.mjs tests/plans/stt2-voice/t-stt2.mjs)
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import vm from 'node:vm'; import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const BE = path.resolve(here, '../../..'), FE = path.resolve(BE, '../yazd-frontend');
const req = createRequire(process.env.NODE_TOOLS || path.join(BE, 'package.json')); const { chromium } = req('playwright-core');
let bad = 0; const J = (x, n = 500) => String(JSON.stringify(x)).slice(0, n); const W = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const SHOT = process.env.SHOTS || path.join(os.tmpdir(), 'stt2-shots'); fs.mkdirSync(SHOT, { recursive: true });
const BASH = process.platform === 'win32' ? ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe'].find(p => fs.existsSync(p)) : 'bash';
const sh = (...a) => { const r = spawnSync(BASH, a.map(x => x.replace(/\\/g, '/')), { encoding: 'utf8' }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') } };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stt2-')), app = path.join(dir, 'app'); fs.mkdirSync(app);
const SRC = fs.readFileSync(path.join(FE, 'src/app/scripts/ui/stt2-dental-terms.js'), 'utf8');
const load = (store = {}) => { const ls = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v) } };
  const ctx = vm.createContext({ localStorage: ls, console }); vm.runInContext(SRC + '\n;this.STT2=STT2;', ctx); return { S: ctx.STT2, store } };
const w = (word, start, end, conf = 1) => ({ word, start, end, conf });
let srv, br;
try {
  // ---------- 1) the term list alone
  { const { S } = load();
    const g = S.grammar(); ok(Array.isArray(g.phrases) && g.phrases.length > 200 && g.phrases[g.phrases.length - 1] === '[unk]', 'grammar: the built-in sayings (> 200) and «[unk]» last', g.phrases.length);
    ok(new Set(g.phrases).size === g.phrases.length, 'grammar: no saying twice', g.phrases.length - new Set(g.phrases).size);
    ok(g.map['پون تیک'] === 'پونتیک' && g.map['اکلوژن'] === 'اکلوژن', 'a term the model cannot spell is heard as its pieces («پون تیک» → «پونتیک»); a known term as itself', [g.map['پون تیک'], g.map['اکلوژن']]);
    ok(g.phrases.every(p => p === '[unk]' || (p.length <= 80 && !/[A-Za-z0-9]/.test(p))), 'every saying is short Persian text');
    // hits
    let h = S.hits([w('پون', 1, 1.2, 0.97), w('تیک', 1.2, 1.5, 0.95), w('[unk]', 1.5, 2), w('اکلوژن', 2, 2.6, 0.9)]);
    ok(h.length === 2 && h[0].t === 'پونتیک' && h[0].s === 1 && h[0].e === 1.5 && Math.abs(h[0].c - 0.96) < 1e-9 && h[1].t === 'اکلوژن', 'hits: the longest saying over consecutive words, confidence averaged; [unk] skipped', h);
    h = S.hits([w('پون', 1, 1.2), w('[unk]', 1.2, 1.3), w('تیک', 1.3, 1.5)]); ok(!h.some(x => x.t === 'پونتیک'), 'hits: [unk] between the pieces breaks the term', h);
    ok(S.hits([]).length === 0 && S.hits(null).length === 0 && S.hits([{ word: 5 }]).length === 0, 'hits: empty or bad input → nothing');
    // merge
    const mw = [w('بیمار', 0, 0.5), w('اک', 1.0, 1.2), w('پاژن', 1.2, 1.5), w('آب', 1.5, 1.8), w('دارد', 1.9, 2.3)];
    ok(S.merge(mw, [{ t: 'اکلوژن آف', s: 1.0, e: 1.8, c: 0.95 }]) === 'بیمار اکلوژن آف دارد', 'merge: a clear term replaces the words heard at its time', S.merge(mw, [{ t: 'اکلوژن آف', s: 1.0, e: 1.8, c: 0.95 }]));
    ok(S.merge(mw, [{ t: 'اکلوژن آف', s: 1.0, e: 1.8, c: 0.6 }]) === 'بیمار اک پاژن آب دارد', 'merge: low confidence → the sentence as it was');
    ok(S.merge([w('بیمار', 0, 0.5), w('آ', 1.0, 1.1), w('دارد', 3.2, 3.6)], [{ t: 'اکلوژن آف', s: 0.6, e: 3.1, c: 0.99 }]) === 'بیمار آ دارد', 'merge: times that do not match (a long term over one short word) → unchanged');
    ok(S.merge(mw, [{ t: 'پونتیک', s: 0, e: 2.3, c: 0.99 }]) === 'بیمار اک پاژن آب دارد', 'merge: a short term never swallows a long stretch of speech');
    ok(S.merge(mw, [{ t: 'اکلوژن', s: 1.0, e: 1.5, c: 0.95 }, { t: 'پونتیک', s: 1.2, e: 1.8, c: 0.95 }]) === 'بیمار اکلوژن آب دارد', 'merge: two terms over the same word → only the first');
    ok(S.merge(mw, []) === 'بیمار اک پاژن آب دارد' && S.merge([], [{ t: 'x', s: 0, e: 1, c: 1 }]) === '', 'merge: no terms → the words; no words → empty');
    // correction table and extra terms
    S.set({ fix: '# comment\nاک پاژن آب = اکلوژن آف\nپون تیک => پونتیک\nبدون علامت\nالف = الف\nعرضه ← عرضه‌ی\n= خالی', terms: 'ساب جینجیوال\nفلپ | فل پ | فلاپ\n' + 'x'.repeat(70) });
    ok(S.fix('بیمار اک پاژن آب دارد') === 'بیمار اکلوژن آف دارد' && S.fix('پون تیک') === 'پونتیک' && S.fix('من عرضه ندارم') === 'من عرضه‌ی ندارم', 'fix: «=», «=>» and «←» lines are applied', [S.fix('بیمار اک پاژن آب دارد'), S.fix('من عرضه ندارم')]);
    ok(S.fix('اک پاژن آبی') === 'اک پاژن آبی' && S.fix('ناعرضه') === 'ناعرضه', 'fix: whole words only (no change inside a longer word)');
    ok(S.grammar().fix.length === 3, 'fix: comments, lines without «=», «الف = الف» and an empty side are ignored', S.grammar().fix);
    ok(S.parseFix('آ = ب\nآ ب پ = ت')[0][0] === 'آ ب پ', 'fix: the longest wrong phrase is tried first');
    { const { S: L } = load(); L.set({ fix: 'آف = اکلوژن آف\nپست = فایبر پست\na.b = c\nد = $& $1 ه' }); const t0 = Date.now();
      const r1 = L.fix('آف آف و پست'), r2 = L.fix('axb a.b'), r3 = L.fix('د د');
      ok(Date.now() - t0 < 200 && r1 === 'اکلوژن آف اکلوژن آف و فایبر پست', 'fix: a right side that holds its wrong side does not loop; repeated words all replaced once', r1);
      ok(r2 === 'axb c' && r3 === '$& $1 ه $& $1 ه', 'fix: «.» and «$» are plain letters, not patterns', [r2, r3]); }
    const g2 = S.grammar(); ok(g2.map['ساب جینجیوال'] === 'ساب جینجیوال' && g2.map['فل پ'] === 'فلپ' && g2.map['فلاپ'] === 'فلپ' && !Object.values(g2.map).some(v => v.startsWith('xxx')), 'extra terms: «اصطلاح» and «اصطلاح | تکه | تکه»; a term over 60 letters ignored', [g2.map['فل پ'], g2.map['فلاپ']]);
    ok(S.parseTerms(Array.from({ length: 500 }, (_, i) => 'ت' + i).join('\n')).length === 400 && S.parseTerms('ا | ' + Array(10).fill('ب').join(' | '))[0][1].length === 6, 'extra terms: at most 400, at most 6 sayings each');
    ok(S.fix('ي ك') === 'ی ک' && S.fix('  دو   فاصله  ') === 'دو فاصله', 'Arabic ی/ک and spaces made plain');
    const { S: S2, store } = load({ 'stt2.v': JSON.stringify({ terms: 'فلپ', fix: 'آ = ب' }) }); ok(S2.get().fix === 'آ = ب' && S2.grammar().map['فلپ'] === 'فلپ', 'this device keeps the last copy it read (localStorage stt2.v)', S2.get());
    S2.set({ terms: '', fix: '' }); ok(store['stt2.v'] === JSON.stringify({ terms: '', fix: '' }), '… and set() replaces it', store['stt2.v']);
    const { S: S3 } = load({ 'stt2.v': '{bad' }); ok(S3.get().fix === '' && S3.grammar().phrases.length === g.phrases.length, 'a damaged copy on the device is ignored'); }
  // ---------- 2) the built-in sayings against the model's own word list
  { const r = sh(path.join(BE, 'ops/iran-server/stt-install.sh'), FE, app); ok(r.code === 0, 'the voice files are installed for the test', r.out.slice(-200));
    const tar = zlib.gunzipSync(fs.readFileSync(path.join(app, 'stt/fa-0.42.tar.gz'))); let gr = null;
    for (let o = 0; o + 512 <= tar.length;) { const name = tar.subarray(o, o + 100).toString('utf8').replace(/\0.*$/s, ''); if (!name) break;
      const size = parseInt(tar.subarray(o + 124, o + 136).toString('utf8').replace(/\0.*$/s, '').trim(), 8) || 0;
      if (/(^|\/)Gr\.fst$/.test(name)) { gr = tar.subarray(o + 512, o + 512 + size); break } o += 512 + Math.ceil(size / 512) * 512 }
    ok(!!gr, 'the model has graph/Gr.fst');
    const V = new Set(); if (gr) { const e = gr.indexOf(Buffer.from('<eps>')); let p = e - 4 - 8; const n = Number(gr.readBigInt64LE(p)); p += 8;
      for (let i = 0; i < n && p < gr.length; i++) { const l = gr.readInt32LE(p); p += 4; V.add(gr.subarray(p, p + l).toString('utf8')); p += l + 8 } }
    ok(V.size > 200000 && V.has('اکلوژن') && !V.has('پونتیک'), 'the model\'s word list read (' + V.size + ' words)', V.size);
    const { S } = load(); const miss = S.grammar().phrases.filter(p => p !== '[unk]').flatMap(p => p.split(' ')).filter(x => !V.has(x));
    ok(miss.length === 0, 'every word of every built-in saying is a word the model knows', [...new Set(miss)].slice(0, 20)); }
  // ---------- 3) the server
  fs.copyFileSync(process.env.WORKER, path.join(app, 'worker.js'));
  const port = 23000 + Math.floor(Math.random() * 2000), db = path.join(dir, 'd.db'), url = `http://127.0.0.1:${port}/`;
  srv = spawn(process.execPath, ['--no-warnings', path.join(BE, 'ops/iran-server/server.mjs')], { env: { ...process.env, APP_DIR: app, DB_FILE: db, RUN_DIR: dir, PORT: String(port), HOST: '127.0.0.1', IMPORT_KEY: '', BACKUP_HASH: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
  for (let i = 0; i < 150 && !/listening/.test(log); i++) await W(100);
  const PW = { staff: 'tstaff2xx', manager: 'tmgr2xxxx', consultant: 'tcons2xxx', doctor: 'tdoc2xxxx', surgery: 'tsurg2xxx', lab: 'tlab2xxxx', inventory: 'tinv2xxxx' }; /* the accountant has only personal accounts (users); its map ACC_ACTIONS gets stt2 the same way */
  const call = async (role, action, body = {}) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, password: role ? PW[role] : undefined, ...body }) })).json();
  await call(null, 'ping');
  { const s = new DatabaseSync(db); for (const [k, pw] of Object.entries(PW)) s.prepare("INSERT OR REPLACE INTO kv (k, v, t) VALUES (?, ?, 0)").run('pw:' + k, crypto.createHash('sha256').update('ipk|' + pw).digest('hex')); s.close(); }
  let j = await call('staff', 'stt2', { op: 'get' }); ok(j.ok && j.v && j.v.terms === '' && j.v.fix === '', 'stt2 get (reception): empty tables at first', j);
  j = await call(null, 'stt2', { op: 'get' }); ok(!j.ok, 'stt2 without a password: refused', j);
  for (const r of Object.keys(PW)) { j = await call(r, 'stt2', { op: 'get' }); ok(j.ok && j.v && j.v.fix === '', 'stt2 get by ' + r + ': allowed', j) }
  j = await call('staff', 'stt2', {}); ok(j.ok && j.v, 'stt2 without op = get', j);
  for (const r of Object.keys(PW).filter(r => r !== 'manager')) { j = await call(r, 'stt2', { op: 'set', v: { terms: 'a', fix: 'b = c' } }); ok(!j.ok && /مدیر/.test(j.error), 'stt2 set by ' + r + ': refused «… با مدیر است»', j) }
  for (const op of ['nope', 'SET', 5]) { j = await call('manager', 'stt2', { op }); ok(!j.ok, 'stt2 with op ' + J(op) + ': refused', j) }
  ok((await call('staff', 'stt2', { op: 'get' })).v.fix === '', '… refused writes changed nothing');
  const audits = () => { const s = new DatabaseSync(db); const n = s.prepare("SELECT COUNT(*) n FROM audit WHERE action='stt2'").get().n; s.close(); return n };
  ok(audits() === 0, 'reads are not written to the change log', audits());
  j = await call('manager', 'stt2', { op: 'set', v: { terms: 'فلپ\u0007 | فل پ\r\n\r\n  ساب جینجیوال  ', fix: 'اک پاژن آب = اکلوژن آف\n' + 'ب'.repeat(300) } });
  ok(audits() === 1, 'a manager\'s save is written to the change log', audits());
  ok(j.ok && j.v.terms === 'فلپ | فل پ\nساب جینجیوال' && j.v.fix.split('\n')[1].length === 200, 'stt2 set by the manager: saved, control characters and empty lines removed, a line cut at 200', j.v);
  j = await call('consultant', 'stt2', { op: 'get' }); ok(j.ok && j.v.terms === 'فلپ | فل پ\nساب جینجیوال' && /^اک پاژن آب = اکلوژن آف/.test(j.v.fix), '… and every role reads the same', j.v);
  j = await call('manager', 'stt2', { op: 'set', v: { terms: Array.from({ length: 900 }, (_, i) => 'اصطلاح' + i).join('\n'), fix: 7 } });
  ok(j.ok && j.v.terms.split('\n').length === 400 && j.v.terms.length <= 20000 && j.v.fix === '7', 'at most 400 lines, 20000 letters; a number is kept as text', [j.v.terms.split('\n').length, j.v.fix]);
  { const s = new DatabaseSync(db); const n = s.prepare("SELECT COUNT(*) n FROM kv WHERE k='stt2'").get().n; s.close(); ok(n === 1, 'kept in one kv row (stt2)', n) }
  // ---------- 4) the page
  const wav = path.join(dir, 'test.wav'); fs.copyFileSync(process.env.STT_WAV || path.join(BE, 'tests/plans/stt1-voice/test-fa.wav'), wav);
  br = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'], executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav, '--autoplay-policy=no-user-gesture-required'] });
  const PE = [];
  const login = async (role, vw = 1400, vh = 900, o = {}) => {
    const c = await br.newContext({ viewport: { width: vw, height: vh }, locale: 'fa-IR', timezoneId: 'Asia/Tehran', colorScheme: o.dark ? 'dark' : 'light' });
    const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', d => d.dismiss());
    await p.goto(url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', PW[role]); await p.click('#lgGo'); await W(2500);
    await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(e => e.remove()));
    if (o.dark) await p.evaluate(() => { document.documentElement.dataset.theme = 'dark' });
    return { c, p } };
  const speak = async p => { await p.evaluate(() => { document.querySelector('[data-rfab="rc"]').click() }); await W(500); await p.focus('#rc_note'); await W(300);
    await p.evaluate(() => { const t = document.getElementById('rc_note'); t.value = ''; });
    await p.click('.stt1b'); for (let i = 0; i < 400; i++) { if (await p.evaluate(() => document.querySelector('.stt1b').classList.contains('stt1rec'))) break; await W(100) }
    await W(7500); await p.click('.stt1b');
    for (let i = 0; i < 60; i++) { if (await p.evaluate(() => { const b = document.querySelector('.stt1b'); return !b.classList.contains('stt1rec') && !b.classList.contains('stt1ld') })) break; await W(100) }
    await W(300); return p.evaluate(() => document.getElementById('rc_note').value) };
  // a) empty tables: the same words as stt1, nothing replaced by mistake
  await call('manager', 'stt2', { op: 'set', v: { terms: '', fix: '' } });
  { const { c, p } = await login('staff'); const v = await speak(p);
    const st = await p.evaluate(() => ({ g: !!(window.STT2 && STT2.grammar().phrases.length > 200) }));
    ok(st.g, 'the page has the term list (STT2)', st);
    ok(/عرضه/.test(v) && /ندارم/.test(v) && !/[A-Za-z]/.test(v), 'empty tables: the spoken text as before («… عرضه … ندارم»), no word replaced by mistake', v);
    await c.close(); }
  // b) the clinic's tables: a term heard clearly («ندارم», said here as «نداریم») replaces the word; the correction table is applied
  await call('manager', 'stt2', { op: 'set', v: { terms: 'نداریم | ندارم', fix: 'عرضه = عرضه‌ی' } });
  { const { c, p } = await login('staff'); const v = await speak(p);
    ok(/عرضه‌ی/.test(v), 'the correction table is applied to what was said («عرضه» → «عرضه‌ی»)', v);
    ok(/نداریم/.test(v) && !/ندارم/.test(v), 'the second recognizer heard the clinic\'s term and it replaced the main words at that time («ندارم» → «نداریم»)', v);
    await c.close(); }
  await call('manager', 'stt2', { op: 'set', v: { terms: '', fix: '' } });
  // c) settings: only the manager sees the two boxes; saved and read back
  { const { c, p } = await login('staff'); await p.evaluate(() => document.getElementById('tabSet') && document.getElementById('tabSet').click()); await W(1200);
    ok(await p.evaluate(() => { const e = document.getElementById('set_stt2'); return !!e && e.hidden }), 'reception\'s settings: no voice-to-text tables'); await c.close(); }
  for (const [vw, vh, dark] of [[1400, 900, false], [375, 812, false], [375, 812, true]]) {
    const { c, p } = await login('manager', vw, vh, { dark }); await p.evaluate(() => document.getElementById('tabSet').click()); await W(1500);
    const s = await p.evaluate(() => { const e = document.getElementById('set_stt2'), a = document.getElementById('set_stt2f'), b = document.getElementById('set_stt2t'); const r = e && e.getBoundingClientRect();
      return { shown: !!e && !e.hidden, a: !!a, b: !!b, ph: a && a.placeholder, w: r && Math.round(r.width), hs: document.documentElement.scrollWidth > innerWidth + 1 } });
    ok(s.shown && s.a && s.b && /اک پاژن آب = اکلوژن آف/.test(s.ph) && !s.hs, `${vw}x${vh}${dark ? ' dark' : ''}: the manager sees «تبدیل صدا به متن» with the two boxes, no horizontal scroll`, s);
    await p.evaluate(() => document.getElementById('set_stt2').scrollIntoView({ block: 'center' })); await W(300);
    await p.screenshot({ path: path.join(SHOT, `settings-${vw}${dark ? '-dark' : ''}.png`) });
    if (vw === 1400) {
      await p.fill('#set_stt2f', 'اک پاژن آب = اکلوژن آف'); await p.fill('#set_stt2t', 'فلپ | فل پ');
      await p.evaluate(() => document.getElementById('sSave').click()); await W(2500);
      const m = await p.evaluate(() => document.getElementById('sMsg').textContent);
      j = await call('staff', 'stt2', { op: 'get' }); ok(/ذخیره شد/.test(m) && j.v.fix === 'اک پاژن آب = اکلوژن آف' && j.v.terms === 'فلپ | فل پ', '«ذخیره تنظیمات» saves the two tables', { m, v: j.v });
      ok(await p.evaluate(() => STT2.get().fix === 'اک پاژن آب = اکلوژن آف' && STT2.grammar().map['فل پ'] === 'فلپ'), '… and this page uses them at once');
      await p.evaluate(() => { document.getElementById('sSheet').hidden = true; document.getElementById('tabSet').click() }); await W(1500);
      const back = await p.evaluate(() => [document.getElementById('set_stt2f').value, document.getElementById('set_stt2t').value]);
      ok(back[0] === 'اک پاژن آب = اکلوژن آف' && back[1] === 'فلپ | فل پ', '… and are shown again when the settings open', back);
      // nothing changed → no write
      const before = new DatabaseSync(db).prepare("SELECT t FROM kv WHERE k='stt2'").get().t; await W(1100);
      await p.evaluate(() => document.getElementById('sSave').click()); await W(2000);
      const after = new DatabaseSync(db).prepare("SELECT t FROM kv WHERE k='stt2'").get().t; ok(before === after, 'a save without changes in the two boxes does not write them again', [before, after]);
    }
    await c.close(); }
  ok(PE.length === 0, 'no page errors', PE.slice(0, 5));
} catch (e) { ok(false, 'test crashed: ' + (e && e.stack || e)) }
finally { try { br && await br.close() } catch (e) { } try { srv && srv.kill() } catch (e) { } try { fs.rmSync(dir, { recursive: true, force: true }) } catch (e) { } }
console.log(bad ? `\n${bad} FAILED` : '\nALL OK'); process.exit(bad ? 1 : 0);
