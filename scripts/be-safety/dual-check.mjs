// Backend safety net, quick form: build the CURRENT tree into a bundle and run tests in dual mode against a golden (old) bundle.
//   node scripts/be-safety/dual-check.mjs <golden-bundle> [test-file …]      default tests: the three CI tests
//   node scripts/be-safety/dual-check.mjs <golden-bundle> --all              all 89 (via scripts/reg-all.mjs)
// Every request runs on the golden worker (the test's) and on the new one; any difference in status, body or database is listed.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import url from 'node:url'; import { spawnSync } from 'node:child_process';
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..', '..');
const [golden, ...rest] = process.argv.slice(2); if (!golden) { console.error('usage: dual-check.mjs <golden-bundle> [tests… | --all]'); process.exit(2); }
const G = path.resolve(golden), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dual-')), NEW = path.join(tmp, 'new.mjs'), LOG = path.join(tmp, 'log.jsonl');
const fe = path.join(root, '..', 'yazd-frontend'), tab = path.join(root, '..', 'yazd-tablet');
let r = spawnSync(process.execPath, [path.join(root, 'scripts', 'build-bundle.mjs'), fe, tab, NEW], { encoding: 'utf8' }); if (r.status) { console.error(r.stderr); process.exit(1); }
r = spawnSync(process.execPath, ['--check', NEW], { encoding: 'utf8' }); if (r.status) { console.error('new bundle does not parse:\n' + r.stderr.slice(0, 2000)); process.exit(1); }
const env = { ...process.env, WORKER: G, DUAL_ORIG: G, DUAL_WORKER: NEW, DUAL_LOG: LOG };
const tests = rest.includes('--all') ? null : rest.length ? rest : ['tests/prosthesis/continue-treatment-stages/continue-treatment-stages.test.mjs', 'tests/finance/plan-edit-deposit/plan-edit-deposit.test.mjs', 'tests/finance/surgery-part-cash-percent/surgery-part-cash-percent.test.mjs'];
const res = [];
if (!tests) { r = spawnSync(process.execPath, [path.join(root, 'scripts', 'reg-all.mjs'), G, 'dual-check'], { cwd: root, env, encoding: 'utf8' }); res.push(r.stdout.trim().split('\n').pop()); }
else for (const t of tests) { r = spawnSync(process.execPath, [path.join(root, 'scripts', 'run-test.mjs'), t], { cwd: root, env, encoding: 'utf8' }); res.push(`${t}: ${/ALL OK/.test(r.stdout) ? 'ALL OK' : 'FAIL'}`); }
const L = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map(x => JSON.parse(x)) : [];
let req = 0; for (const f of fs.readdirSync(tmp)) if (f.endsWith('.count')) req += JSON.parse(fs.readFileSync(path.join(tmp, f), 'utf8')).requests;
const DA = L.filter(x => x.diffs), TO = DA.filter(x => x.timeOnly), D = DA.filter(x => !x.timeOnly), W = L.filter(x => x.warning);
res.forEach(x => console.log(x));
console.log(`dual: ${L.filter(x => x.start).length} servers, ${req} requests, ${D.length} with differences, ${TO.length} time-only (same data, clock read a different number of times), ${W.length} warnings`);
D.slice(0, 30).forEach(x => console.log(`  #${x.k} ${x.action}: ${x.diffs.map(d => d.slice(0, 300)).join(' | ')}`)); W.slice(0, 10).forEach(x => console.log('  warning: ' + x.warning));
console.log('log: ' + LOG);
process.exit(D.length || W.length || res.some(x => /FAIL/.test(x)) ? 1 : 0);
