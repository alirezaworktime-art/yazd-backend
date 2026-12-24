/* the record of who gets the share of each uncovery (table unc_rec) */
/* the uncovery-share record — ONE per base and life (plan, tooth, life = the time of the visit session that placed it; a re-implant is a
   new life): the day its share is paid on and to whom. Written once by recordUncoveredTeeth (only for a life whose placing session is new, usesClinicIncomeRules) and never changed; the invoice
   reads only it (suggestInvoiceLines), so each life is paid once and a later rebuild of an uncovery day never loses an earlier life's share. */
let UNC_REC_INIT = false;
async function initUncoverShareRecords(db) { if (UNC_REC_INIT) return; await db.prepare('CREATE TABLE IF NOT EXISTS unc_rec (plan TEXT, tooth TEXT, life TEXT, day TEXT, by TEXT, src TEXT, at TEXT, PRIMARY KEY (plan, tooth, life))').run(); UNC_REC_INIT = true; }
/* the lives of a plan's bases: [{k, life, ses}] — a life starts only where a tooth is placed: the first session (in time) that records it, and each
   re-implant of it (rs 'redo'); a later session that records an already placed tooth again belongs to its life (dropRepeatedWorks does not bill it again). A
   paper-course session (arc) places the tooth but starts no life here (its uncovery is in the paper file's own lines). */
const listImplantLives = sg => { const L = [], seen = new Set(); ((sg && sg.sessions) || []).filter(s => s && s.at).map((s, i) => [s, Date.parse(s.at) || 0, i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0])
  .forEach(s => Object.keys(s.imp || {}).forEach(k => { const m = s.imp[k], nw = !seen.has(k) || (m && m.rs === 'redo'); seen.add(k); if (nw && !s.arc) L.push({ k, life: String(s.at), ses: s }); })); return L; };
/* the life a tooth is in at a time: its latest placement at or before it (none: its first) */
const findImplantLifeAt = (L, k, t) => { const M = L.filter(x => x.k === k).sort((a, b) => a.life < b.life ? -1 : 1); return M.filter(x => x.life <= String(t || '')).pop() || M[0] || null; };
const prepareUncoverShareRecordInsert = (db, plan, k, life, day, by) => db.prepare('INSERT OR IGNORE INTO unc_rec (plan, tooth, life, day, by, src, at) VALUES (?,?,?,?,?,?,?)').bind(String(plan), k, life, day, trimToLength(by, 80), 'unc', nowIso());
const loadUncoverShareRecords = async (db, plan, day) => { await initUncoverShareRecords(db); return (await db.prepare('SELECT * FROM unc_rec WHERE plan=? AND day=?').bind(String(plan), day).all()).results; };
