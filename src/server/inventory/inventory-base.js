/* stock items: names and sizes, checking, finding or making an item, editing it */
const normalizeText = v => toEnglishDigits(v).trim().replace(/\s+/g, ' ').toLowerCase();
const normalizeSize = v => { const t = toEnglishDigits(v).trim().replace(/[\/٫,]/g, '.'); const f = parseFloat(t); return isFinite(f) && /^[\d.]+$/.test(t) ? String(f) : normalizeText(t).replace(/[×*]/g, 'x').replace(/\s/g, ''); };
const STOCK_ITEM_KINDS = ['fix', 'heal', 'cover', 'other'];
function buildStockItemSpec(x) {
  x = x || {}; const kind = STOCK_ITEM_KINDS.includes(x.kind) ? x.kind : 'other';
  const o = { kind, b: trimToLength(x.b, 60), sys: trimToLength(x.sys, 60), d: trimToLength(toEnglishDigits(x.d), 20), l: trimToLength(toEnglishDigits(x.l), 20), name: trimToLength(x.name, 100), unit: trimToLength(x.unit, 20), min: Math.max(0, Math.min(9999, parseInt(x.min, 10) || 0)) };
  if (kind === 'other') { o.b = o.sys = o.d = o.l = ''; } else o.name = '';
  if (kind !== 'fix') o.l = '';
  o.k = kind === 'other' ? 'other|' + normalizeText(o.name) : [kind, normalizeText(o.b), normalizeText(o.sys), normalizeSize(o.d), kind === 'fix' ? normalizeSize(o.l) : ''].join('|');
  return o;
}
function checkStockItem(o) { if (o.kind === 'other') return o.name ? '' : 'نام قلم را بنویسید.'; if (!o.b) return 'برند را بنویسید.'; if (o.kind === 'fix' && (!o.d || !o.l)) return 'قطر و طول فیکسچر را بنویسید.'; if (o.kind !== 'fix' && !o.d) return 'سایز را بنویسید.'; return ''; }
async function findOrCreateStockItem(db, x, create = true) {
  const o = buildStockItemSpec(x);
  let r = await db.prepare('SELECT * FROM inv_items WHERE k=?').bind(o.k).first();
  if (r || !create) return r;
  const id = uuid();
  await db.prepare('INSERT OR IGNORE INTO inv_items (id,k,kind,b,sys,d,l,name,unit,min,qty,upd,act) VALUES (?,?,?,?,?,?,?,?,?,?,0,?,1)').bind(id, o.k, o.kind, o.b, o.sys, o.d, o.l, o.name, o.unit || (o.kind === 'other' ? 'عدد' : ''), o.min, nowIso()).run();
  return db.prepare('SELECT * FROM inv_items WHERE k=?').bind(o.k).first();
}
const bumpInventoryVersion = db => kvSet(db, 'iver', String(Date.now()));
async function updateStockItem(db, req) {
  const it = await db.prepare('SELECT * FROM inv_items WHERE id=?').bind(String(req.id || '')).first();
  if (!it) return { ok: false, error: 'این قلم در انبار پیدا نشد.' };
  const min = Math.max(0, Math.min(9999, parseInt(toEnglishDigits(req.min), 10) || 0));
  const act = req.hide ? 0 : 1;
  if (req.hide && Number(it.qty)) return { ok: false, error: 'قلمی که موجودی دارد حذف نمی‌شود؛ اول موجودی را صفر کنید.' };
  await db.batch([db.prepare('UPDATE inv_items SET min=?, unit=?, act=?, upd=? WHERE id=?').bind(min, trimToLength(req.unit, 20) || it.unit || '', act, nowIso(), it.id), bumpInventoryVersion(db)]);
  return { ok: true };
}
