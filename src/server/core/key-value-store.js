/* the kv table: read, write, the version counters of the queue and the lab, one result per sendId */
const kvGet = async (db, k) => { const r = await db.prepare('SELECT v FROM kv WHERE k=?').bind(k).first(); return r ? r.v : null; };
const kvSet = (db, k, v) => db.prepare('INSERT INTO kv (k,v,t) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, t=excluded.t').bind(k, v, Date.now());
const bumpQueueVersion = db => kvSet(db, 'qver', String(Date.now()));

const bumpLabVersion = db => kvSet(db, 'lver', String(Date.now()));

/* on an answer given again for a send already done (the stored result of its sendId, or surgSaveAgain): the change log and the patient's history hold it from
   the first time and are not written again (core/http-entry-point.js). A Symbol key never goes into the JSON answer */
const REPEATED_ANSWER_MARK = Symbol('again');
/* a retried send (same sendId) returns the first result instead of running again */
async function runOncePerSendId(db, sendId, fn, act) {
  sendId = trimToLength(sendId, 80);
  if (!sendId) return fn();
  const k = 'sid:' + (act ? act + ':' : '') + sendId;
  if (Math.random() < 0.02) await db.prepare(`DELETE FROM kv WHERE k LIKE 'sid:%' AND t < ?`).bind(Date.now() - 30 * 864e5).run();
  const ins = await db.prepare('INSERT OR IGNORE INTO kv (k,v,t) VALUES (?,?,?)').bind(k, '{"pending":1}', Date.now()).run();
  if (!ins.meta.changes) {
    let row = null;
    for (let i = 0; i < 16; i++) {
      row = await db.prepare('SELECT v,t FROM kv WHERE k=?').bind(k).first();
      if (!row) break;
      const r0 = parseJsonOr(row.v, {});
      if (!r0.pending) { if (r0 && typeof r0 === 'object') r0[REPEATED_ANSWER_MARK] = true; return r0; }
      if (Date.now() - row.t > 60000) break;               // abandoned attempt: run again
      await new Promise(z => setTimeout(z, 500));
    }
    if (row && Date.now() - row.t <= 60000) return { ok: false, error: 'هنوز در حال انجام است؛ کمی بعد دوباره تلاش می‌شود.' };
    await kvSet(db, k, '{"pending":1}').run();
  }
  let r;
  try { r = await fn(); } catch (e) { await db.prepare('DELETE FROM kv WHERE k=?').bind(k).run(); throw e; }
  if (r && r.ok) await kvSet(db, k, JSON.stringify(r)).run(); else await db.prepare('DELETE FROM kv WHERE k=?').bind(k).run();
  return r;
}
