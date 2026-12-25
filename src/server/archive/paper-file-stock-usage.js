/* the implants of a paper file are taken from the stock, and edits take or return only the difference */
/* ---- a17 (owner 2026-11-10): paper-file (archive) implants consume stock — every implant line of a paper file takes one fixture out of inventory, like the surgery page. A ledger in kv (a17:<plan>) keeps the consumed keys so edits only add/return the difference. */
function getPaperImplantStockKeys(sg) {
  const out = {}; const S = (sg && Array.isArray(sg.sessions)) ? sg.sessions : [];
  for (const ses of S) { if (!ses || !ses.arc) continue; const day = String(ses.at || '').slice(0, 10) || tehranDay();
    for (const k of Object.keys(ses.imp || {}).slice(0, 40)) { const m = ses.imp[k] || {};
      if (m.b && m.d && m.l && m.src !== 'loan') out[['fix', day, k, normalizeText(m.b), normalizeText(m.sys || ''), normalizeSize(m.d), normalizeSize(m.l)].join('|')] = { kind: 'fix', b: m.b, sys: m.sys || '', d: m.d, l: m.l, k, day };
      /* healing / cover caps are not consumed for paper files (the paper editor has no such fields; v3 files defaulted ht to heal) */ } }
  return out;
}
async function syncPaperFileStock(db, id, by) {
  const o = await getRow(db, id); if (!o) return 0;
  const want = getPaperImplantStockKeys(parseJsonOr(o.surg, null)), led = parseJsonOr(await kvGet(db, 'a17:' + id), {}) || {}, ops = []; let n = 0;
  /* what leaves the file goes back first, each fixture at the value it left with; when the same item is taken again (only the tooth or the day was corrected) its return stands right before
     the use, so the fixture is taken again at that value and neither the patient's cost nor the stock moves */
  const day = key => key.split('|')[1], tooth = key => key.split('|')[2], held = {};
  const gone = Object.keys(led).filter(k => !want[k]).map(key => ({ key, item: led[key] })), add = [];
  for (const key of Object.keys(want)) { if (led[key]) continue; const w = want[key]; add.push({ key, w, item: (await findOrCreateStockItem(db, { kind: w.kind, b: w.b, sys: w.sys, d: w.d, l: w.l || '' })).id }); }
  for (const alike of [(g, a) => tooth(g.key) === tooth(a.key), (g, a) => day(g.key) === day(a.key), () => true]) for (const a of add) { if (a.of) continue;
    const g = gone.find(g => !g.taken && g.item === a.item && alike(g, a)); if (g) { a.of = g; g.taken = 1; } }
  const giveBack = async ({ key, item }) => { const L = held[item] || (held[item] = await listHeldUnits(db, item, o.id)), t = trimToLength(tooth(key), 4);
    const rank = u => (/^پرونده‌ی کاغذی/.test(u.note) ? 4 : 0) + (u.tooth === t ? 2 : 0) + (u.day === day(key) ? 1 : 0), u = L.reduce((a, x) => (!a || rank(x) >= rank(a) ? x : a), null); if (u) L.splice(L.indexOf(u), 1);
    ops.push(...buildGiveBackOps(db, item, [u ? Object.assign({}, u, { of: u.tooth || t }) : { cu: 0, val: null }], 'ret', by, 'پرونده‌ی کاغذی — حذف کاشت از پرونده (برگشت به انبار)', o.id, o.name, {})); delete led[key]; n++; };
  for (const g of gone) if (!g.taken) await giveBack(g);
  for (const a of add) { if (a.of) await giveBack(a.of);
    ops.push(...buildStockMoveOps(db, a.item, -1, 'use', by, 'پرونده‌ی کاغذی — دندان ' + trimToLength(a.w.k, 4), o.id, o.name, { day: a.w.day })); led[a.key] = a.item; n++; }
  if (n) { ops.push(kvSet(db, 'a17:' + id, JSON.stringify(led)), bumpInventoryVersion(db)); await db.batch(ops); }
  return n;
}
async function saveOldFormatPaperFileWithStock(db,req,role) { const r = await saveOldFormatPaperFile(db, req, role); if (r && r.ok && r.id) { try { await syncPaperFileStock(db, r.id, req.by); } catch (e) { console.error('a17 fxArc', e && e.message); } } return r; }
async function savePaperFileWithStock(db,req,role) { const r = await savePaperFileData(db, req, role); if (r && r.ok && r.id) { try { await syncPaperFileStock(db, r.id, req.by); } catch (e) { console.error('a17 arc6', e && e.message); } } return r; }
/* a17 backfill (owner 2026-11-10): paper files entered before a17 get their implants taken out of stock once, dated by the implant session; runs in chunks of 20 on the «list» call until kv a17back = done */
async function backfillPaperFileStock(db, by) {
  const st = await kvGet(db, 'a17back'); if (st === 'done') return;
  const rows = await db.prepare(`SELECT id FROM plans WHERE id > ? AND surg LIKE '%"arc":1%' ORDER BY id LIMIT 20`).bind(st || '').all();
  const R = (rows && rows.results) || []; for (const r of R) { try { await syncPaperFileStock(db, r.id, by || 'سامانه'); } catch (e) { console.error('a17 back', r.id, e && e.message); } }
  await db.batch([kvSet(db, 'a17back', R.length < 20 ? 'done' : R[R.length - 1].id)]);
}
