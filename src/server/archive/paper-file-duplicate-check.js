/* a new paper file whose patient may already be on the site */
/* which of name / mobile / national id is the same, for each likely duplicate (numbers shortened) */
async function describeDuplicateFiles(db, req, r) {
  try { if (r && r.ok === false && r.ack === 'dup' && Array.isArray(r.dup) && r.dup.length) {
    const a = (req && req.arc) || {}, nn = normalizeName(a.name), ph = getLastPhoneDigits(a.phone), ni = String(a.nid || '').replace(/[^\d]/g, '');
    const parts = [];
    for (const d of r.dup.slice(0, 5)) { const o = await getRow(db, d.id); if (!o) continue; const x = parseJsonOr(o.data, {}) || {}, h = x.h || {};
      const p = getLastPhoneDigits(h.phone), n2 = String(o.nid || h.nid || '').replace(/[^\d]/g, ''), why = [];
      if (nn && normalizeName(o.name) === nn) why.push('نام'); if (ph.length === 10 && p === ph) why.push('موبایل'); if (ni.length >= 8 && n2 === ni) why.push('کد ملی');
      const f = d.f || h.file || h.pfile || '', day = String(o.createdAt || '').slice(0, 10);
      parts.push([o.name || d.name || '', f ? 'پرونده ' + f : 'بدون شماره پرونده', p ? 'موبایل …' + p.slice(-4) : 'بدون موبایل', n2 ? 'کد ملی …' + n2.slice(-3) : '', day ? 'ثبت ' + day : '', why.length ? 'یکسان: ' + why.join(' و ') : ''].filter(Boolean).join('، ')); }
    if (parts.length) r.error = 'A6DUP|' + parts.join(' ؛ '); } } catch (e) { console.error('m33 dup', e && e.message); }
}

/* ---------- m51a (owner, 2026-11-18): paper files («پرونده‌ی جا مانده») — the page asks while the file number / national id is typed whether another file already has it.
   Action checkPaperFileDuplicate {id, file, nid} → { file: {id, name} | null, nid: [{id, name, f}] }. Read only; reception and the consultant. ---------- */
async function checkPaperFileDuplicate(db, req, role) {
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const id = String(req.id || ''), file = trimToLength(toEnglishDigits(String(req.file == null ? '' : req.file)).trim(), 20), nid = toEnglishDigits(String(req.nid == null ? '' : req.nid)).replace(/[^\d]/g, '');
  const out = { ok: true, file: null, nid: [] };
  if (file) { let ex = await findFileNumberOwner(db, file, id);
    if (!ex) ex = await db.prepare("SELECT id, name FROM plans WHERE json_valid(data) AND CAST(json_extract(data,'$.h.pfile') AS TEXT)=? AND id<>? LIMIT 1").bind(file, id).first();
    if (ex) out.file = { id: ex.id || '', name: ex.name || '' }; }
  if (nid.length >= 8) { const q = await db.prepare("SELECT id, name, CASE WHEN json_valid(data) THEN COALESCE(json_extract(data,'$.h.file'), json_extract(data,'$.h.pfile')) END f FROM plans WHERE nid=? AND id<>? LIMIT 5").bind(nid, id).all();
    out.nid = (q.results || []).map(r => ({ id: r.id, name: r.name || '', f: r.f == null ? '' : String(r.f) })); }
  return out;
}
