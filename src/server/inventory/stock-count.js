/* the stock count «انبارگردانی»: many items counted at once */
// stock count session (انبارگردانی): counted qty for many items → adj moves with the count id; lines kept for the discrepancy report
async function recordStockCount(db, req) {
  const c = req.c && typeof req.c === 'object' ? req.c : {}, L = (Array.isArray(c.lines) ? c.lines : []).slice(0, 3000);
  if (!L.length) return { ok: false, error: 'هیچ قلمی شمارش نشده است.' };
  const ids = [...new Set(L.map(x => trimToLength(x && x.item, 60)).filter(Boolean))], it = {};
  for (let i = 0; i < ids.length; i += 300) { const part = ids.slice(i, i + 300); (await db.prepare(`SELECT * FROM inv_items WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results.forEach(x => { it[x.id] = x; }); }
  const cid = uuid(), lines = [], ops = [], note = 'انبارگردانی' + (trimToLength(c.note, 200) ? ' — ' + trimToLength(c.note, 200) : ''), seen = new Set();
  for (const x of L) {
    const id = trimToLength(x && x.item, 60), n = parseInt(toEnglishDigits(x && x.n), 10); if (!it[id] || seen.has(id)) continue;
    if (it[id].mto) return { ok: false, error: MERGED_ITEM_COUNT };
    if (!isFinite(n) || n < 0 || n > 100000) return { ok: false, error: 'تعداد شمارش‌شده‌ی «' + (it[id].name || it[id].b || '') + '» نامعتبر است.' };
    seen.add(id); const sys = Number(it[id].qty) || 0; lines.push({ item: id, sys, cnt: n });
    if (n !== sys) ops.push(...buildStockMoveOps(db, id, n - sys, 'adj', req.by, note, '', '', { cid }));
  }
  if (!lines.length) return { ok: false, error: 'هیچ قلمی شمارش نشده است.' };
  ops.push(db.prepare('INSERT INTO inv_cnt (id,at,day,by,note,lines) VALUES (?,?,?,?,?,?)').bind(cid, nowIso(), tehranDay(), trimToLength(req.by, 60), trimToLength(c.note, 200), JSON.stringify(lines)), bumpInventoryVersion(db));
  await db.batch(ops);
  return { ok: true, id: cid, n: lines.length, diff: lines.filter(l => l.cnt !== l.sys).length };
}
