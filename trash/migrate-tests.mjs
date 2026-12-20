// One-time move of patches/ (history, kept for reference): tests → tests/<feature>/<dir>/ (shared helpers → tests/harness/),
// the old patch method's files (SPEC, generators, patch copies, build/publish scripts, screenshots) → docs/history/<dir>/.
// Every relative path literal in the moved code is resolved against its OLD place and rewritten for the NEW place.
//   node tools/migrate-tests.mjs [--dry]
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url'; import { execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..'), P = path.join(root, 'patches');
const dry = process.argv.includes('--dry');
const rel = p => path.relative(root, p).split(path.sep).join('/');
const FEAT = [['other-clinics', /\boc\d|other clinic|oclin|سایر کلینیک/i], ['lab', /\blab\d?\b|lab[A-Z]|labNew|hani|لابراتوار/], ['inventory', /\binv\d?\b|inventory|stock|انبار|fixture stock|موجودی/i],
  ['finance', /payAdd|cheque|\bchq|refund|settle|deposit|depEdit|cash|fin[A-Z]|invoice|tariff|تعرفه|بیعانه|مالی|سهم/i], ['prosthesis', /pros|psess|پروتز|روکش/i],
  ['surgery', /surg|implant|جراحی|فیکسچر/i], ['appointments', /appt|appointment|نوبت/i], ['archive', /fxArc|arc\d|archive|paper file|پرونده‌ی کاغذی|جا مانده/i],
  ['reports', /report|m1Rep|mgr|dashboard|گزارش/i], ['auth', /userSave|password|account|login|حساب شخصی/i], ['plans', /plan|consult|undecided|queue|intake|طرح|مشاور/i]];
const HARNESS = new Set(['h', 'audit']);
const isHistory = f => /^(SPEC.*\.md|.*\.md|gen.*\.m?js|patch-.*\.mjs|docs-.*\.mjs|build-.*\.sh|pub-.*\.sh|deploy.*|check-.*\.sh|mk.*\.py|.*\.py|srv\.js|client\.js|.*\.png|.*\.out|.*\.html)$/i.test(f);
const dirs = fs.readdirSync(P, { withFileTypes: true }).filter(d => d.isDirectory() && !/^reg-/.test(d.name)).map(d => d.name);
// feature per dir: score the test files (and SPEC title if any)
const feat = {};
for (const d of dirs) { if (HARNESS.has(d)) { feat[d] = 'harness'; continue; }
  const txt = fs.readdirSync(path.join(P, d)).filter(f => !isHistory(f) || /^SPEC/i.test(f)).map(f => fs.readFileSync(path.join(P, d, f), 'utf8')).join('\n');
  const sc = FEAT.map(([f, re]) => [f, (txt.match(new RegExp(re.source, 'g' + (re.flags.includes('i') ? 'i' : ''))) || []).length]).sort((a, b) => b[1] - a[1]);
  feat[d] = sc[0][1] ? sc[0][0] : 'plans'; }
// reviewed by hand
Object.assign(feat, { o3s: 'finance', m59a: 'lab', m29: 'archive', m33: 'archive', m34: 'archive', m41b: 'archive', m44b: 'archive', m49a: 'reports', m24: 'harness', m51a: 'plans', m55a: 'plans' });
// the plan: old file → new file
const map = new Map();
for (const d of dirs) for (const f of fs.readdirSync(path.join(P, d), { recursive: true })) {
  const old = path.join(P, d, f); if (fs.statSync(old).isDirectory()) continue;
  const base = path.basename(f), nw = isHistory(base) && !HARNESS.has(d) ? path.join(root, 'docs', 'history', d, f) : path.join(root, 'tests', feat[d], d, f);
  map.set(old, nw); }
for (const f of fs.readdirSync(P)) { const o = path.join(P, f); if (fs.statSync(o).isFile()) map.set(o, /\.out$/.test(f) ? null : path.join(root, 'tests', f)); }   // reg-all.sh, reg-list.sh → tests/
const mapDir = new Map(dirs.map(d => [path.join(P, d), path.join(root, 'tests', feat[d], d)]));
const newOf = p => { const n = path.normalize(p); if (map.has(n)) return map.get(n); if (mapDir.has(n)) return mapDir.get(n); if (n === P) return path.join(root, 'tests');
  if (n.startsWith(P + path.sep)) { const d = n.slice(P.length + 1).split(path.sep)[0]; if (mapDir.has(path.join(P, d))) return path.join(mapDir.get(path.join(P, d)), path.relative(path.join(P, d), n)); } return n; };
// rewrite relative path literals in moved text files
const problems = [], edits = [];
for (const [old, nw] of map) { if (!nw || !/\.(mjs|js|sh|json|py)$/.test(old)) continue; let s = fs.readFileSync(old, 'utf8'), ch = 0;
  s = s.replace(/(['"`])(\.\.?\/[^'"`\s$]*)\1/g, (m, q, p) => { const target = path.resolve(path.dirname(old), p);
    if (!fs.existsSync(target)) return m;
    const t2 = newOf(target); if (map.get(target) === null) problems.push(`${rel(old)} uses an output file ${p}`);
    if (map.has(target) && map.get(target) && map.get(target).includes(path.sep + 'docs' + path.sep + 'history') && nw.includes(path.sep + 'tests' + path.sep)) problems.push(`${rel(old)} uses history file ${p}`);
    let r = path.relative(path.dirname(nw), t2).split(path.sep).join('/'); if (!r.startsWith('.')) r = './' + r; if (p.endsWith('/') && !r.endsWith('/')) r += '/';
    if (r !== p) { ch++; return q + r + q } return m; });
  if (ch) edits.push([old, nw, s, ch]); }
const counts = {}; Object.values(feat).forEach(f => counts[f] = (counts[f] || 0) + 1);
console.log('features:', JSON.stringify(counts)); console.log('files:', map.size, '| to tests:', [...map.values()].filter(x => x && x.includes(path.sep + 'tests' + path.sep)).length, '| to history:', [...map.values()].filter(x => x && x.includes('history')).length, '| path rewrites:', edits.reduce((a, e) => a + e[3], 0), 'in', edits.length, 'files');
if (problems.length) { console.log('PROBLEMS:\n ' + problems.join('\n ')); process.exit(1); }
if (dry) { fs.writeFileSync(path.join(root, 'dist', 'migrate-plan.json'), JSON.stringify({ feat, moves: [...map].map(([a, b]) => [rel(a), b && rel(b)]) }, null, 1)); console.log('dry run: dist/migrate-plan.json'); process.exit(0); }
// move with git (history kept), then write the rewritten contents
for (const [old, nw] of map) { if (!nw) { fs.rmSync(old); continue; } fs.mkdirSync(path.dirname(nw), { recursive: true });
  try { execFileSync('git', ['-C', root, 'mv', '-k', old, nw]) } catch { } if (fs.existsSync(old)) fs.renameSync(old, nw); }
for (const [, nw, s] of edits) fs.writeFileSync(nw, s);
fs.writeFileSync(path.join(root, 'tests', 'features.json'), JSON.stringify(feat, null, 1) + '\n');
console.log('moved; tests/features.json written');
