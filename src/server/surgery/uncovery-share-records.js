/* the record of who gets the share of each uncovery (table unc_rec) */
/* the uncovery-share record — ONE per base and life (plan, tooth, life = the time of the visit session that placed it; a re-implant is a
   new life): the day its share is paid on, to whom, and the service of the share (svc). Written once by recordUncoveredTeeth and taken away only by a correction
   (correctClosedHealings) or an undo; the invoice reads only it (suggestInvoiceLines), so each life is paid once and a later rebuild of an uncovery day never
   loses an earlier life's share. */
/* owner, 2026-12-25 — the three money rules of the uncovery day, each switched only here:
   UNCOVERY_DAY_SHARE_SERVICE: the row of the manager's share table that pays the doctor for each healing closed on the uncovery day ('آنکاوری' = the rule before);
   SHARE_FOR_EARLIER_SURGERIES: a cover base of a surgery recorded before 2026-12-22 (without ses.ci) gives the share too, unless its surgery invoice already paid one;
   SHARE_FOR_HEALED_BASES: a base that got a healing on the surgery day, marked by hand after a confirmation, gives the share. */
const UNCOVERY_DAY_SHARE_SERVICE = 'بستن هیلینگ', SHARE_FOR_EARLIER_SURGERIES = true, SHARE_FOR_HEALED_BASES = true;
let UNC_REC_INIT = false;
async function initUncoverShareRecords(db) { if (UNC_REC_INIT) return; await db.prepare("CREATE TABLE IF NOT EXISTS unc_rec (plan TEXT, tooth TEXT, life TEXT, day TEXT, by TEXT, src TEXT, at TEXT, svc TEXT DEFAULT '', PRIMARY KEY (plan, tooth, life))").run();
  if (!(await db.prepare('PRAGMA table_info(unc_rec)').all()).results.some(c => c.name === 'svc')) await db.prepare("ALTER TABLE unc_rec ADD COLUMN svc TEXT DEFAULT ''").run(); /* '' = a record of before: «آنکاوری» */
  UNC_REC_INIT = true; }
/* the lives of a plan's bases: [{k, life, ses}] — a life starts only where a tooth is placed: the first session (in time) that records it, and each
   re-implant of it (rs 'redo'); a later session that records an already placed tooth again belongs to its life (dropRepeatedWorks does not bill it again). A
   paper-course session (arc) places the tooth but starts no life here (its uncovery is in the paper file's own lines). */
const listImplantLives = sg => { const L = [], seen = new Set(); ((sg && sg.sessions) || []).filter(s => s && s.at).map((s, i) => [s, Date.parse(s.at) || 0, i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0])
  .forEach(s => Object.keys(s.imp || {}).forEach(k => { const m = s.imp[k], nw = !seen.has(k) || (m && m.rs === 'redo'); seen.add(k); if (nw && !s.arc) L.push({ k, life: String(s.at), ses: s }); })); return L; };
/* the life a tooth is in at a time: its latest placement at or before it (none: its first) */
const findImplantLifeAt = (L, k, t) => { const M = L.filter(x => x.k === k).sort((a, b) => a.life < b.life ? -1 : 1); return M.filter(x => x.life <= String(t || '')).pop() || M[0] || null; };
const prepareUncoverShareRecordInsert = (db, plan, k, life, day, by) => db.prepare('INSERT OR IGNORE INTO unc_rec (plan, tooth, life, day, by, src, at, svc) VALUES (?,?,?,?,?,?,?,?)').bind(String(plan), k, life, day, trimToLength(by, 80), 'unc', nowIso(), UNCOVERY_DAY_SHARE_SERVICE);
const loadUncoverShareRecords = async (db, plan, day) => { await initUncoverShareRecords(db); return (await db.prepare('SELECT * FROM unc_rec WHERE plan=? AND day=?').bind(String(plan), day).all()).results; };

const loadPlanUncoverRecords = async (db, plan) => { await initUncoverShareRecords(db); return (await db.prepare('SELECT * FROM unc_rec WHERE plan=? ORDER BY tooth, life').bind(String(plan)).all()).results; };
/* a surgery recorded before the clinic-income rules paid its surgeon an uncovery share with the surgery: some live invoice of the file has an uncovery line with a share */
async function surgeryInvoicePaidUncovery(db, plan) { await initFinance(db);
  return (await db.prepare("SELECT lines FROM fin_inv WHERE plan=? AND st='ok'").bind(String(plan)).all()).results.some(v => (parseJsonOr(v.lines, []) || []).some(l => l && !l.shOnly && clinicIncomeBase(l.name) === normalizeName('آنکاوری') && Number(l.feeNet != null ? l.feeNet : l.fee) > 0)); }
