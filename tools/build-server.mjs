// The server code lives in src/server/<feature>/…; src/server/order.json is the run order. This joins the files exactly in
// that order (no separators, no changes) — the result is the server part of the worker bundle (scripts/build-bundle.mjs).
//   node tools/build-server.mjs                 print size and md5 of the joined server code
//   node tools/build-server.mjs --out <file>    write it to <file>
//   node tools/build-server.mjs --check <file>  compare with <file> (e.g. an older src/server.js) → "same" / "DIFFERENT"
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url'; import crypto from 'node:crypto';
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..'), DIR = path.join(root, 'src', 'server');
export function serverSource() {
  const { files } = JSON.parse(fs.readFileSync(path.join(DIR, 'order.json'), 'utf8'));
  const seen = new Set(); for (const f of files) { if (seen.has(f)) throw new Error('listed twice in order.json: ' + f); seen.add(f); }
  const onDisk = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.js')) onDisk.push(path.relative(DIR, p).split(path.sep).join('/')); } })(DIR);
  const missing = onDisk.filter(f => !seen.has(f)); if (missing.length) throw new Error('not in order.json (would be left out): ' + missing.join(', '));
  return files.map(f => fs.readFileSync(path.join(DIR, f), 'utf8')).join('');
}
if (import.meta.url === url.pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2), s = serverSource(), md5 = crypto.createHash('md5').update(s).digest('hex');
  if (a[0] === '--out') { fs.writeFileSync(a[1], s); console.log('wrote', a[1], s.length, 'bytes', md5); }
  else if (a[0] === '--check') { const o = fs.readFileSync(a[1], 'utf8'); console.log(o === s ? 'same' : 'DIFFERENT', md5); process.exit(o === s ? 0 : 1); }
  else console.log(s.length, 'bytes', md5);
}
