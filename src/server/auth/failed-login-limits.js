/* A1: backup/import have their own failed-key counter, separate from web logins */
const bkKey = ip => 'failbk:' + ipKey(ip) + ':' + Math.floor(Date.now() / 9e5);
async function bkChk(db, ip) { return (Number(await kvGet(db, bkKey(ip))) || 0) >= 20; }
async function bkAdd(db, ip) { const now = Date.now(); await db.batch([db.prepare(`INSERT INTO kv (k, v, t) VALUES (?, '1', ?) ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + 1, t = excluded.t`).bind(bkKey(ip), now), db.prepare(`DELETE FROM kv WHERE k LIKE 'failbk:%' AND t < ?`).bind(now - 36e5)]); }
/* A1: the global counter no longer refuses — it only slows failures down */
async function failGlob(db, ip) {
  if ((Number(await kvGet(db, failKeyAll())) || 0) < 200) return false;
  const ips = parse(await kvGet(db, 'attIps'), []) || [], me = ipKey(ip); return !ips.some(x => x.k === me);
}

/* failed-password lockout: 20 per 15-minute window per IP (IPv6 per /64); atomic counter so parallel requests can't reset it */
const ipKey = ip => { ip = String(ip); const m = ip.match(/(\d+\.\d+\.\d+\.\d+)$/); if (m) return m[1]; if (!ip.includes(':')) return ip; const [a, b = ''] = ip.split('::'); const A = a ? a.split(':') : [], B = b ? b.split(':') : []; return [...A, ...Array(Math.max(0, 8 - A.length - B.length)).fill('0'), ...B].slice(0, 4).map(x => (parseInt(x, 16) || 0).toString(16)).join(':'); };
const failKey = ip => 'fail:' + ipKey(ip) + ':' + Math.floor(Date.now() / 9e5);
/* the login cache; PW_GEN counts its clearings, so a login read before a password change is not kept */
let PW_GEN = 0;
const AUTH_PEND = new Map(), PW_CACHE = new (class extends Map { clear() { PW_GEN++; super.clear(); } })();
const failKeyAll = () => 'fail:all:' + Math.floor(Date.now() / 9e5);
async function failChk(db, ip) { const n = Number(await kvGet(db, failKey(ip))) || 0; if (n >= 20) { const ips = parse(await kvGet(db, 'attIps'), []) || [], me = ipKey(ip); if (!ips.some(x => x.k === me) || n >= 60) return true; }
  return false; }
async function failAdd(db, ip) { const now = Date.now(); await db.batch([db.prepare(`INSERT INTO kv (k, v, t) VALUES (?, '1', ?) ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + 1, t = excluded.t`).bind(failKey(ip), now), db.prepare(`INSERT INTO kv (k, v, t) VALUES (?, '1', ?) ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + 1, t = excluded.t`).bind(failKeyAll(), now), db.prepare(`DELETE FROM kv WHERE k LIKE 'fail:%' AND t < ?`).bind(now - 36e5)]); }
