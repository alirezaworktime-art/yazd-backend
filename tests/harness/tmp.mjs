// Temp folder for one test run (worker copy + test DB). Removed when the test process ends, pass or fail
// (also on an uncaught error or process.exit). Folders of the same prefix older than a day — left by runs that
// were killed hard — are removed at the next start. Only folders this prefix creates under os.tmpdir() are touched.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const DAY = 864e5, runs = [], swept = new Set();
const rm = d => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) } catch (e) { } };
let hooked = false;
function hook() {
  if (hooked) return; hooked = true;
  process.on('exit', () => { for (const r of runs) { try { r.stop && r.stop() } catch (e) { } } for (const r of runs) rm(r.dir) });
}
function sweep(prefix) {
  if (swept.has(prefix)) return; swept.add(prefix);
  const t = os.tmpdir(), old = Date.now() - DAY;
  let names = []; try { names = fs.readdirSync(t) } catch (e) { return }
  for (const n of names) { if (!n.startsWith(prefix)) continue; const d = path.join(t, n);
    try { const s = fs.statSync(d); if (s.isDirectory() && s.mtimeMs < old) rm(d) } catch (e) { } }
}
// prefix: e.g. 'au-' or 'h-'; stop: optional function that stops the test server before its folder is removed
export function runDir(prefix, stop) {
  sweep(prefix); hook();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); runs.push({ dir, stop }); return dir;
}
