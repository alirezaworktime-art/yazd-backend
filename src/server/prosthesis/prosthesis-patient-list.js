/* the base / pontic map of a prosthesis and the list of prosthesis patients */
/* prosMap: abutment / pontic teeth of the prosthesis; no prosthesis case for a patient without surgery */
async function prosMap(db, req) {
  const o = await getRow(db, req.id);
  if (o && !o.pros && !canStartProsthesis(o)) return { ok: false, error: NO_SURGERY_YET_ERROR };
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const src = req.map && typeof req.map === 'object' && !Array.isArray(req.map) ? req.map : {}, m = {};
  Object.keys(src).slice(0, 40).forEach(k => { if (/^[UL][RL][1-8]$/.test(k) && (src[k] === 'a' || src[k] === 'p')) m[k] = src[k]; });
  const pr = parseJsonOr(o.pros, null) || { log: [], stage: 'heal', at: nowIso() };
  pr.map = m; pr.mapNote = trimToLength(req.note, 300); pr.mapBy = trimToLength(req.by, 60); pr.mapAt = nowIso();
  await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bumpQueueVersion(db)]);
  return { ok: true, pros: pr };
}
/* prosList: patients with a prosthesis case (lost prosthesis-only patients dropped), with the assigned prosthesis doctor and the surgeon hold */
async function prosList(db) {
  const { results } = await db.prepare(`SELECT id, name, nid, data, pros, surg FROM plans WHERE pros IS NOT NULL AND pros<>'' AND NOT (json_valid(pros) AND json_extract(pros,'$.stage')='done' AND json_extract(pros,'$.repair') IS NULL AND COALESCE(json_extract(pros,'$.at'),'')<?)`).bind(new Date(Date.now() - 14 * 864e5).toISOString()).all(); /* perf2 */
  const open = await db.prepare(`SELECT id, plan, st, due, upd FROM labs WHERE st NOT IN ('done','cancel')`).all();
  const lab = {}; open.results.forEach(l => { lab[l.plan] = l; });
  const items = results.map(r => { const pr = parseJsonOr(r.pros, {}), h = parseJsonOr(r.data, {}).h || {}, sg = parseJsonOr(r.surg, {}) || {};
    return { id: r.id, name: r.name, phone: h.phone || '', nid: r.nid || '', fno: h.file || h.pfile || '', doc: h.doc || '', stage: pr.stage || 'heal', at: pr.at || '', ready: pr.ready || '', lab: lab[r.id] || null, fin: sg.finishedAt || '', map: pr.map || null,
      type: getProsthesisType(pr), redo: pr.redo || null, after: pr.after || '', wait: pr.wait ? 1 : 0, fail: pr.fail ? 1 : 0, fdec: pr.stage === 'fail' && pr.fail && pr.fail.ask ? { at: pr.fail.ask, teeth: pr.fail.teeth || [], newt: pr.fail.newt || [] } : null, repair: pr.repair ? pr.repair.kind : '', pause: pr.pause ? { until: pr.pause.until || '', stop: pr.pause.stop || '' } : null }; })
    .filter(x => x.stage !== 'done' || x.repair || (x.at && x.at >= new Date(Date.now() - 14 * 864e5).toISOString()));
  const r = { ok: true, items };
  try { if (r && r.ok && Array.isArray(r.items) && r.items.length) { const D = new Set((await db.prepare(`SELECT id FROM plans WHERE ${LOST_PROSTHESIS_PLAN_SQL}`).all()).results.map(x => x.id)); if (D.size) r.items = r.items.filter(x => !D.has(x.id)); } } catch (e) { }
  try { if (r && r.ok && Array.isArray(r.items) && r.items.length) { const { results } = await db.prepare("SELECT id, json_extract(pros,'$.pdoc.name') pd FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND (json_extract(pros,'$.pdoc.name') IS NOT NULL)=1 AND typeof(id)<>''").all(); const M = {}; results.forEach(x => { M[x.id] = x.pd; }); r.items.forEach(x => { if (M[x.id]) { x.pdoc = M[x.id]; x.doc0 = x.doc; x.doc = M[x.id]; } }); } } catch (e) { console.error('m22 prosList', e && e.message); }
  try { const { results } = await db.prepare(`SELECT id, json_extract(pros,'$.hold') AS h FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND (json_extract(pros,'$.hold') IS NOT NULL)=1 AND typeof(id)<>''`).all(); const M = {}; results.forEach(x => { M[x.id] = parseJsonOr(x.h, null); }); ((r && r.items) || []).forEach(x => { if (M[x.id]) x.hold = M[x.id]; }); } catch (e) { console.error('m61 prosList', e && e.message); }
  return r;
}
