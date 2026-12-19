/* ---- m5 (owner 2026-11-10): «مالی» — implants used in the period: date, patient, file number, tooth, brand, system, diameter, length (fixtures that went back to the store are taken off) */
/* m1Rep — the manager's report action, one definition; contains layers (in the order they run): m35 (reports/143), m33 (archive/141), m5 (the base), m49a
   (reports/162). Ops answered by another feature: «drRxc» → m35RxcSet (surgery/144); «drRep» / «drMap» / «drMapSave» → m35Op (reports/143);
   «ptInfo» / «ptDel» / «ptTrash» / «ptRest» → m33Op (archive/141). Every other request is the report itself (m1Rep0, reports/123) with the implants
   used in the period (m5) and, on those rows, the file id and the kind of each fixture (m49a; as in the old chain it looks at every answer that has «imp»). */
async function m1Rep(db,req,role) {
  let r, rep = false;
  if (req && req.op === 'drRxc') r = await m35RxcSet(db, req, role);
  else if (req && /^dr(Rep|Map|MapSave)$/.test(String(req.op || ''))) r = await m35Op(db, req, role);
  else if (req && /^pt(Info|Del|Trash|Rest)$/.test(String(req.op || ''))) r = await m33Op(db, req, role);
  else { rep = true; r = await m1Rep0(db, req, role); }
  /* m5 (the base): implants used in the period */
  if (rep && r && r.ok) {
  try {
    const q = await db.prepare(`SELECT m.id, m.day, m.at, m.type, m.delta, m.note, m.ref, m.refName, m.item, i.k ik, i.b, i.sys, i.d, i.l, CASE WHEN json_valid(p.data) THEN COALESCE(json_extract(p.data,'$.h.file'), json_extract(p.data,'$.h.pfile')) END fno, p.name pname FROM inv_moves m JOIN inv_items i ON i.id=m.item LEFT JOIN plans p ON p.id=m.ref WHERE i.kind='fix' AND m.type IN ('use','ret') AND COALESCE(m.ref,'')<>'' AND (m.day>=? OR m.ref IN (${INV_BACK})) ORDER BY m.at, m.rowid`).bind(r.from, r.from).all();
    /* fa1 F: give-backs are netted (invNet, inventory/016) — a 'ret' row, or the positive 'use' row that a session edit (m42d) / a manager correction (m43b)
       writes, takes off the use it cancels, also a use before the period (the query brings the earlier rows of such a patient); a give-back after the
       period counts too (the fixture was not used) */
    const TR = /دندان\s*([A-Z]{2}\d+b*)/, P = {}, ids = [...new Set(q.results.filter(x => Number(x.delta) > 0 || /اصلاح جلسه/.test(x.note || '')).map(x => x.ref))];
    for (let i = 0; i < ids.length; i += 80) { const part = ids.slice(i, i + 80); (await db.prepare('SELECT id, surg FROM plans WHERE id IN (' + part.map(() => '?').join(',') + ')').bind(...part).all()).results.forEach(p => { P[p.id] = ((parse(p.surg, null) || {}).sessions) || []; }); }
    const use = invNet(q.results, x => x.ik, t => { const m = TR.exec(t); return m ? m[1].replace(/b+$/, '') : ''; }, ref => P[ref] || null)
      .filter(u => u.m.day >= r.from && u.m.day <= r.to).map(u => Object.assign({}, u.m, { n: u.n, tooth: u.tooth })).sort((x, y) => (x.day < y.day ? -1 : x.day > y.day ? 1 : 0));
    r.imp = { n: use.reduce((a, x) => a + x.n, 0), rows: use.slice(0, 5000).map(x => { return { id: x.ref || '', second: /فیکسچر دوم/.test(x.note || '') ? 1 : 0, day: x.day, pat: x.pname || x.refName || '', file: x.fno || '', tooth: x.tooth, b: x.b || '', sys: x.sys || '', d: x.d || '', l: x.l || '', n: x.n, paper: /پرونده‌ی کاغذی/.test(x.note || '') ? 1 : 0, fail: /فیل/.test(x.note || '') ? 1 : 0 }; }) };
  } catch (e) { console.error('m5 imp', e && e.message); r.imp = { n: 0, rows: [], err: 1 }; }
  }
  /* m49a: each row carries the kind of the fixture (new / redo / fail), read from the surgery session of that tooth */
  try { if (r && r.ok && r.imp && Array.isArray(r.imp.rows) && r.imp.rows.length) {
    const ids = [...new Set(r.imp.rows.map(x => x.id).filter(Boolean))], M = {};
    for (let i = 0; i < ids.length; i += 80) { const part = ids.slice(i, i + 80);
      const q = await db.prepare('SELECT id, surg FROM plans WHERE id IN (' + part.map(() => '?').join(',') + ')').bind(...part).all();
      for (const p of (q.results || [])) { const sg = parse(p.surg, null), T = M[p.id] = {};
        ((sg && sg.sessions) || []).forEach(ss => { const d = String((ss && ss.at) || '').slice(0, 10); Object.keys((ss && ss.imp) || {}).forEach(k => { const m = ss.imp[k] || {}, kk = String(k).replace(/b+$/, ''); (T[kk] = T[kk] || []).push({ d, rs: m.rs === 'fail' ? 'fail' : (m.rs === 'redo' || Number(m.ri) > 0) ? 'redo' : 'new' }); }); }); } }
    r.imp.rows.forEach(x => { let rs = x.fail && !x.second ? 'fail' : 'new'; const L = (M[x.id] || {})[x.tooth];
      if (L && L.length) { let best = L[0], bd = Infinity; const t0 = Date.parse(x.day); L.forEach(c => { const dd = Math.abs(Date.parse(c.d) - t0); if (dd < bd) { bd = dd; best = c; } }); rs = best.rs; }
      if (x.second) rs = 'new'; x.rs = rs; });
  } } catch (e) { console.error('m49a imp', e && e.message); }
  return r;
}

/* m6: client only */

/* m7: client only */

/* m8: client only */

/* m9: client only */

