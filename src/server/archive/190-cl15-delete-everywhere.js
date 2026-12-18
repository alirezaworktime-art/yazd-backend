/* ---------- cl15 #8 (owner, 2026-12-12): the manager's «حذف کامل پرونده» removes the patient from everywhere ----------
   (1) m33Collect also takes the surgery-day snapshots (surg_snap, by pid), the patient's own kv rows (m54c:, m53impr:, fx4ok:<id>:…) and the
       vouchers made from the patient's payments (fin_doc src pay / mpay with ref = a payment id, and their lines); all go to the 30-day trash with
       the rest and come back with «برگرداندن».
   (2) a device that still holds the deleted file (an old page, the offline outbox) can no longer write it back: any request for a file id that the
       permanent delete record (m33_log, not restored) names and that is no longer in plans is refused with gone: 1; the page then drops it.
   The trash and the permanent money record (m33_log) stay as they were. ---------- */


/* (2) the guard */
function cl15PlanIds(req) { const L = [], add = v => { if (typeof v === 'string' && v && v.length <= 80) L.push(v); };
  if (!req || typeof req !== 'object') return L; add(req.id); add(req.plan); add(req.pid);
  ['record', 'pay', 'appt', 'task', 'lab', 'refund', 'note', 'file'].forEach(k => { const o = req[k]; if (o && typeof o === 'object') { add(o.plan); if (k === 'record') add(o.id); } });
  return [...new Set(L)]; }
async function cl15Gone(db, req) { const ids = cl15PlanIds(req); if (!ids.length) return '';
  try { await m33Init(db); for (const id of ids) { const g = await db.prepare("SELECT plan FROM m33_log WHERE plan=? AND COALESCE(restAt,'')='' LIMIT 1").bind(id).first(); if (g && !(await getRow(db, id))) return id; } } catch (e) { console.error('cl15 gone', e && e.message); }
  return ''; }

