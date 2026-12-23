const fxNum = v => String(v == null ? '' : v).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).trim();
const FX_FILE_RE = /^[0-9A-Za-z\u0600-\u06FF\/\-_. ]{1,20}$/;
const fxFileUsed = async (db, f, id) => { try { return await db.prepare("SELECT id, name FROM plans INDEXED BY plans_hfile WHERE json_valid(data) AND CAST(json_extract(data,'$.h.file') AS TEXT)=? AND id<>? LIMIT 1").bind(f, id || '').first(); } catch (e) { return db.prepare("SELECT id, name FROM plans WHERE json_valid(data) AND CAST(json_extract(data,'$.h.file') AS TEXT)=? AND id<>? LIMIT 1").bind(f, id || '').first(); } }; /* pf1: use the index */
async function fxMaxNo(db) {
  let n = xlNum(await kvGet(db, 'xl:fileno'));
  if (!n) { const { results } = await db.prepare("SELECT json_extract(data,'$.h.file') f FROM plans WHERE json_valid(data)").all(); results.forEach(r => { const f = xlNum(r.f); if (f > n && f < 10000000) n = f; }); if (n < 1000) n = 1000; await kvSet(db, 'xl:fileno', String(n)).run(); }
  return n;
}
async function fxNextNo(db) { let n = (await fxMaxNo(db)) + 1; for (let i = 0; i < 30 && await fxFileUsed(db, String(n), ''); i++) n++; return String(n); }
/* keep the number and the archive data when a form saved in a browser does not carry them */
function fxKeep(old, nd) { if (!nd || typeof nd !== 'object') return; const oh = (old && old.h) || {}; nd.h = nd.h || {}; for (const k of ['file', 'arc']) if (oh[k] && !nd.h[k]) nd.h[k] = oh[k]; for (const k of ['arc', 'parts', 'quote']) if (old && old[k] && !nd[k]) nd[k] = old[k]; }
async function fxFile(db, req, role) {
  if (role !== 'staff' && role !== 'consultant') return { ok: false, error: 'شماره پرونده را پذیرش (منشی) یا مشاور ثبت می‌کند.' };
  if (req.op === 'next') return { ok: true, next: await fxNextNo(db) };
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const f = fxNum(req.file);
  if (!f) return { ok: false, error: 'شماره پرونده را بنویسید.' };
  if (!FX_FILE_RE.test(f)) return { ok: false, error: 'شماره پرونده را درست بنویسید (حداکثر ۲۰ حرف؛ عدد، حرف، / یا -).' };
  const ex = await fxFileUsed(db, f, o.id); if (ex) return { ok: false, error: 'شماره پرونده‌ی ' + f + ' قبلاً به «' + (ex.name || 'بیمار دیگر') + '» داده شده است.' };
  const d = parse(o.data, {}) || {}; d.h = d.h || {}; const old = d.h.file ? String(d.h.file) : '';
  const paper = d.h.arc && d.h.pfile; /* the paper number and the site number are one number */
  if (old === f && !(paper && String(d.h.pfile) !== f)) return { ok: true, file: f, old };
  d.h.file = f; if (paper) d.h.pfile = f;
  const ops = [db.prepare('UPDATE plans SET data=? WHERE id=?').bind(JSON.stringify(d), o.id), bump(db)];
  if (/^\d{1,7}$/.test(f) && Number(f) > await fxMaxNo(db)) ops.push(kvSet(db, 'xl:fileno', f));
  await db.batch(ops);
  return { ok: true, file: f, old };
}
