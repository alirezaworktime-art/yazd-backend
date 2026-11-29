/* ---- work-order sheet: «ایمپلنت» (one option) and «روکش ایمپلنت» Type + material are required and stored as fields ---- */
const L8_IMP = ['بیس و وکس', 'رزین پترن', 'رزین پیچ شونده', 'pmma', 'essix'], L8_CT = ['Implant (zirconia)', 'Implant (PFM)', 'سمان شونده', 'پیچ شونده', 'اسکروسمنت'], L8_CM = ['مونولیتیک', 'پرسلن'];
const l8Arr = (v, L) => [...new Set((Array.isArray(v) ? v : (v ? [v] : [])).map(x => String(x).trim()).filter(x => L.includes(x)))];
function l8OrdF(o) { o = o || {}; return { implant: l8Arr(o.implant, L8_IMP), ctype: l8Arr(o.ctype, L8_CT), cmat: l8Arr(o.cmat, L8_CM) }; }
/* layers: lab8 + m36 (lab/146: new work for another clinic, o._m36free — only «one implant option» is checked) + m47a (prosthesis/160: an order from the prosthesis session, o.m47 — nothing is required) */
function l8OrdErr(o) {
  if (o && o.m47) return '';
  const f = l8OrdF(o), miss = [];
  if (f.implant.length > 1) return 'در برگه‌ی دستور کار برای «ایمپلنت» فقط یک گزینه را انتخاب کنید.';
  if (o && o._m36free) return '';
  if (!f.implant.length) miss.push('«ایمپلنت»'); if (!f.ctype.length) miss.push('«روکش ایمپلنت — Type»'); if (!f.cmat.length) miss.push('«روکش ایمپلنت — material»');
  return miss.length ? 'در برگه‌ی دستور کار ' + miss.join('، ') + ' را انتخاب کنید (الزامی است).' : '';
}
{ const _c = cleanOrder; cleanOrder = function (x) { const d = _c.apply(this, arguments), f = l8OrdF(x); if (f.implant.length) d.implant = f.implant[0]; if (f.ctype.length) d.ctype = f.ctype; if (f.cmat.length) d.cmat = f.cmat; return d; }; }
async function l8PutFields(db, lid, order) {
  const f = l8OrdF(order); if (!lid || !f.implant.length) return; const l = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(lid)).first(); if (!l) return;
  const d = parse(l.data, {}) || {}; d.implant = f.implant[0]; d.ctype = f.ctype; d.cmat = f.cmat; await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d), String(lid)).run();
}
