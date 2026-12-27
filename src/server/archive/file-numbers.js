/* the file number of a patient: who has it, the next free one, giving and saving it */
const toTrimmedEnglishDigits = v => String(v == null ? '' : v).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).trim();
/* the number every list shows for a file: the site number, else the number of its paper file; an invoice shows the number written on it, else the number of
   its file now (reception gives the number at discharge, after the automatic invoice was made). Only read: the stored invoices stay as they are */
const getShownFileNumber = h => String((h && (h.file || h.pfile)) || '');
const shownFileNumberSql = data => `CASE WHEN json_valid(${data}) THEN COALESCE(NULLIF(json_extract(${data},'$.h.file'),''), NULLIF(json_extract(${data},'$.h.pfile'),'')) END`;
const getInvoiceFileNumber = (v, numbers) => String(v.pfile || numbers.get(v.plan) || '');
/* the shown numbers of many files in one query: Map of file id → number */
async function loadShownFileNumbers(db, ids) {
  const L = [...new Set(ids)].filter(x => x && !String(x).startsWith('x:')); if (!L.length) return new Map();
  return new Map((await db.prepare(`SELECT id, ${shownFileNumberSql('data')} fno FROM plans WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(L)).all()).results.map(r => [r.id, r.fno === null || r.fno === undefined ? '' : String(r.fno)]));
}
const FILE_NUMBER_PATTERN = /^[0-9A-Za-z\u0600-\u06FF\/\-_. ]{1,20}$/;
const findFileNumberOwner = async (db, f, id) => { try { return await db.prepare("SELECT id, name FROM plans INDEXED BY plans_hfile WHERE json_valid(data) AND CAST(json_extract(data,'$.h.file') AS TEXT)=? AND id<>? LIMIT 1").bind(f, id || '').first(); } catch (e) { return db.prepare("SELECT id, name FROM plans WHERE json_valid(data) AND CAST(json_extract(data,'$.h.file') AS TEXT)=? AND id<>? LIMIT 1").bind(f, id || '').first(); } }; /* use the index */
async function getHighestFileNumber(db) {
  let n = parseDigits(await kvGet(db, 'xl:fileno'));
  if (!n) { const { results } = await db.prepare("SELECT json_extract(data,'$.h.file') f FROM plans WHERE json_valid(data)").all(); results.forEach(r => { const f = parseDigits(r.f); if (f > n && f < 10000000) n = f; }); if (n < 1000) n = 1000; await kvSet(db, 'xl:fileno', String(n)).run(); }
  return n;
}
async function getNextFileNumber(db) { let n = (await getHighestFileNumber(db)) + 1; for (let i = 0; i < 30 && await findFileNumberOwner(db, String(n), ''); i++) n++; return String(n); }
/* keep the number, the archive data and the links between the files of one patient (h.prev and h.prevJ: the former file, next: the later ones) when a form
   saved in a browser does not carry them; the links are written at the admission only (queueAdd), so the stored ones win */
function keepFileNumberAndArchive(old, nd) { if (!nd || typeof nd !== 'object') return; const oh = (old && old.h) || {}; nd.h = nd.h || {}; for (const k of ['file', 'arc']) if (oh[k] && !nd.h[k]) nd.h[k] = oh[k]; for (const k of ['arc', 'parts', 'quote']) if (old && old[k] && !nd[k]) nd[k] = old[k]; for (const k of ['prev', 'prevJ']) if (oh[k]) nd.h[k] = oh[k]; if (old && old.next) nd.next = old.next; keepDepositAnswer(old, nd); }
async function saveFileNumber(db, req, role) {
  if (role !== 'staff' && role !== 'consultant') return { ok: false, error: 'شماره پرونده را پذیرش (منشی) یا مشاور ثبت می‌کند.' };
  if (req.op === 'next') return { ok: true, next: await getNextFileNumber(db) };
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const f = toTrimmedEnglishDigits(req.file);
  if (!f) return { ok: false, error: 'شماره پرونده را بنویسید.' };
  if (!FILE_NUMBER_PATTERN.test(f)) return { ok: false, error: 'شماره پرونده را درست بنویسید (حداکثر ۲۰ حرف؛ عدد، حرف، / یا -).' };
  const ex = await findFileNumberOwner(db, f, o.id); if (ex) return { ok: false, error: 'شماره پرونده‌ی ' + f + ' قبلاً به «' + (ex.name || 'بیمار دیگر') + '» داده شده است.' };
  const d = parseJsonOr(o.data, {}) || {}; d.h = d.h || {}; const old = d.h.file ? String(d.h.file) : '';
  const paper = d.h.arc && d.h.pfile; /* the paper number and the site number are one number */
  if (old === f && !(paper && String(d.h.pfile) !== f)) return { ok: true, file: f, old };
  d.h.file = f; if (paper) d.h.pfile = f;
  const ops = [db.prepare('UPDATE plans SET data=? WHERE id=?').bind(JSON.stringify(d), o.id), bumpQueueVersion(db)];
  if (/^\d{1,7}$/.test(f) && Number(f) > await getHighestFileNumber(db)) ops.push(kvSet(db, 'xl:fileno', f));
  await db.batch(ops);
  return { ok: true, file: f, old };
}

const parseDigits = v => { const n = Number(String(v || '').replace(/[^\d]/g, '')); return Number.isFinite(n) ? n : 0; };
/* the Excel's «شماره پرونده»: kept in data.h.file; new files get the next number after the biggest one in use */
async function ensureFileNumber(db, o) {
  if (!o) return '';
  const d = parseJsonOr(o.data, {}) || {}; d.h = d.h || {};
  if (d.h.file) return String(d.h.file);
  if (!o.fxMake) return '';
  let n = parseDigits(await kvGet(db, 'xl:fileno'));
  if (!n) { const { results } = await db.prepare('SELECT data FROM plans').all(); results.forEach(r => { const x = parseJsonOr(r.data, {}) || {}; const f = parseDigits(x.h && x.h.file); if (f > n && f < 10000000) n = f; }); if (n < 1000) n = 1000; }
  n++; d.h.file = String(n);
  await db.batch([kvSet(db, 'xl:fileno', String(n)), db.prepare('UPDATE plans SET data=? WHERE id=?').bind(JSON.stringify(d), o.id)]);
  return d.h.file;
}
