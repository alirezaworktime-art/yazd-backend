/* centers (clinics) of the lab and the doctors under each */
async function getLabAccountUsage(db, id) {
  const n = async (s, ...b) => Number(((await db.prepare(s).bind(...b).first()) || {}).n) || 0;
  const a = await db.prepare('SELECT * FROM lab_acct WHERE id=?').bind(id).first(); if (!a) return null;
  const orders = await n(`SELECT COUNT(*) n FROM labs WHERE json_valid(data) AND (json_extract(data,'$.acct')=? OR json_extract(data,'$.docId')=?${a.parent ? " OR (json_extract(data,'$.acct')=? AND json_extract(data,'$.doc')=?)" : ''})`, ...(a.parent ? [id, id, a.parent, a.name] : [id, id]));
  const inv = await n('SELECT COUNT(*) n FROM lab_inv WHERE acct=?', id), pay = await n('SELECT COUNT(*) n FROM lab_pay WHERE acct=?', id), fac = await n('SELECT COUNT(*) n FROM lab_fac WHERE acct=?', id), kids = await n('SELECT COUNT(*) n FROM lab_acct WHERE parent=?', id);
  const S = await getLabSettings(db), def = S.def_acct === id ? 1 : 0;
  return { id, name: a.name, parent: a.parent || '', orders, inv, pay, fac, kids, def, used: orders + inv + pay + fac + kids + def > 0 ? 1 : 0 };
}
const normalizeCenterName = s => String(s || '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[‌‏]/g, ' ').replace(/^\s*(کلینیک|درمانگاه|مرکز)\s+/, '').replace(/\s+/g, ' ').trim();
async function proposeDoctorCenterPairs(db) {
  const A = (await db.prepare('SELECT * FROM lab_acct ORDER BY name').all()).results, C = A.filter(a => !a.parent && a.kind === 'clinic' && !a.hid);
  const docs = A.filter(a => a.kind === 'doctor' && !a.parent && String(a.clinic || '').trim()), pairs = [], unmatched = [];
  for (const d of docs) {
    let m = C.filter(c => c.name.trim() === String(d.clinic).trim()), how = 'exact';
    if (m.length > 1) m = m.filter(c => c.active); if (m.length !== 1) { m = C.filter(c => normalizeCenterName(c.name) === normalizeCenterName(d.clinic)); how = 'normalized'; if (m.length > 1) m = m.filter(c => c.active); }
    if (m.length === 1) pairs.push({ id: d.id, name: d.name, clinic: d.clinic, parent: m[0].id, parentName: m[0].name, how });
    else unmatched.push({ id: d.id, name: d.name, clinic: d.clinic, cands: m.map(c => ({ id: c.id, name: c.name })) });
  }
  return { ok: true, pairs, unmatched, standalone: A.filter(a => a.kind === 'doctor' && !a.parent && !String(a.clinic || '').trim()).length, linked: A.filter(a => a.parent).length };
}
async function assignDoctorsToCenters(db, req) {
  const P = await proposeDoctorCenterPairs(db), want = Array.isArray(req.pairs) ? req.pairs.map(p => ({ id: String((p || {}).id || ''), parent: String((p || {}).parent || '') })) : P.pairs.map(p => ({ id: p.id, parent: p.parent }));
  const A = (await db.prepare('SELECT id, parent, kind FROM lab_acct').all()).results, ops = [], done = [];
  for (const w of want) { const a = A.find(x => x.id === w.id), c = A.find(x => x.id === w.parent); if (!a || !c || a.id === c.id || c.parent || a.parent || A.some(x => x.parent === a.id)) continue;
    ops.push(db.prepare(`UPDATE lab_acct SET parent=?, kind='doctor' WHERE id=? AND COALESCE(parent,'')=''`).bind(c.id, a.id)); done.push(a.id); }
  if (ops.length) await db.batch(ops);
  return { ok: true, n: done.length, ids: done };
}
