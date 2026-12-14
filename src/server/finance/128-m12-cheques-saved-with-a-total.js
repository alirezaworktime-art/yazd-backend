/* ---- m12 (owner, 2026-11-11): cheques saved with a total different from what was left are marked «(مغایرت)»; the patient card shows it until the file is settled ---- */
queue0 = (orig => async function (db, v, sv, role, td) {
  const r = await orig.apply(this, arguments);
  if (r && r.ok && Array.isArray(r.items) && ['staff', 'manager', 'consultant', 'accountant'].includes(role)) { try {
    const pl = []; r.items.forEach(x => pl.push(x.id)); Object.values(r).forEach(v => { if (Array.isArray(v) && v !== r.items) v.slice(0, 600).forEach(x => { if (x && typeof x === 'object' && typeof x.plan === 'string') pl.push(x.plan); }); });
    const ids = [...new Set(pl.filter(Boolean))], hit = new Set();
    for (let i = 0; i < ids.length; i += 90) { const c = ids.slice(i, i + 90); const q = await db.prepare(`SELECT DISTINCT plan FROM pays WHERE st<>'del' AND note LIKE '%(مغایرت)%' AND plan IN (${c.map(() => '?').join(',')})`).bind(...c).all(); (q.results || []).forEach(x => hit.add(x.plan)); }
    const M = {}; for (const id of [...hit].slice(0, 80)) { const o = await getRow(db, id); if (!o) continue; const b = await fx4Bal(db, o); const rest = Math.round(td1M12Rest(o, b)); if (Math.abs(rest) >= 1000) M[id] = rest; }
    r.items.forEach(x => { if (M[x.id]) x.m12 = M[x.id]; }); r.m12 = M;
  } catch (e) { console.error('m12 diff', e && e.message); } }
  return r; })(queue0);



/* td1 (owner, 2026-12-14): the prosthesis part is settled on the impression day — until the prosthesis visits start, «مغایرت» is measured on the
   surgery part only (its share of the plan total, as fx4Short, plus an open surgery cost difference); after that on the whole balance */
function td1ProsOn(o) { const pr = parse(o && o.pros, null); return !!(pr && typeof pr === 'object' && ((Array.isArray(pr.sess) && pr.sess.length) || (Array.isArray(pr.log) && pr.log.length) || pr.lastSess)); }
function td1M12Rest(o, b) { try { if (td1ProsOn(o)) return Number(b.rest) || 0; const d = parse(o.data, {}) || {}, pt = d.parts && typeof d.parts === 'object' ? d.parts : null, T = Math.max(0, Number(o.total) || 0);
  const pS = pt ? Math.max(0, Number(pt.S) || 0) : 0, pP = pt ? Math.max(0, Number(pt.P) || 0) : 0; if (!pt || !(pS + pP > 0) || !pP || !T) return Number(b.rest) || 0;
  const S = Math.round(pS * T / (pS + pP)), r = S + (Number(b.diff) || 0) - (Number(b.waived) || 0) - (Number(b.paid) || 0) - (Number(b.wait) || 0); return r < 0 ? Math.min(0, Number(b.rest) || 0) : r; /* paid ahead for the prosthesis is no «اضافه» */ } catch (e) { return Number(b.rest) || 0; } }
