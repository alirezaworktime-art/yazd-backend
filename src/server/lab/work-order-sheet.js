/* ---- work-order sheet: «ایمپلنت» (one option) and «روکش ایمپلنت» Type + material are required and stored as fields ---- */
const WORK_ORDER_IMPLANT_OPTIONS = ['بیس و وکس', 'رزین پترن', 'رزین پیچ شونده', 'pmma', 'essix', 'کار نهایی'], /* lab15 #6 */ WORK_ORDER_CROWN_TYPES = ['Implant (zirconia)', 'Implant (PFM)', 'سمان شونده', 'پیچ شونده', 'اسکروسمنت'], WORK_ORDER_CROWN_MATERIALS = ['مونولیتیک', 'پرسلن'];
const pickAllowedValues = (v, L) => [...new Set((Array.isArray(v) ? v : (v ? [v] : [])).map(x => String(x).trim()).filter(x => L.includes(x)))];
function cleanWorkOrderFields(o) { o = o || {}; return { implant: pickAllowedValues(o.implant, WORK_ORDER_IMPLANT_OPTIONS), ctype: pickAllowedValues(o.ctype, WORK_ORDER_CROWN_TYPES), cmat: pickAllowedValues(o.cmat, WORK_ORDER_CROWN_MATERIALS) }; }
/* the mandatory sheet fields; exceptions: new work for another clinic, o._m36free — only «one implant option» is checked; an order from the prosthesis session (o.m47) — nothing is required */
function checkWorkOrderFields(o) {
  if (o && o.m47) return '';
  const f = cleanWorkOrderFields(o), miss = [];
  if (f.implant.length > 1) return 'در برگه‌ی دستور کار برای «ایمپلنت» فقط یک گزینه را انتخاب کنید.';
  return ''; /* lab15 #6 (owner, 2026-12-13): nothing of the work order is required; «ایمپلنت» stays one option */
}
async function saveWorkOrderFields(db, lid, order) {
  const f = cleanWorkOrderFields(order); if (!lid || !f.implant.length) return; const l = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(lid)).first(); if (!l) return;
  const d = parseJsonOr(l.data, {}) || {}; d.implant = f.implant[0]; d.ctype = f.ctype; d.cmat = f.cmat; await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d), String(lid)).run();
}
