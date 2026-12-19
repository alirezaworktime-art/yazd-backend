// sig1-h: the Windows fingerprint helper yazd-frontend/tools/fp-helper/fp-helper.ps1 (Futronic scanner, 127.0.0.1:17917) and its Node twin
// tests/harness/fp-fake.mjs. On Windows the REAL helper runs (Windows PowerShell 5.1, -Mock on free ports) and is checked against the fixed contract:
// /status, /capture (PNG, w/h, q), CORS allow / deny (403, nothing captured), preflight incl. Private-Network, busy, bad requests, Host guard,
// 127.0.0.1 only, config.json editing, no-DLL / wrong-bitness / wrong-DLL messages in 64-bit and 32-bit PowerShell; then fp-fake must give the same
// JSON bytes and headers. Review rev-sig1-helper: -Mock (or "mock": true in config.json) answers only http://localhost / http://127.0.0.1 pages
// (or no Origin); the clinic sites get /status device false with the Persian «حالت آزمایشی» message and /capture {"ok":false,"code":"error"} at once. On other systems (CI Linux) only fp-fake is checked and the helper part prints a skip note.
// Review fixes (sig1): POST /cancel ends a running capture with code "cancel" (same CORS / Host / Origin checks); more than one Origin header → 403;
// bodies must be strict JSON objects with an optional numeric "timeout" (else 400); slow / dripping / silent local connections cannot starve the
// helper (whole-request deadline 5 s, at most 24 readers); the scanner loop (-SelfTest, scripted ftrScanAPI answers) keeps waiting on the Futronic
// "no finger / moving finger / no frame" codes and ends only on real device errors (Persian messages); install-startup.ps1 / uninstall-startup.ps1
// keep the "Run with PowerShell" window open with «برای بستن Enter را بزنید» at the end and on errors.
// run: node scripts/run-test.mjs tests/devices/fingerprint-helper/fingerprint-helper.test.mjs   (FRONTEND=<path of yazd-frontend> to override ../yazd-frontend)
import http from 'node:http'; import net from 'node:net'; import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { startFpFake, MSG } from '../../harness/fp-fake.mjs';

const here = path.dirname(url.fileURLToPath(import.meta.url)), root = path.resolve(here, '..', '..', '..');
const FE = process.env.FRONTEND ? path.resolve(process.env.FRONTEND) : path.resolve(root, '..', 'yazd-frontend');
const DIR = path.join(FE, 'tools', 'fp-helper'), PS1 = path.join(DIR, 'fp-helper.ps1');
const WIN = process.platform === 'win32', WINDIR = process.env.WINDIR || 'C:\\Windows';
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL ' + m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OK_ORIGIN = 'http://localhost:8788'; // a local test page: the only kind of page -Mock answers
const LIVE = ['https://alavi.itpelc.ir', 'https://alavi-stage.itpelc.ir', 'https://roshantalab.impyar.ir']; // clinic sites: allowed, but never served by -Mock

function req(port, { method = 'GET', p = '/status', headers = {}, body = null } = {}) {
  return new Promise(res => {
    const h = { Host: '127.0.0.1:' + port, ...(body != null ? { 'Content-Length': Buffer.byteLength(body) } : {}), ...headers }; for (const k of Object.keys(h)) if (h[k] === null) delete h[k];
    const t0 = Date.now();
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: h, setHost: false }, s => {
      const b = []; s.on('data', d => b.push(d)); s.on('end', () => res({ status: s.statusCode, headers: s.headers, text: Buffer.concat(b).toString('utf8'), ms: Date.now() - t0 }));
    });
    r.on('error', e => res({ status: 0, error: e.code || e.message, headers: {}, text: '', ms: Date.now() - t0 }));
    r.setTimeout(20000, () => r.destroy(new Error('client timeout')));
    if (body != null) r.write(body); r.end();
  });
}
const jparse = t => { try { return JSON.parse(t); } catch { return null; } };
const capture = (port, origin = OK_ORIGIN, body = '{"timeout":15000}') => req(port, { method: 'POST', p: '/capture', headers: { ...(origin ? { Origin: origin } : {}), 'Content-Type': 'application/json' }, body });
function raw(port, data, wait = 4000) { // raw bytes, returns what came back (or '' when the server just closed)
  return new Promise(res => { const s = net.connect(port, '127.0.0.1'); let out = ''; const done = () => { clearTimeout(t); res(out); };
    s.on('connect', () => { if (data) s.write(data); }); s.on('data', d => out += d.toString('utf8')); s.on('close', done); s.on('error', done);
    const t = setTimeout(() => { s.destroy(); }, wait); });
}
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const connects = (host, port) => new Promise(r => { const s = net.connect({ host, port }); const t = setTimeout(() => { s.destroy(); r(false); }, 1500);
  s.on('connect', () => { clearTimeout(t); s.destroy(); r(true); }); s.on('error', () => { clearTimeout(t); r(false); }); });
const isPng = d => { const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(d || ''); if (!m) return null; const b = Buffer.from(m[1], 'base64');
  if (b.length < 33 || b.toString('latin1', 1, 4) !== 'PNG' || b.toString('latin1', 12, 16) !== 'IHDR') return null; return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };
const shape = j => j && Object.keys(j).map(k => k + ':' + (j[k] === null ? 'null' : typeof j[k])).join(',');
const CORS_KEYS = ['access-control-allow-origin', 'vary', 'access-control-allow-methods', 'access-control-allow-headers', 'access-control-allow-private-network', 'access-control-max-age', 'content-type', 'allow'];
const corsOf = r => CORS_KEYS.map(k => k + '=' + (r.headers[k] ?? '')).join('|');

const procs = [];
async function startHelper(args, { ps = path.join(WINDIR, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') } = {}) {
  const port = await freePort();
  const p = spawn(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', PS1, '-Port', String(port), ...args], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  procs.push(p); let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  for (let i = 0; i < 120; i++) { if (/listening on/.test(out) || p.exitCode !== null) break; await sleep(250); }
  return { port, p, out: () => out };
}
const stopAll = () => { for (const p of procs) try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { } };

// the shared scenario: run on the real helper (mock) and on fp-fake, return the answers for the byte comparison
async function scenario(port, who) {
  const R = {};
  // status, with and without Origin
  const s1 = await req(port, { headers: { Origin: OK_ORIGIN } }); R.status = s1;
  ok(s1.status === 200, `${who}: GET /status 200 (${s1.status} ${s1.error || ''})`);
  ok(s1.text === '{"ok":true,"app":"impyar-fp","v":1,"device":true,"model":"mock"}', `${who}: status body exact (${s1.text.slice(0, 120)})`);
  ok(s1.headers['access-control-allow-origin'] === OK_ORIGIN && s1.headers.vary === 'Origin', `${who}: status echoes the allowed Origin + Vary`);
  ok(/^application\/json; charset=utf-8$/.test(s1.headers['content-type'] || ''), `${who}: JSON content type`);
  const s2 = await req(port); ok(s2.status === 200 && !s2.headers['access-control-allow-origin'], `${who}: no Origin (opened in the browser) → 200 without CORS`);
  const s3 = await req(port, { p: '/status?x=1', headers: { Origin: 'http://localhost:5173' } });
  ok(s3.status === 200 && s3.headers['access-control-allow-origin'] === 'http://localhost:5173', `${who}: http://localhost:<port> allowed, query ignored`);
  const s4 = await req(port, { headers: { Origin: 'http://127.0.0.1:8080' } }); ok(s4.status === 200 && s4.headers['access-control-allow-origin'] === 'http://127.0.0.1:8080', `${who}: http://127.0.0.1:<port> allowed`);
  for (const o of ['https://alavi-stage.itpelc.ir', 'https://roshantalab.impyar.ir', 'http://localhost']) {
    const r = await req(port, { headers: { Origin: o } }); ok(r.status === 200 && r.headers['access-control-allow-origin'] === o, `${who}: ${o} allowed`); }
  // denied origins
  for (const o of ['https://evil.example', 'null', 'https://alavi.itpelc.ir.evil.com', 'http://alavi.itpelc.ir', 'https://localhost:3000', 'http://localhost.evil.com:80', 'http://localhost:80x', 'http://127.0.0.2:80']) {
    const r = await req(port, { headers: { Origin: o } });
    ok(r.status === 403 && !r.headers['access-control-allow-origin'], `${who}: Origin ${o} → 403 without CORS (${r.status})`);
    ok(r.text === JSON.stringify({ ok: false, code: 'error', error: MSG.Forbidden }), `${who}: 403 body (${r.text.slice(0, 80)})`); R.forbidden = r;
  }
  // preflight
  const pf = await req(port, { method: 'OPTIONS', p: '/capture', headers: { Origin: OK_ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type', 'Access-Control-Request-Private-Network': 'true' } });
  R.preflight = pf;
  ok(pf.status === 204 && pf.text === '', `${who}: OPTIONS /capture → 204 empty (${pf.status})`);
  ok(pf.headers['access-control-allow-origin'] === OK_ORIGIN, `${who}: preflight echoes Origin`);
  ok(pf.headers['access-control-allow-methods'] === 'GET, POST, OPTIONS', `${who}: Allow-Methods (${pf.headers['access-control-allow-methods']})`);
  ok(pf.headers['access-control-allow-headers'] === 'Content-Type', `${who}: Allow-Headers (${pf.headers['access-control-allow-headers']})`);
  ok(pf.headers['access-control-allow-private-network'] === 'true', `${who}: Allow-Private-Network true`);
  const pf2 = await req(port, { method: 'OPTIONS', p: '/status', headers: { Origin: 'http://localhost:4000', 'Access-Control-Request-Method': 'GET' } });
  ok(pf2.status === 204 && pf2.headers['access-control-allow-private-network'] === 'true', `${who}: OPTIONS /status → 204`);
  const pf3 = await req(port, { method: 'OPTIONS', p: '/capture', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Private-Network': 'true' } });
  ok(pf3.status === 403 && !pf3.headers['access-control-allow-origin'] && !pf3.headers['access-control-allow-private-network'], `${who}: preflight from another origin → 403, no CORS headers`);
  // capture
  const c1 = await capture(port); const j1 = jparse(c1.text); R.capture = c1;
  ok(c1.status === 200 && j1 && j1.ok === true, `${who}: POST /capture ok (${c1.status} ${c1.text.slice(0, 100)})`);
  ok(shape(j1) === 'ok:boolean,png:string,w:number,h:number,q:number', `${who}: capture keys/types (${shape(j1)})`);
  const im = isPng(j1 && j1.png); ok(im && im.w === j1.w && im.h === j1.h && j1.w === 320 && j1.h === 480, `${who}: PNG data URL, native 320x480 = w/h (${JSON.stringify(im)})`);
  ok(j1 && Number.isInteger(j1.q) && j1.q >= 0 && j1.q <= 100, `${who}: q 0-100 (${j1 && j1.q})`);
  ok(c1.headers['access-control-allow-origin'] === OK_ORIGIN, `${who}: capture echoes Origin`);
  const c0 = await capture(port, OK_ORIGIN, ''); ok(jparse(c0.text)?.ok === true, `${who}: empty body → default timeout, ok`);
  const c0b = await capture(port, null, '{}'); ok(jparse(c0b.text)?.ok === true && !c0b.headers['access-control-allow-origin'], `${who}: capture without Origin (local program) ok`);
  // another origin: 403 at once, nothing captured (the next allowed capture is not busy)
  const ev = await capture(port, 'https://evil.example');
  ok(ev.status === 403 && ev.ms < 500, `${who}: capture from another origin → 403 at once (${ev.status}, ${ev.ms} ms)`);
  const evn = await capture(port, 'null'); ok(evn.status === 403, `${who}: capture from Origin null → 403`);
  const [a, b] = await Promise.all([capture(port, 'https://evil.example'), (async () => { await sleep(20); return capture(port); })()]);
  ok(a.status === 403 && jparse(b.text)?.ok === true, `${who}: a refused capture never holds the scanner (${a.status} / ${b.text.slice(0, 60)})`);
  // -Mock never serves the clinic sites (sig1 review: a synthetic print must not reach a real patient's consent PDF): status device false with
  // the Persian «حالت آزمایشی» message, capture refused at once without an image; CORS is still echoed so the page can show the message
  for (const o of LIVE) {
    const st = await req(port, { headers: { Origin: o } }); R.mockLive = st;
    ok(st.status === 200 && st.headers['access-control-allow-origin'] === o && st.text === JSON.stringify({ ok: true, app: 'impyar-fp', v: 1, device: false, model: 'mock', error: MSG.MockLocal }), `${who}: -Mock, Origin ${o}: status device false + «حالت آزمایشی» (${st.status} ${st.text.slice(0, 90)})`);
    const pf = await req(port, { method: 'OPTIONS', p: '/capture', headers: { Origin: o, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Private-Network': 'true' } });
    ok(pf.status === 204 && pf.headers['access-control-allow-origin'] === o, `${who}: -Mock, ${o}: preflight still 204 (${pf.status})`);
    const cc = await capture(port, o); R.mockLiveCap = cc;
    ok(cc.status === 200 && cc.headers['access-control-allow-origin'] === o && cc.text === JSON.stringify({ ok: false, code: 'error', error: MSG.MockLocal }) && cc.ms < 500, `${who}: -Mock, ${o}: capture refused at once, no image (${cc.status}, ${cc.ms} ms, ${cc.text.slice(0, 70)})`);
  }
  for (const o of ['http://localhost', 'http://127.0.0.1:8080']) { const r = await req(port, { headers: { Origin: o } }); ok(jparse(r.text)?.device === true, `${who}: -Mock, local page ${o}: device true`); }
  const [l1, l2] = await Promise.all([capture(port, LIVE[0]), (async () => { await sleep(20); return capture(port); })()]);
  ok(jparse(l1.text)?.ok === false && jparse(l2.text)?.ok === true, `${who}: a refused -Mock capture never holds the scanner (${l1.text.slice(0, 40)} / ${l2.text.slice(0, 40)})`);
  // busy: one at a time
  const [b1, b2] = await Promise.all([capture(port), (async () => { await sleep(150); return capture(port); })()]);
  const k1 = jparse(b1.text), k2 = jparse(b2.text); R.busy = b2;
  ok(k1?.ok === true && k2?.ok === false && k2.code === 'busy' && b2.status === 200, `${who}: second capture while one runs → busy (${b1.text.slice(0, 30)} / ${b2.text.slice(0, 80)})`);
  ok(b2.text === JSON.stringify({ ok: false, code: 'busy', error: MSG.Busy }), `${who}: busy body`);
  ok(b2.ms < 500, `${who}: busy answers at once (${b2.ms} ms)`);
  const s5 = await req(port, { headers: { Origin: OK_ORIGIN } }); ok(s5.status === 200, `${who}: status still answers`);
  // POST /cancel (sig1 fix): the page ends a running capture when the consent sheet is closed or opened again
  const cancel = (origin = OK_ORIGIN, body = '{}', method = 'POST') => req(port, { method, p: '/cancel', headers: { ...(origin ? { Origin: origin } : {}), 'Content-Type': 'application/json' }, body: method === 'POST' ? body : null });
  const ci = await cancel(); R.cancelIdle = ci;
  ok(ci.status === 200 && ci.text === '{"ok":true,"cancelled":false}' && ci.headers['access-control-allow-origin'] === OK_ORIGIN, `${who}: /cancel with no capture running → cancelled false (${ci.status} ${ci.text})`);
  const [cr, cc] = await Promise.all([capture(port), (async () => { await sleep(150); return cancel(); })()]); R.cancelRun = cc; R.cancelled = cr;
  ok(cc.status === 200 && cc.text === '{"ok":true,"cancelled":true}', `${who}: /cancel during a capture → cancelled true (${cc.text})`);
  ok(cr.status === 200 && cr.text === JSON.stringify({ ok: false, code: 'cancel', error: MSG.Cancel }) && cr.ms < 450, `${who}: the running capture ends at once with code "cancel" and the Persian message (${cr.ms} ms, ${cr.text.slice(0, 80)})`);
  const ca = await capture(port); ok(jparse(ca.text)?.ok === true, `${who}: after a cancel the next capture works (not busy, not cancelled) (${ca.text.slice(0, 40)})`);
  const [er, ec] = await Promise.all([capture(port), (async () => { await sleep(150); return cancel('https://evil.example'); })()]);
  ok(ec.status === 403 && !ec.headers['access-control-allow-origin'] && jparse(er.text)?.ok === true, `${who}: /cancel from another origin → 403, the capture is not cancelled (${ec.status} / ${er.text.slice(0, 40)})`);
  const cn = await cancel(null, ''); ok(cn.status === 200 && cn.text === '{"ok":true,"cancelled":false}' && !cn.headers['access-control-allow-origin'], `${who}: /cancel without Origin and body → 200`);
  const cg = await cancel(OK_ORIGIN, null, 'GET'); R.cancelGet = cg; ok(cg.status === 405 && cg.headers.allow === 'POST, OPTIONS', `${who}: GET /cancel → 405 Allow POST (${cg.status} ${cg.headers.allow})`);
  const co = await req(port, { method: 'OPTIONS', p: '/cancel', headers: { Origin: OK_ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type', 'Access-Control-Request-Private-Network': 'true' } }); R.cancelPre = co;
  ok(co.status === 204 && co.headers['access-control-allow-origin'] === OK_ORIGIN && co.headers['access-control-allow-private-network'] === 'true', `${who}: OPTIONS /cancel → 204 (${co.status})`);
  const cb = await cancel(OK_ORIGIN, '[1]'); ok(cb.status === 400, `${who}: /cancel with a body that is not an object → 400 (${cb.status})`);
  // more than one Origin header (sig1 fix): refused, nothing captured
  for (const two of [[OK_ORIGIN, OK_ORIGIN], [OK_ORIGIN, 'https://evil.example'], ['https://evil.example', OK_ORIGIN], [LIVE[0], OK_ORIGIN]]) {
    const d = await req(port, { headers: { Origin: two } }); R.dupOrigin = d;
    ok(d.status === 403 && !d.headers['access-control-allow-origin'] && d.text === JSON.stringify({ ok: false, code: 'error', error: MSG.Forbidden }), `${who}: two Origin headers ${JSON.stringify(two)} → 403 without CORS (${d.status})`);
    const dc = await req(port, { method: 'POST', p: '/capture', headers: { Origin: two, 'Content-Type': 'application/json' }, body: '{}' });
    ok(dc.status === 403 && dc.ms < 450, `${who}: capture with two Origin headers → 403 at once (${dc.status}, ${dc.ms} ms)`);
  }
  // bad requests
  const n404 = await req(port, { p: '/nope', headers: { Origin: OK_ORIGIN } }); R.n404 = n404;
  ok(n404.status === 404 && n404.text === JSON.stringify({ ok: false, code: 'error', error: MSG.NotFound }), `${who}: unknown path → 404 (${n404.status})`);
  for (const [m, p] of [['DELETE', '/status'], ['POST', '/status'], ['GET', '/capture'], ['PUT', '/capture']]) {
    const r = await req(port, { method: m, p, headers: { Origin: OK_ORIGIN } }); R['m' + m + p] = r;
    ok(r.status === 405 && r.text === JSON.stringify({ ok: false, code: 'error', error: MSG.BadMethod }), `${who}: ${m} ${p} → 405 (${r.status})`);
  }
  // body (sig1 fix): only empty or a strict JSON object whose optional "timeout" is a number >= 0; everything else 400 (the last group passed before)
  for (const body of ['not json', '[1,2]', '{"timeout":"x"}', '{"timeout":-5}', '"x"', 'null', '7', '{"timeout":null}', '{"timeout":true}', '{"timeout":"15000"}', '{"timeout":[1]}', '{"timeout":15000',
    '{"a":}', '{} {}', '{"timeout":1,}', '{"x":[}', "{'timeout':1}", '{timeout:1}', '{"a":"\u0001"}', '{"a":"\\x"}', '{"a":01}', '{"a":1.}', '{"a":NaN}', '{"a":1}}', '{"timeout":1e999}', '{"a":' + '['.repeat(40) + ']'.repeat(40) + '}']) {
    const r = await capture(port, OK_ORIGIN, body); R.bad = r;
    ok(r.status === 400 && r.text === JSON.stringify({ ok: false, code: 'error', error: MSG.BadRequest }), `${who}: body ${JSON.stringify(body).slice(0, 40)} → 400 (${r.status} ${r.text.slice(0, 60)})`);
  }
  for (const body of ['{"timeout": 3000 }', ' {} ', '{"x":"y","timeout":2000}', '{"timeout":2.5e3}', '{"timeout":0}', '{"a":{"b":[1,-2.5e-3,{"c":null,"d":true}],"e":"\\u0627\\n"}}', '{"timeout":1,"timeout":2000}', '{\r\n\t"timeout" : 4000\r\n}']) {
    const r = await capture(port, OK_ORIGIN, body); ok(r.status === 200 && jparse(r.text)?.ok === true, `${who}: body ${JSON.stringify(body).slice(0, 50)} accepted (${r.status} ${r.text.slice(0, 40)})`);
  }
  const h1 = await req(port, { headers: { Host: 'evil.example:' + port, Origin: OK_ORIGIN } });
  ok(h1.status === 403 && !h1.headers['access-control-allow-origin'], `${who}: Host evil.example → 403 (DNS rebinding guard) (${h1.status})`);
  const h2 = await req(port, { headers: { Host: 'localhost:' + port } }); ok(h2.status === 200, `${who}: Host localhost:<port> ok`);
  const h3 = await req(port, { headers: { Host: null } }); ok(h3.status === 403 || h3.status === 400, `${who}: no Host → refused (${h3.status})`);
  const big = await raw(port, `POST /capture HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: ${OK_ORIGIN}\r\nContent-Type: application/json\r\nContent-Length: 100000\r\n\r\n{"timeout":1}`);
  ok(/^HTTP\/1\.1 413 /.test(big), `${who}: Content-Length 100000 → 413 (${big.slice(0, 30)})`);
  const te = await raw(port, `POST /capture HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n`);
  ok(/^HTTP\/1\.1 400 /.test(te), `${who}: chunked body → 400 (${te.slice(0, 30)})`);
  const s6 = await req(port); ok(s6.status === 200, `${who}: alive after bad requests`);
  return R;
}

async function main() {
  // the fake on its own (every OS)
  const fake = await startFpFake({ delay: 600 }); let r0;
  const F = await scenario(fake.port, 'fp-fake');
  const before = fake.captures; await capture(fake.port, 'https://evil.example'); await capture(fake.port, LIVE[0]); await req(fake.port, { method: 'OPTIONS', p: '/capture', headers: { Origin: 'https://evil.example' } });
  ok(fake.captures === before, `fp-fake: refused origins never start a capture (${before} → ${fake.captures})`);
  fake.set({ mock: false, delay: 50 }); r0 = await capture(fake.port, LIVE[0]); ok(jparse(r0.text)?.ok === true && r0.headers['access-control-allow-origin'] === LIVE[0], 'fp-fake mock:false (a real scanner): the clinic site captures');
  r0 = await req(fake.port, { headers: { Origin: LIVE[0] } }); ok(jparse(r0.text)?.device === true && jparse(r0.text)?.model === 'mock', 'fp-fake mock:false: clinic site status device true');
  fake.set({ mock: true, device: false });
  let r = await req(fake.port); ok(r.text === JSON.stringify({ ok: true, app: 'impyar-fp', v: 1, device: false, model: '', error: MSG.NoDevice }), `fp-fake: device off status (${r.text})`);
  r = await capture(fake.port); ok(r.text === JSON.stringify({ ok: false, code: 'nodevice', error: MSG.NoDevice }), 'fp-fake: device off → nodevice');
  for (const code of ['nodll', 'timeout', 'busy', 'error']) { fake.set({ device: true, fail: code, delay: 50 }); r = await capture(fake.port); const j = jparse(r.text);
    ok(r.status === 200 && j?.ok === false && j.code === code && typeof j.error === 'string' && j.error.length > 5, `fp-fake: fail ${code} (${r.text.slice(0, 80)})`); }
  fake.set({ fail: 'nodll' }); r = await req(fake.port); ok(jparse(r.text)?.device === false && jparse(r.text)?.error === MSG.NoDll, 'fp-fake: nodll status');
  await fake.close();

  if (!WIN) { console.log(`SKIP sig1-h real helper: not Windows (${process.platform}); fp-fake checked (${checks} checks)`); return; }

  // ---- the real helper (Windows) ----
  ok(fs.existsSync(PS1), 'helper exists: ' + PS1);
  if (!fs.existsSync(PS1)) return;
  for (const f of ['fp-helper.ps1', 'start-fp-helper.cmd', 'start-fp-helper-32.cmd', 'install-startup.ps1', 'uninstall-startup.ps1', 'config.json', 'README-fa.md']) ok(fs.existsSync(path.join(DIR, f)), 'file ' + f);
  for (const f of ['fp-helper.ps1', 'install-startup.ps1', 'uninstall-startup.ps1', 'start-fp-helper.cmd', 'start-fp-helper-32.cmd']) {
    const t = fs.existsSync(path.join(DIR, f)) ? fs.readFileSync(path.join(DIR, f)) : Buffer.alloc(0); ok(t.length && !t.some(c => c > 127), `${f} is pure ASCII (Windows PowerShell 5.1 reads BOM-less files in the ANSI code page)`); }
  for (const f of ['start-fp-helper.cmd', 'start-fp-helper-32.cmd']) { const t = fs.readFileSync(path.join(DIR, f), 'utf8'); ok(/\r\n/.test(t) && !/[^\r]\n/.test(t), `${f} has CRLF line ends`); }
  ok(/SysWOW64\\WindowsPowerShell\\v1\.0\\powershell\.exe/.test(fs.readFileSync(path.join(DIR, 'start-fp-helper-32.cmd'), 'utf8')), '32-bit launcher uses SysWOW64 PowerShell');
  const cfg = jparse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'));
  ok(cfg && cfg.port === 17917 && cfg.mock === false && JSON.stringify(cfg.allowedOrigins) === JSON.stringify(['https://alavi.itpelc.ir', 'https://alavi-stage.itpelc.ir', 'https://roshantalab.impyar.ir', 'http://localhost:*', 'http://127.0.0.1:*']), 'config.json defaults (port 17917, origins, mock false)');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sig1h-')); const ownCfg = path.join(tmp, 'config.json');
  fs.writeFileSync(ownCfg, JSON.stringify({ port: 1, allowedOrigins: ['https://only.test', 'http://127.0.0.1:*'], mock: true, mockDelayMs: 100 }));
  const PS32 = path.join(WINDIR, 'SysWOW64', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const [M, C, D1, D2, D3, Z1, Z2] = await Promise.all([
    startHelper(['-Mock', '-MockDelayMs', '600']),
    startHelper(['-Config', ownCfg]),
    startHelper(['-DllPath', path.join(tmp, 'no-such', 'ftrScanAPI.dll')]),
    startHelper(['-DllPath', path.join(WINDIR, 'SysWOW64', 'version.dll')]),
    startHelper(['-DllPath', path.join(WINDIR, 'System32', 'version.dll')]),
    fs.existsSync(PS32) ? startHelper(['-Mock'], { ps: PS32 }) : null,
    fs.existsSync(PS32) ? startHelper(['-DllPath', path.join(WINDIR, 'Sysnative', 'version.dll')], { ps: PS32 }) : null,
  ]);
  try {
    ok(/listening on http:\/\/127\.0\.0\.1:\d+ \(mock: only for http:\/\/localhost \/ http:\/\/127\.0\.0\.1 test pages\) bits 64/.test(M.out()), 'helper -Mock started in 64-bit PowerShell: ' + M.out().slice(0, 200));
    const H = await scenario(M.port, 'helper');
    // byte compatibility with fp-fake
    ok(H.status.text === F.status.text, 'fp-fake = helper: status bytes');
    ok(shape(jparse(H.capture.text)) === shape(jparse(F.capture.text)), `fp-fake = helper: capture shape (${shape(jparse(F.capture.text))})`);
    ok(jparse(H.capture.text).w === jparse(F.capture.text).w && jparse(H.capture.text).h === jparse(F.capture.text).h, 'fp-fake = helper: synthetic size');
    for (const k of ['busy', 'forbidden', 'n404', 'mDELETE/status', 'mGET/capture', 'bad', 'mockLive', 'mockLiveCap', 'cancelIdle', 'cancelRun', 'cancelled', 'cancelGet', 'dupOrigin']) ok(H[k].text === F[k].text && H[k].status === F[k].status, `fp-fake = helper: ${k} (${H[k].text.slice(0, 60)} | ${F[k].text.slice(0, 60)})`);
    for (const k of ['status', 'preflight', 'capture', 'busy', 'forbidden', 'n404', 'mDELETE/status', 'mPUT/capture', 'mockLive', 'mockLiveCap', 'cancelIdle', 'cancelRun', 'cancelled', 'cancelGet', 'cancelPre', 'dupOrigin']) ok(corsOf(H[k]) === corsOf(F[k]), `fp-fake = helper: headers of ${k} (${corsOf(H[k])} | ${corsOf(F[k])})`);
    // robust to bad requests on the real socket
    for (const g of ['HELLO\r\n\r\n', 'GET\r\n\r\n', 'GET /status HTTP/2\r\n\r\n', 'GET status HTTP/1.1\r\n\r\n', `GET /status HTTP/1.1\r\nHost 127.0.0.1\r\n\r\n`, `POST /capture HTTP/1.1\r\nHost: 127.0.0.1:${M.port}\r\nContent-Length: abc\r\n\r\n`]) {
      const out = await raw(M.port, g); ok(/^HTTP\/1\.1 400 /.test(out), `helper: garbage ${JSON.stringify(g.slice(0, 24))} → 400 (${out.slice(0, 20)})`); }
    const huge = await raw(M.port, 'GET /' + 'a'.repeat(20000) + ' HTTP/1.1\r\n\r\n'); ok(/^HTTP\/1\.1 400 /.test(huge) || huge === '', 'helper: 20 KB header → 400 / closed');
    const t0 = Date.now(); const silent = await raw(M.port, '', 8000); ok(silent === '' && Date.now() - t0 < 7500, `helper: a silent client is dropped after the read timeout (${Date.now() - t0} ms)`);
    const half = await raw(M.port, `POST /capture HTTP/1.1\r\nHost: 127.0.0.1:${M.port}\r\nContent-Length: 50\r\n\r\n{"ti`, 8000); ok(half === '', 'helper: a body that never ends → dropped, nothing captured');
    const many = await Promise.all(Array.from({ length: 30 }, () => req(M.port))); ok(many.every(x => x.status === 200), 'helper: 30 parallel /status all 200');
    // slow / garbage local connections never starve the helper (sig1 fix): a whole-request deadline of 5 s (not per read) and at most 24
    // connections reading at once (a new one closes the oldest reader). Before: ThreadPool threads blocked in Read, a client dripping a byte
    // every 0.7 s was kept forever and /status waited for new pool threads.
    { const drips = Array.from({ length: 40 }, () => { const s = net.connect(M.port, '127.0.0.1'); const d = { s, closed: 0, t0: Date.now() };
        s.on('connect', () => { s.write('GET /status HTTP/1.1\r\n'); d.iv = setInterval(() => { try { s.write('X'); } catch { } }, 700); }); s.on('error', () => { }); s.on('close', () => { d.closed = Date.now(); clearInterval(d.iv); }); return d; });
      await sleep(1500);
      const q1 = []; for (let i = 0; i < 4; i++) q1.push(await req(M.port, { headers: { Origin: OK_ORIGIN } }));
      ok(q1.every(x => x.status === 200 && x.ms < 1500), `helper: 40 clients dripping a byte every 0.7 s: /status still answers at once (${q1.map(x => x.status + '/' + x.ms + 'ms').join(' ')})`);
      const qc = await capture(M.port); ok(jparse(qc.text)?.ok === true && qc.ms < 2500, `helper: … and /capture too (${qc.ms} ms)`);
      await sleep(5200); const open = drips.filter(d => !d.closed).length, late = drips.filter(d => d.closed && d.closed - d.t0 > 6500).length;
      ok(open === 0 && late === 0, `helper: every dripping client is closed within the 5 s request deadline (still open ${open}, late ${late})`);
      drips.forEach(d => { clearInterval(d.iv); d.s.destroy(); }); }
    { const flood = Array.from({ length: 80 }, () => { const s = net.connect(M.port, '127.0.0.1'); s.on('error', () => { }); return s; }); await sleep(800);
      const q2 = []; for (let i = 0; i < 4; i++) q2.push(await req(M.port, { headers: { Origin: OK_ORIGIN } }));
      ok(q2.every(x => x.status === 200 && x.ms < 1500), `helper: 80 silent connections at once: /status still answers (${q2.map(x => x.status + '/' + x.ms + 'ms').join(' ')})`);
      flood.forEach(s => s.destroy()); }
    const st = await req(M.port, { headers: { Origin: OK_ORIGIN } }); ok(st.status === 200, 'helper: still alive after the abuse');
    // 127.0.0.1 only
    const lan = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
    for (const ip of lan.slice(0, 3)) ok(!(await connects(ip, M.port)), `helper: not reachable on ${ip}`);
    if (!lan.length) console.log('note: no LAN IPv4 address on this PC, LAN check skipped');
    ok(!(await connects('::1', M.port)), 'helper: not on IPv6 ::1 (127.0.0.1 only)');
    const lsn = execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' }).split('\n').filter(l => new RegExp(`:${M.port}\\s`).test(l) && /LISTENING/.test(l));
    ok(lsn.length >= 1 && lsn.every(l => /^127\.0\.0\.1:\d+$/.test(l.trim().split(/\s+/)[1])), `helper: netstat listens only on 127.0.0.1 (${lsn.map(l => l.trim()).join(' / ')})`);
    // a second helper on the same port gives up cleanly (exit 2) instead of fighting for the port
    const dup = spawn(path.join(WINDIR, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', PS1, '-Mock', '-Port', String(M.port)], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    procs.push(dup); const code = await new Promise(r => { const t = setTimeout(() => r('running'), 30000); dup.on('exit', c => { clearTimeout(t); r(c); }); });
    ok(code === 2, `helper: second copy on a used port exits 2 (${code})`);
    ok((await req(M.port)).status === 200, 'helper: the first copy keeps running');

    // config.json: own port overridden by -Port, own origins, mock from the config
    ok(/\(mock[:)]/.test(C.out()), 'config mock:true → mock mode: ' + C.out().slice(0, 120));
    r = await req(C.port, { headers: { Origin: 'https://only.test' } }); ok(r.status === 200 && r.headers['access-control-allow-origin'] === 'https://only.test', 'config origins: https://only.test allowed');
    for (const o of [OK_ORIGIN, 'http://localhost:5173']) { r = await req(C.port, { headers: { Origin: o } }); ok(r.status === 403, `config origins: ${o} no longer allowed (${r.status})`); }
    r = await capture(C.port, 'http://127.0.0.1:9000'); ok(jparse(r.text)?.ok === true && r.ms < 2000, `config mockDelayMs 100 (${r.ms} ms)`);
    r = await capture(C.port, 'https://only.test'); ok(r.status === 200 && r.text === JSON.stringify({ ok: false, code: 'error', error: MSG.MockLocal }), `config mock:true (stays across reboots): an allowed site that is not local still gets no synthetic print (${r.text.slice(0, 60)})`);
    r = await req(C.port, { headers: { Origin: 'https://only.test' } }); ok(jparse(r.text)?.device === false && jparse(r.text)?.error === MSG.MockLocal, 'config mock:true: that site sees device false + «حالت آزمایشی»');

    // real mode without a Futronic DLL
    r = await req(D1.port, { headers: { Origin: OK_ORIGIN } }); let j = jparse(r.text);
    ok(r.status === 200 && j && j.ok === true && j.app === 'impyar-fp' && j.v === 1 && j.device === false && j.model === '' && /ftrScanAPI\.dll/.test(j.error) && /[\u0600-\u06ff]/.test(j.error), `no DLL at dllPath: status device false + Persian error (${r.text})`);
    ok(shape(j) === 'ok:boolean,app:string,v:number,device:boolean,model:string,error:string', `device-false status keys (${shape(j)})`);
    r = await req(D1.port, { headers: { Origin: LIVE[0] } }); j = jparse(r.text); ok(r.status === 200 && r.headers['access-control-allow-origin'] === LIVE[0] && j?.device === false && /ftrScanAPI[.]dll/.test(j.error) && j.error !== MSG.MockLocal, 'real mode (no -Mock) answers the clinic site itself: the real reason (no DLL), not «حالت آزمایشی»');
    r = await capture(D1.port, LIVE[0]); ok(jparse(r.text)?.code === 'nodll', 'real mode: the clinic site capture goes to the device (nodll here)');
    r = await capture(D1.port); j = jparse(r.text); ok(j && j.ok === false && j.code === 'nodll' && /[\u0600-\u06ff]/.test(j.error), `no DLL: capture → nodll (${r.text})`);
    ok(shape(j) === 'ok:boolean,code:string,error:string', 'nodll keys');
    r = await capture(D2.port); j = jparse(r.text); ok(j && j.code === 'nodll' && /۳۲/.test(j.error) && /start-fp-helper-32\.cmd/.test(j.error), `32-bit DLL in 64-bit PowerShell → run the 32-bit launcher (${r.text})`);
    r = await req(D2.port); ok(/start-fp-helper-32\.cmd/.test(jparse(r.text)?.error || ''), 'the same message in /status');
    r = await capture(D3.port); j = jparse(r.text); ok(j && j.code === 'nodll' && j.error === 'فایل ftrScanAPI.dll درست نیست. درایور Futronic را دوباره نصب کنید.', `a DLL without the ftrScan functions → not the right file (${r.text})`);
    if (Z1) {
      ok(/\(mock[^)]*\) bits 32/.test(Z1.out()), '32-bit PowerShell runs the helper: ' + Z1.out().slice(0, 120));
      r = await capture(Z1.port); j = jparse(r.text); ok(j?.ok === true && isPng(j.png)?.w === 320, '32-bit helper: mock capture');
      r = await capture(Z2.port); j = jparse(r.text); ok(j && j.code === 'nodll' && /۶۴/.test(j.error) && /start-fp-helper\.cmd/.test(j.error), `64-bit DLL in 32-bit PowerShell → run the 64-bit launcher (${r.text})`);
    } else console.log('note: no 32-bit Windows PowerShell on this PC, 32-bit checks skipped');
    // the real scanner loop (sig1 fix), with scripted fake ftrScanAPI answers (-SelfTest): no finger / moving finger / no frame keep waiting,
    // only real device errors end the capture (Persian messages), cancel and timeout end it; 64- and 32-bit PowerShell
    for (const [bits, ps] of [[64, path.join(WINDIR, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')], [32, PS32]]) {
      if (!fs.existsSync(ps)) continue; let out = '', T = null;
      try { out = execFileSync(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', PS1, '-SelfTest'], { encoding: 'utf8', timeout: 60000, windowsHide: true }); T = jparse(out.trim()); } catch (e) { out = String(e.message).slice(0, 200); }
      ok(Array.isArray(T), `-SelfTest (${bits}-bit) prints JSON (${out.slice(0, 120)})`); if (!Array.isArray(T)) continue;
      const by = Object.fromEntries(T.map(x => [x.name, x])), S = n => by[n] || {};
      ok(S('wait').ok === true && S('wait').w === 8 && S('wait').h === 4 && S('wait').calls === 7, `${bits}-bit loop: EMPTY_FRAME (4306), MOVABLE_FINGER, NO_FRAME, FALSE without a code and a moved first frame keep waiting, then the frame is captured (${JSON.stringify(S('wait'))})`);
      ok(S('timeout').code === 'timeout' && S('timeout').error === MSG.Timeout && S('timeout').ms >= 350 && S('timeout').ms < 1500, `${bits}-bit loop: no finger until the timeout → timeout (${S('timeout').ms} ms)`);
      ok(S('cancel').code === 'cancel' && S('cancel').error === MSG.Cancel && S('cancel').ms < 1500, `${bits}-bit loop: cancel ends the wait at once (${S('cancel').ms} ms)`);
      for (const n of ['unplugged', 'notready', 'noopen']) ok(S(n).code === 'nodevice' && S(n).error === MSG.NoDevice, `${bits}-bit loop: ${n} → nodevice (${S(n).code})`);
      for (const n of ['hardware', 'firmware']) ok(S(n).code === 'error' && S(n).error === MSG.Incompat, `${bits}-bit loop: FTR_ERROR_${n.toUpperCase()}_INCOMPATIBLE → «سازگار نیست» (${S(n).error})`);
      ok(S('frameerror').code === 'error' && S('frameerror').error === 'خطا در اسکنر (کد 87). دوباره امتحان کنید.', `${bits}-bit loop: a real frame error → error with its code (${S('frameerror').error})`);
      ok(S('other').code === 'error' && /0x20000009/.test(S('other').error || ''), `${bits}-bit loop: an unknown Futronic code → error with the hex code (${S('other').error})`);
    }
    // install-startup.ps1 / uninstall-startup.ps1 run by "Run with PowerShell" (sig1 fix): the window waits for Enter at the end and on errors
    for (const f of ['install-startup.ps1', 'uninstall-startup.ps1']) {
      const t = fs.readFileSync(path.join(DIR, f), 'utf8');
      const m = /\$msgClose = Get-Fa '([^']+)'/.exec(t), fa = m ? m[1].replace(/\\u([0-9a-f]{4})/g, (_, x) => String.fromCharCode(parseInt(x, 16))) : '';
      ok(fa === 'برای بستن Enter را بزنید', `${f}: the Persian «برای بستن Enter را بزنید» (${fa})`);
      ok(/function Wait-Close \{[\s\S]*?Read-Host[\s\S]*?\}/.test(t) && /\} catch \{\r?\n[^\n]*\$msgError[^\n]*\r?\n\s*Wait-Close\r?\n\s*exit 1/.test(t) && /\r?\nWait-Close\s*$/.test(t), `${f}: Wait-Close at the end and in the catch of every error`);
      ok(/^param\(.*\[switch\]\$NoPause.*\)\s*$/m.test(t) && /IsInputRedirected/.test(t), `${f}: -NoPause / redirected input skip the wait (automation)`);
      const pe = execFileSync(path.join(WINDIR, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', `$e=$null;[void][System.Management.Automation.Language.Parser]::ParseFile('${path.join(DIR, f)}',[ref]$null,[ref]$e);$e.Count`], { encoding: 'utf8' }).trim();
      ok(pe === '0', `${f}: parses in Windows PowerShell 5.1 (${pe} errors)`);
    }
    ok(!fs.readdirSync(DIR).some(f => /\.log$/.test(f) || /\.png$/i.test(f)), 'helper wrote no files (log off, no images)');
  } finally { stopAll(); fs.rmSync(tmp, { recursive: true, force: true }); }
}

try { await main(); } catch (e) { fails++; console.log('FAIL exception ' + (e && e.stack || e)); stopAll(); }
console.log(fails ? `FAILED ${fails} of ${checks}` : `ALL OK (${checks} checks)`);
process.exit(fails ? 1 : 0);
