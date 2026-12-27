/* the work-order sheet of the lab: «ایمپلنت» (one option) and «روکش ایمپلنت» type + material, and which of them are required */
const WORK_ORDER_TOOTH_CROWNS = ['post', 'PFM', 'Zirconia'], WORK_ORDER_IMPLANT_OPTIONS = ['بیس و وکس', 'رزین پترن', 'رزین پیچ شونده', 'pmma', 'essix', 'کار نهایی'], WORK_ORDER_CROWN_TYPES = ['Implant (zirconia)', 'Implant (PFM)', 'سمان شونده', 'پیچ شونده', 'اسکروسمنت'], WORK_ORDER_CROWN_MATERIALS = ['مونولیتیک', 'پرسلن'];
const pickAllowedValues = (v, L) => [...new Set((Array.isArray(v) ? v : (v ? [v] : [])).map(x => String(x).trim()).filter(x => L.includes(x)))];
function cleanWorkOrderFields(o) { o = o || {}; return { crown: pickAllowedValues(o.crown, WORK_ORDER_TOOTH_CROWNS), implant: pickAllowedValues(o.implant, WORK_ORDER_IMPLANT_OPTIONS), ctype: pickAllowedValues(o.ctype, WORK_ORDER_CROWN_TYPES), cmat: pickAllowedValues(o.cmat, WORK_ORDER_CROWN_MATERIALS) }; }
/* the mandatory sheet fields; exceptions: new work for another clinic, o._m36free — only «one implant option» is checked; an order from the prosthesis session (o.m47) — nothing is required */
function checkWorkOrderFields(o, starred) {
  if (o && o.m47) return '';
  const f = cleanWorkOrderFields(o);
  if (f.implant.length > 1) return 'در برگه‌ی دستور کار برای «ایمپلنت» فقط یک گزینه را انتخاب کنید.';
  /* owner, 2026-12-27: the lab's own new work for a patient with a file */
  if (starred && !f.implant.length && !f.crown.length) return 'در برگه‌ی دستور کار یکی از گزینه‌های «روکش دندانی» یا «ایمپلنت» را انتخاب کنید. اگر انتخاب کرده‌اید، صفحه را تازه کنید.';
  if (starred && f.implant.length && !f.cmat.length) return 'در «روکش ایمپلنت»، «مونولیتیک» یا «پرسلن» را انتخاب کنید.';
  return ''; /* lab15 #6 (owner, 2026-12-13): nothing else of the work order is required; «ایمپلنت» stays one option */
}
async function saveWorkOrderFields(db, lid, order) {
  const f = cleanWorkOrderFields(order); if (!lid || !(f.implant.length || f.crown.length)) return; const l = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(lid)).first(); if (!l) return;
  const d = parseJsonOr(l.data, {}) || {}; /* the new sheet replaces the whole choice */
  for (const [k, v] of [['crown', f.crown[0]], ['implant', f.implant[0]], ['ctype', f.ctype.length ? f.ctype : f.implant.length ? [] : null], ['cmat', f.cmat.length ? f.cmat : f.implant.length ? [] : null]]) if (v) d[k] = v; else delete d[k];
  await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d), String(lid)).run();
}
