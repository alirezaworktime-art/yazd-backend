// Full regression, cross-platform (PowerShell, cmd, Git Bash, Linux): node scripts/reg-all.mjs <bundle> <tag>
// Same tests, same order, same output as tests/reg-all.sh: the list is read from that file,
// 4 parallel streams (REG_STREAMS to change), 580 s per test (REG_TIMEOUT, seconds), output tests/out/reg-<tag>.out.
// The streams share one queue, longest test first (durations of the last run, tests/out/reg-times.json or REG_TIMES; unknown = first),
// so no stream idles while another still has a long tail. A test that fails is then run again alone, with nothing else
// running (REG_RERUN=0 to skip); both results are kept: the line shows the first run, a "rerun alone:" line follows.
// Differences, only where reg-all.sh cannot work on Windows: --import shims are file:// URLs, CHROME is found like
// scripts/run-test.mjs, a timeout kills the whole process tree (Chrome and test servers too), and a summary line is printed.
// Exit code 0 as before; results are in the .out file. OLD (bundle for paper-file-credit.test.mjs) can be set in the environment.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const W = path.join(root, 'tests');
const [bundle, tag] = process.argv.slice(2);
if (!bundle || !tag) { console.error('usage: node scripts/reg-all.mjs <bundle> <tag>'); process.exit(2); }
const B = path.resolve(bundle);
if (!fs.existsSync(B)) { console.error('bundle not found: ' + B); process.exit(2); }

// the test list: the L=( ... ) array of tests/reg-all.sh, one source of truth (entries: kind <feature>/<dir> file)
const sh = fs.readFileSync(path.join(W, 'reg-all.sh'), 'utf8').replace(/\r/g, '');
const m = sh.match(/^L=\((.*)\)\s*$/m);
if (!m) { console.error('test list L=( … ) not found in tests/reg-all.sh'); process.exit(2); }
const L = [...m[1].matchAll(/"([^"]*)"/g)].map(x => x[1].trim().split(/\s+/));
const EXPECT = Number(process.env.REG_EXPECT || 365);
if (L.length !== EXPECT || L.some(e => e.length !== 3)) { console.error(`test list: read ${L.length} entries (expected ${EXPECT}, each "kind dir file")`); process.exit(2); }

// REG_SHARD=2/6: only the second of six equal parts of the list (each test is in exactly one part); used by the GitHub workflow, one machine per part
const [part, parts] = (process.env.REG_SHARD || '1/1').split('/').map(Number);
if (!(part >= 1 && part <= parts)) { console.error('REG_SHARD must look like 2/6'); process.exit(2); }
if (parts > 1) L.splice(0, L.length, ...L.filter((e, i) => i % parts === part - 1));

const STREAMS = Math.max(1, Number(process.env.REG_STREAMS || 4)), TIMEOUT = Number(process.env.REG_TIMEOUT || 580) * 1000;
const env = { ...process.env, WORKER: B, OLD: process.env.OLD || path.join(W, 'clean', 'm41-clean.mjs') };
if (!env.CHROME && process.platform === 'win32') { // same as scripts/run-test.mjs
  const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const c = pf.flatMap(d => [d + '\\Google\\Chrome\\Application\\chrome.exe', d + '\\Microsoft\\Edge\\Application\\msedge.exe']).find(p => fs.existsSync(p));
  if (c) env.CHROME = c;
}
const shim = f => url.pathToFileURL(path.join(W, f)).href;
const killTree = p => { try { if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); else process.kill(-p.pid, 'SIGTERM'); } catch { } };

// one test: like one() in reg-all.sh — keep lines matching ^FAIL|ALL OK|FAILED|ERR|Error, each cut to 260 chars, joined by spaces
const BAD = /FAIL|ERR|\b(?:[A-Z]\w*)?Error\b/; // an error («Error», «TypeError»), not a column name like «emailError»
const KEEP = /^FAIL|ALL OK|FAILED|ERR|\b(?:[A-Z]\w*)?Error\b/;
const one = ([kind, dir, file]) => new Promise(res => { const s0 = Date.now();
  const args = ['--no-warnings', '--import', shim('harness/same-day-shim.mjs'), ...(kind === 'run' ? ['--import', shim('harness/lab-old-shim.mjs')] : []), file];
  const p = spawn(process.execPath, args, { cwd: path.join(W, dir), env: process.env.API_TRACE_DIR ? { ...env, API_TRACE: path.join(process.env.API_TRACE_DIR, (dir + "_" + file).replace(/[^A-Za-z0-9._-]+/g, "_") + ".trace") } : env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let buf = '';
  p.stdout.on('data', d => buf += d); p.stderr.on('data', d => buf += d);
  const t = setTimeout(() => killTree(p), TIMEOUT);
  p.on('close', () => { clearTimeout(t); const out = buf.replace(/\r/g, '').split('\n').filter(l => KEEP.test(l)).map(l => l.slice(0, 260)).join(' ');
    res({ line: `== ${file}: ${out ? out + ' ' : 'NO OUTPUT'}`, ms: Date.now() - s0 }); }); // trailing space as in reg-all.sh (tr '\n' ' ')
  p.on('error', e => { clearTimeout(t); res({ line: `== ${file}: ERR spawn ${e.message}`, ms: Date.now() - s0 }); });
});

const OUT = path.join(W, 'out'), O = path.join(OUT, 'reg-' + tag); fs.mkdirSync(O, { recursive: true });
for (const f of fs.readdirSync(O)) if (f.endsWith('.out')) fs.rmSync(path.join(O, f));
const t0 = Date.now();
const TIMES = process.env.REG_TIMES || path.join(OUT, 'reg-times.json'), key = e => e.join(' ');
let last = {}; try { last = JSON.parse(fs.readFileSync(TIMES, 'utf8')); } catch { }
const order = L.map((e, i) => i).sort((a, b) => (last[key(L[b])] ?? Infinity) - (last[key(L[a])] ?? Infinity) || a - b);
const res = new Array(L.length); let next = 0;
await Promise.all(Array.from({ length: STREAMS }, async (_, s) => {
  const f = path.join(O, `s${s}.out`);
  while (next < order.length) { const i = order[next++]; res[i] = await one(L[i]); fs.appendFileSync(f, res[i].line + '\n'); console.log(res[i].line.slice(0, 160)); }
  fs.appendFileSync(f, 'DONE\n');
}));
const bad = r => !(/ALL OK/.test(r.line) && !BAD.test(r.line));
const t1 = Date.now();
if (process.env.REG_RERUN !== '0') for (let i = 0; i < L.length; i++) if (bad(res[i])) { const r = await one(L[i]); res[i].again = r.line; console.log('rerun alone: ' + r.line.slice(0, 160)); }
const times = { ...last }; L.forEach((e, i) => { times[key(e)] = res[i].ms; }); fs.writeFileSync(TIMES, JSON.stringify(times, null, 1));
const all = res.map(r => r.line + '\n' + (r.again ? 'rerun alone: ' + r.again + '\n' : '')).join('') + 'ALLDONE\n';
fs.writeFileSync(path.join(OUT, `reg-${tag}.out`), all);
const lines = res.map(r => r.line);
const ok = lines.filter(l => /ALL OK/.test(l) && !BAD.test(l)).length;
const none = lines.filter(l => l.endsWith('NO OUTPUT')).length;
const again = res.filter(r => r.again), fixed = again.filter(r => !bad({ line: r.again })).length;
console.log(`summary: ${lines.length} tests, ${ok} ALL OK, ${lines.length - ok - none} with FAIL/ERR, ${none} no output, ${Math.round((t1 - t0) / 1000)} s` + (again.length ? `; rerun alone: ${again.length}, ${fixed} ALL OK alone, ${Math.round((Date.now() - t1) / 1000)} s` : '') + ` → tests/out/reg-${tag}.out`);
