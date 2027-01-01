/* what each patient really took from the store: give-backs matched to uses, and the net cost */
/* fa1 F: what each patient really took, from the stock rows in write order (M: 'use' rows and a patient's 'ret' rows) → the units that are still out, each
   with its tooth. A give-back (a positive row) takes off a use of the same patient and item: first one whose tooth no longer holds that item in the
   patient's record (a manager correction names no tooth; a paper file: on that day, its use is on the session's day), then one of a tooth that has more units out than the
   record holds (a second fixture of a failure corrected to none), otherwise the latest one. «بازگردانی پرونده‌ی حذف‌شده» re-opens what the deletion of the file gave
   back. The fixture a correction took («مصرف اضافه», no tooth, one row for several teeth) is one unit per tooth, read from the corrected session.
   kOf(row) = stock key of the item; toothOf(note); sesOf(ref) = the sessions recorded for the patient now (null when the file is not there); MK = loadMergedItemKeys: a use under an old name and
   its give-back on the item that holds the stock are one item. A row with a list took gets in it what it takes off: { m: the use, from: its units that were back before, n }. */
function matchReturnsToUses(M, itemKey, toothOf, sesOf, MK) {
  const FX = /اصلاح جلسه‌ی (\d+) جراحی/, RS = /بازگردانی پرونده‌ی حذف‌شده/, open = {}, shut = {}, all = [], kOf = m => getHolderKey(MK, itemKey(m)), specKey = spec => getHolderKey(MK, buildStockItemSpec(spec).k);
  const teeth = (m, n) => { const S = sesOf(m.ref); if (!S) return null; const ik = kOf(m), T = [];
    (n ? [S[n - 1]] : S).forEach(s => listSessionStockItems(s).forEach(([spec, q, tk]) => { if (specKey(spec) === ik) for (let i = 0; i < q; i++) T.push(String(tk).replace(/b+$/, '')); })); return T; };
  const held = (m, t) => sesOf(m.ref).some(s => (!s.arc || !m.day || String(s.at || '').slice(0, 10) === m.day) && listSessionStockItems(s).some(([spec, , tk]) => specKey(spec) === kOf(m) && String(tk).replace(/b+$/, '') === t));
  const more = (S, u) => S.reduce((a, o) => a + (o.tooth === u.tooth ? o.n : 0), 0) > (teeth(u.m, 0) || []).filter(t => t === u.tooth).length;
  M.forEach((m, seq) => { const d = Number(m.delta) || 0, k = m.ref + '|' + kOf(m), S = open[k] || (open[k] = []);
    if (d > 0) { let g = d; const T = S.length > 1 && sesOf(m.ref);
      while (g > 0 && S.length) { let j = S.length - 1; if (T) { const L = S.map((u, i) => i).reverse().filter(i => S[i].tooth), f = L.find(i => !held(S[i].m, S[i].tooth)), e = f === undefined ? L.find(i => more(S, S[i])) : f; if (e !== undefined) j = e; }
        const u = S[j], t = Math.min(u.n, g); if (m.took) m.took.push({ m: u.m, from: -Number(u.m.delta) - u.n, n: t }); u.n -= t; g -= t; if (m.type === 'ret') (shut[k] = shut[k] || []).push({ u, t }); if (!u.n) S.splice(j, 1); }
      return; }
    if (!d || m.type !== 'use') return; let n = -d;
    if (RS.test(m.note || '')) { const X = shut[k] || [];
      while (n > 0 && X.length) { const h = X[X.length - 1], t = Math.min(h.t, n); if (!h.u.n) { S.push(h.u); S.sort((a, b) => a.seq - b.seq); } h.u.n += t; h.t -= t; n -= t; if (!h.t) X.pop(); }
      if (!n) return; }
    const fx = FX.exec(m.note || ''), u = { m, seq, n, tooth: toothOf(m.note || ''), fx: fx ? Number(fx[1]) : 0 }; all.push(u); S.push(u); });
  const out = [];
  for (const u of all) { if (!u.n) continue; out.push(u); if (u.tooth || !u.fx) continue;
    const S = open[u.m.ref + '|' + kOf(u.m)], A = teeth(u.m, 0); if (!A) continue;
    S.forEach(o => { const i = o.tooth ? A.indexOf(o.tooth) : -1; if (i >= 0) A.splice(i, 1); });
    const T = teeth(u.m, u.fx).filter(t => { const i = A.indexOf(t); if (i >= 0) A.splice(i, 1); return i >= 0; });
    while (u.n > 1 && T.length) { const v = { m: u.m, seq: u.seq, n: 1, tooth: T.shift(), fx: u.fx }; u.n--; S.push(v); out.splice(out.length - 1, 0, v); }
    if (u.n === 1 && T.length) u.tooth = T.shift(); }
  return out;
}
/* n units of a stock row that took some (m), after the first «from» of them: { n, cu: the supplier's units among them, which come back first, val: what the others left with (null = no price then) } */
function shareOfUseRow(m, from, n) {
  const cu = Math.max(0, Number(m.cu) || 0), own = -Number(m.delta) - cu, to = from + n, k = r => Math.max(0, r - cu), part = r => (own > 0 ? Math.round(-Number(m.val) * k(r) / own) : 0);
  return { n, cu: Math.min(to, cu) - Math.min(from, cu), val: m.val === null || m.val === undefined ? null : part(to) - part(from) };
}
/* what comes back of a patient is worth what it left with, not the average of today. B = the give-backs { item, n } of one save, in order; sessions = those of the file after it (null: the whole file goes).
   → for each of them its moves { n, x } (x: cu and val for buildStockMoveOps): the units are the ones the reports take off (matchReturnsToUses); a unit without a known value, or one that left at 0, is a move of its own */
async function readGiveBackValues(db, ref, B, sessions) {
  if (!B.length) return []; const K = {}, M = (await db.prepare("SELECT m.*, i.k ik FROM inv_moves m JOIN inv_items i ON i.id=m.item WHERE m.ref=? AND m.type IN ('use','ret') ORDER BY m.at, m.rowid").bind(ref).all()).results;
  for (const b of B) if (!K[b.item]) K[b.item] = (await db.prepare('SELECT h.k FROM inv_items i JOIN inv_items h ON h.id=COALESCE(i.mto,i.id) WHERE i.id=?').bind(b.item).first() || {}).k;
  const V = B.map(b => ({ type: 'ret', ref, delta: b.n, ik: K[b.item], took: [] }));
  matchReturnsToUses(M.concat(V), m => m.ik, t => (t.match(/(UR|UL|LR|LL)[1-8]/) || [''])[0], () => sessions, await loadMergedItemKeys(db));
  const R = V.map((v, i) => { const P = []; let left = B[i].n;
    const put = (n, cu, val) => { const p = P[P.length - 1], k = val === null ? 'none' : !val && n > cu ? 'zero' : 'known'; if (p && p.k === k) { p.n += n; p.x.cu -= cu; if (val !== null) p.x.val += val; } else P.push({ n, k, x: { cu: -cu, val } }); };
    for (const t of v.took) { const s = shareOfUseRow(t.m, t.from, t.n); left -= t.n; if (s.val === null && s.cu) { put(s.cu, s.cu, 0); if (s.n > s.cu) put(s.n - s.cu, 0, null); } else put(s.n, s.cu, s.val); }
    if (left > 0) put(left, 0, null); return P; });
  const settled = {}; /* a settled unit of the supplier comes back as our own */
  for (const [i, P] of R.entries()) { const k = K[B[i].item]; if (P.some(p => p.x.cu < 0)) R[i] = splitSettledUnits(P, settled[k] = settled[k] || await readSettledUnits(db, B[i].item, ref)); }
  return R;
}
/* fa1 F: the patients who have a give-back (or a restored file) on or after a day (one bind) — the netting needs their earlier stock rows too, to know what
   the give-back cancels */
const INV_BACK = `SELECT g.ref FROM inv_moves g WHERE g.type IN ('use','ret') AND (g.delta>0 OR g.note LIKE 'بازگردانی پرونده%') AND COALESCE(g.ref,'')<>'' AND g.day>=?`;
/* the stock rows that are the material cost of a patient: what a session took ('use'), what came back of it ('ret' with a ref) and what the storekeeper issued for him («خروج کالا»: 'out' with a ref, and the
   row that takes the issue back); m = the stock rows. An issue for the clinic has no patient, a loan is not consumption */
const PATIENT_MATERIAL = `(m.type='use' OR (m.type IN ('ret','out') AND COALESCE(m.ref,'')<>'' AND m.ref NOT LIKE 'loan:%'))`;
/* fa1 F: the stock rows behind «بهای مواد مصرفی» of a period, in write order: those of the period and, for a patient who has a give-back in the period, the earlier rows too */
function prepareMaterialMovesQuery(db, from, to) {
  return db.prepare(`SELECT m.day, m.delta, m.val, m.type, m.note, m.ref, m.cid, m.item, COALESCE(i.mto, m.item) AS holder, m.refName, i.kind, i.b, i.sys, i.d, i.l, i.name FROM inv_moves m JOIN inv_items i ON i.id=m.item WHERE ${PATIENT_MATERIAL} AND m.rowid IN (SELECT rowid FROM inv_moves WHERE day>=? AND day<=? UNION SELECT rowid FROM inv_moves WHERE day<=? AND ref IN (${INV_BACK} AND g.day<=?)) ORDER BY m.at, m.rowid`).bind(from, to, to, from, to);
}
/* fa1 F: material cost from those rows — one definition for «مالی» and «هزینه در برابر درآمد». A use costs its value. A give-back (a positive row) takes
   its value off; when the use it cancels (latest earlier use of the same patient and item) had no price it takes nothing off and that unit leaves the
   «بدون قیمت» count, and when the give-back itself has no value it takes off what that use cost — so a returned item never costs and never earns.
   → rows: per stock row of the period { day, n, cost (null = no price), nc (units without price) }; list: the lines to show { m, n, cost, back } —
   a give-back lowers the line of its use, or is a minus line (back) when that use is before the period; a restored file raises them again.
   An issue of the storekeeper is taken back by the row of the same entry (cid); what comes back of a session never takes an issue off. */
function netMaterialReturns(M, from) {
  const open = {}, shut = {}, rows = [], list = [], RS = /بازگردانی پرونده‌ی حذف‌شده/; let seq = 0;
  for (const m of M) { const d = Number(m.delta) || 0; if (!d) continue;
    const inP = m.day >= from, k = m.ref ? m.ref + '|' + m.holder + (m.type === 'out' ? '|' + m.cid : '') : '', S = k ? (open[k] || (open[k] = [])) : [];
    let n = Math.abs(d), rv = m.val === null || m.val === undefined ? null : Math.round(-Number(m.val)), cost = null, nc = 0, own = null;
    const take = t => { if (rv === null) return null; const p = Math.round(rv * t / n); rv -= p; return p; };
    const line = back => own || (own = inP ? (list.push({ m, n: 0, cost: null, back }), list[list.length - 1]) : null);
    const put = (r, t, p, bare) => { if (p !== null) cost = (cost || 0) + p; if (r) { r.n += t; if (p !== null && !bare) r.cost = (r.cost || 0) + p; } };
    if (d < 0) {
      if (k && RS.test(m.note || '')) { const X = shut[k] || [];
        while (n > 0 && X.length) { const h = X[X.length - 1], t = Math.min(h.t, n), p = take(t); n -= t; h.t -= t; if (!h.t) X.pop();
          if (!h.u.left) { S.push(h.u); S.sort((a, b) => a.seq - b.seq); } h.u.left += t; h.u.unit = p === null ? null : p / t; if (p === null) nc += t; put((inP && h.row) || line(0), t, p); } }
      if (n > 0) { const p = take(n), r = line(0); if (p === null) nc += n; put(r, n, p); if (k) S.push({ seq: seq++, left: n, unit: p === null ? null : p / n, row: r }); }
    } else {
      while (n > 0 && S.length) { const u = S[S.length - 1], t = Math.min(u.left, n); let p = take(t); const bare = u.unit === null;
        if (bare) { p = 0; nc -= t; } else if (p === null) p = -Math.round(u.unit * t);
        n -= t; u.left -= t; if (!u.left) S.pop(); const r = (inP && u.row) || line(1); put(r, -t, p, bare); if (m.type === 'ret') (shut[k] = shut[k] || []).push({ u, t, row: r }); }
      if (n > 0) { const p = take(n); if (p === null) nc -= n; put(line(1), -n, p); }
    }
    if (inP) rows.push({ day: m.day, n: -d, cost, nc }); }
  return { rows, list };
}
