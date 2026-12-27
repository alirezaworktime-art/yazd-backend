/* indexes for the JSON filters, and the cache of the archive list */
const QUERY_INDEXES = [
  "CREATE INDEX IF NOT EXISTS plans_hfile ON plans(CAST(json_extract(data,'$.h.file') AS TEXT)) WHERE json_valid(data)",
  "CREATE INDEX IF NOT EXISTS plans_pstage ON plans(json_extract(pros,'$.stage')) WHERE pros IS NOT NULL AND json_valid(pros)",
  "CREATE INDEX IF NOT EXISTS plans_pwait ON plans((json_extract(pros,'$.wait') IS NOT NULL)) WHERE pros IS NOT NULL AND json_valid(pros)",
  "CREATE INDEX IF NOT EXISTS plans_prepair ON plans((json_extract(pros,'$.repair') IS NOT NULL)) WHERE pros IS NOT NULL AND json_valid(pros)",
  "CREATE INDEX IF NOT EXISTS plans_lsday ON plans(json_extract(pros,'$.lastSess.day')) WHERE pros IS NOT NULL AND json_valid(pros)",
  "CREATE INDEX IF NOT EXISTS plans_prefday ON plans(json_extract(pref,'$.day')) WHERE pref IS NOT NULL AND pref<>'' AND json_valid(pref)",
  "CREATE INDEX IF NOT EXISTS plans_sopen ON plans((json_extract(surg,'$.dis') IS NULL), json_extract(surg,'$.lastDay')) WHERE queue IN ('surgdone','surgpart') AND json_valid(surg)",
  "CREATE INDEX IF NOT EXISTS plans_upd ON plans(updatedAt)",
  /* typeof(id)<>'' (always true) in the indexes below: only a query that says it too uses them, so the row order of every other query stays as it is */
  "CREATE INDEX IF NOT EXISTS plans_pfails ON plans(json_type(pros,'$.fails')) WHERE pros IS NOT NULL AND json_valid(pros) AND typeof(id)<>''",
  "CREATE INDEX IF NOT EXISTS plans_phold ON plans((json_extract(pros,'$.hold') IS NOT NULL)) WHERE pros IS NOT NULL AND json_valid(pros) AND typeof(id)<>''",
  "CREATE INDEX IF NOT EXISTS plans_ppdoc ON plans((json_extract(pros,'$.pdoc.name') IS NOT NULL)) WHERE pros IS NOT NULL AND json_valid(pros) AND typeof(id)<>''",
  "CREATE INDEX IF NOT EXISTS plans_hdoc ON plans(json_extract(data,'$.h.doc'), status) WHERE json_valid(data) AND typeof(id)<>''",
  "CREATE INDEX IF NOT EXISTS events_ctc ON events(plan, kind, at) WHERE kind IN ('confirm','toConsult') AND undone=0",
  /* the next two hold every column of one query (the files list: list(); the duplicate check: findDuplicatePatients), so the photo and the JSON of a row are not read;
     a column added to that query is added here under a new index name */
  "CREATE INDEX IF NOT EXISTS plans_dup ON plans(id, name, nid, CASE WHEN json_valid(data) THEN json_extract(data,'$.h.phone') END, CASE WHEN json_valid(data) THEN json_extract(data,'$.h.name') END) WHERE typeof(id)<>''",
  "CREATE INDEX IF NOT EXISTS plans_list2 ON plans(updatedAt, id, name, nid, status, jalali, total, emailStatus, emailError, emailTo, emailedAt, fileId, fileName, edits, createdAt, queue, queuedAt, doneAt, consultAt, doneDay, surgN, surgAt, settle, CASE WHEN json_valid(data) THEN COALESCE(NULLIF(json_extract(data,'$.h.file'),''), json_extract(data,'$.h.pfile')) END, CASE WHEN json_valid(data) THEN json_extract(data,'$.h.phone') END, CASE WHEN json_valid(data) THEN json_extract(data,'$.h.arc') END, CASE WHEN json_valid(pros) THEN json_extract(pros,'$.stage') END) WHERE typeof(id)<>''",
  "DROP INDEX IF EXISTS plans_list" /* the files list before it had the mobile */];
async function createQueryIndexes(db) {
  for (const q of QUERY_INDEXES) { try { await db.prepare(q).run(); } catch (e) { console.error('perf2 index failed:', q.split(' ')[5], e && e.message); } }
}
/* archive list: rows cached until any write action (or 30 s, for writes made outside this process) */
let PLAN_LIST_CACHE = { k: '', t: 0, r: null };
const READ_ONLY_ACTIONS = { ping: 1, referralNeeds: 1, queue: 1, list: 1, get: 1, apptList: 1, prosList: 1, labList: 1, stats: 1, mgrReport: 1, accReport: 1, events: 1, invGet: 1, pdfFull: 1, winback: 1, refundList: 1, auditList: 1, cashDay: 1, fileGet: 1, rxGet: 1, depDay: 1, nt3: 1 };
function expirePlanListOnWrite(req) { if (!READ_ONLY_ACTIONS[req && req.action]) PLAN_LIST_CACHE.t = 0; }
