/* ---------- td1 (owner, 2026-12-14): marketers who refer patients. The manager keeps the list (kv td1mkt, one name per entry); reception picks
   «ارجاع توسط بازاریاب» + a name, kept in the patient's «معرف» as «بازاریاب: <name>» (their share comes in a later step).
   mktList {op: get|set, v: [names]}: every login reads it, only the manager sets it. ---------- */
const TD1_MKP = 'بازاریاب: ';
async function td1Mkt(db, req, role) {
  const op = String(req.op || 'get'), list = parse(await kvGet(db, 'td1mkt'), []);
  if (op === 'get') return { ok: true, v: Array.isArray(list) ? list : [] };
  if (op !== 'set') return { ok: false, error: 'درخواست درست نیست.' };
  if (role !== 'manager') return { ok: false, error: 'فهرست بازاریاب‌ها با مدیر است.' };
  if (!Array.isArray(req.v)) return { ok: false, error: 'فهرست درست نیست.' };
  const seen = new Set(), v = [];
  for (const x of req.v) { const n = tcut(String(x == null ? '' : x).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim(), 60); if (!n || seen.has(n)) continue; seen.add(n); v.push(n); if (v.length >= 200) break; }
  await db.batch([kvSet(db, 'td1mkt', JSON.stringify(v))]); return { ok: true, v };
}
STAFF_ACTIONS.mktList = 1; MGR_ACTIONS.mktList = 1; DOC_ACTIONS.mktList = 1; AUDIT_SKIP.mktList = 1;
{ const _artd1 = arc6Route; arc6Route = async function (db, req, role) { if (req && req.action === 'mktList') return td1Mkt(db, req, role); return _artd1.apply(this, arguments); }; }
