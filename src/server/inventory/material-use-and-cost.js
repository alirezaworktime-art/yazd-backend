/* what each patient really took from the store: give-backs matched to uses, and the net cost */
/* fa1 F: what each patient really took, from the stock rows in write order (M: 'use' rows and a patient's 'ret' rows) → the units that are still out, each
   with its tooth. A give-back (a positive row) takes off a use of the same patient and item: first one whose tooth no longer holds that item in the
   patient's record (an older manager correction names no tooth; a paper file: on that day, its use is on the session's day), otherwise the latest one. «بازگردانی پرونده‌ی حذف‌شده» re-opens what the deletion of the file gave
   back. The fixture an older correction took («مصرف اضافه», no tooth, one row for several teeth) is one unit per tooth, read from the corrected session.
   kOf(row) = stock key of the item; toothOf(note); sesOf(ref) = the sessions recorded for the patient now (null when the file is not there). */
function matchReturnsToUses(M, kOf, toothOf, sesOf) {
  const FX = /اصلاح جلسه‌ی (\d+) جراحی/, RS = /بازگردانی پرونده‌ی حذف‌شده/, open = {}, shut = {}, all = [];
  const teeth = (m, n) => { const S = sesOf(m.ref); if (!S) return null; const ik = kOf(m), T = [];
    (n ? [S[n - 1]] : S).forEach(s => listSessionStockItems(s).forEach(([spec, q, tk]) => { if (buildStockItemSpec(spec).k === ik) for (let i = 0; i < q; i++) T.push(String(tk).replace(/b+$/, '')); })); return T; };
  const held = (m, t) => sesOf(m.ref).some(s => (!s.arc || !m.day || String(s.at || '').slice(0, 10) === m.day) && listSessionStockItems(s).some(([spec, , tk]) => buildStockItemSpec(spec).k === kOf(m) && String(tk).replace(/b+$/, '') === t));
  M.forEach((m, seq) => { const d = Number(m.delta) || 0, k = m.ref + '|' + m.item, S = open[k] || (open[k] = []);
    if (d > 0) { let g = d; const T = S.length > 1 && sesOf(m.ref);
      while (g > 0 && S.length) { let j = S.length - 1; if (T) for (let i = j; i >= 0; i--) if (S[i].tooth && !held(S[i].m, S[i].tooth)) { j = i; break; }
        const u = S[j], t = Math.min(u.n, g); u.n -= t; g -= t; if (m.type === 'ret') (shut[k] = shut[k] || []).push({ u, t }); if (!u.n) S.splice(j, 1); }
      return; }
    if (!d || m.type !== 'use') return; let n = -d;
    if (RS.test(m.note || '')) { const X = shut[k] || [];
      while (n > 0 && X.length) { const h = X[X.length - 1], t = Math.min(h.t, n); if (!h.u.n) { S.push(h.u); S.sort((a, b) => a.seq - b.seq); } h.u.n += t; h.t -= t; n -= t; if (!h.t) X.pop(); }
      if (!n) return; }
    const fx = FX.exec(m.note || ''), u = { m, seq, n, tooth: toothOf(m.note || ''), fx: fx ? Number(fx[1]) : 0 }; all.push(u); S.push(u); });
  const out = []; all.forEach(u => { if (u.n && u.fx && u.tooth && sesOf(u.m.ref) && !held(u.m, u.tooth)) u.tooth = ''; }); /* the fixture a correction took was moved to another tooth since */
  for (const u of all) { if (!u.n) continue; out.push(u); if (u.tooth || !u.fx) continue;
    const S = open[u.m.ref + '|' + u.m.item], A = teeth(u.m, 0); if (!A) continue;
    S.forEach(o => { const i = o.tooth ? A.indexOf(o.tooth) : -1; if (i >= 0) A.splice(i, 1); });
    const T = teeth(u.m, u.fx).filter(t => { const i = A.indexOf(t); if (i >= 0) A.splice(i, 1); return i >= 0; });
    while (u.n > 1 && T.length) { const v = { m: u.m, seq: u.seq, n: 1, tooth: T.shift(), fx: u.fx }; u.n--; S.push(v); out.splice(out.length - 1, 0, v); }
    if (u.n === 1 && T.length) u.tooth = T.shift(); }
  return out;
}
/* fa1 F: the patients who have a give-back (or a restored file) on or after a day (one bind) — the netting needs their earlier stock rows too, to know what
   the give-back cancels */
const INV_BACK = `SELECT g.ref FROM inv_moves g WHERE g.type IN ('use','ret') AND (g.delta>0 OR g.note LIKE 'بازگردانی پرونده%') AND COALESCE(g.ref,'')<>'' AND g.day>=?`;
/* fa1 F: the stock rows behind «بهای مواد مصرفی» of a period, in write order: 'use' rows and a patient's 'ret' rows of the period and, for a patient who
   has a give-back in the period, the earlier rows too */
function prepareMaterialMovesQuery(db, from, to) {
  return db.prepare(`SELECT m.day, m.delta, m.val, m.type, m.note, m.ref, m.item, m.refName, i.kind, i.b, i.sys, i.d, i.l, i.name FROM inv_moves m JOIN inv_items i ON i.id=m.item WHERE (m.type='use' OR (m.type='ret' AND COALESCE(m.ref,'')<>'')) AND m.day<=? AND (m.day>=? OR m.ref IN (${INV_BACK} AND g.day<=?)) ORDER BY m.at, m.rowid`).bind(to, from, from, to);
}
/* fa1 F: material cost from those rows — one definition for «مالی» and «هزینه در برابر درآمد». A use costs its value. A give-back (a positive row) takes
   its value off; it cancels the use of the same patient and item with its unit value, of the tooth it names if it names one (listHeldUnits returns that very unit), otherwise the latest
   earlier one. When that use had no price it takes nothing off and that unit leaves the
   «بدون قیمت» count, and when the give-back itself has no value it takes off what that use cost — so a returned item never costs and never earns.
   → rows: per stock row of the period { day, n, cost (null = no price), nc (units without price) }; list: the lines to show { m, n, cost, back } —
   a give-back lowers the line of its use, or is a minus line (back) when that use is before the period; a restored file raises them again. */
function netMaterialReturns(M, from) {
  const open = {}, shut = {}, rows = [], list = [], RS = /بازگردانی پرونده‌ی حذف‌شده/; let seq = 0;
  for (const m of M) { const d = Number(m.delta) || 0; if (!d) continue;
    const inP = m.day >= from, k = m.ref ? m.ref + '|' + m.item : '', S = k ? (open[k] || (open[k] = [])) : [];
    let n = Math.abs(d), rv = m.val === null || m.val === undefined ? null : Math.round(-Number(m.val)), cost = null, nc = 0, own = null;
    const take = t => { if (rv === null) return null; const p = Math.round(rv * t / n); rv -= p; return p; };
    const line = back => own || (own = inP ? (list.push({ m, n: 0, cost: null, back }), list[list.length - 1]) : null);
    const put = (r, t, p, bare) => { if (p !== null) cost = (cost || 0) + p; if (r) { r.n += t; if (p !== null && !bare) r.cost = (r.cost || 0) + p; } };
    if (d < 0) {
      if (k && RS.test(m.note || '')) { const X = shut[k] || [];
        while (n > 0 && X.length) { const h = X[X.length - 1], t = Math.min(h.t, n), p = take(t); n -= t; h.t -= t; if (!h.t) X.pop();
          if (!h.u.left) { S.push(h.u); S.sort((a, b) => a.seq - b.seq); } h.u.left += t; h.u.unit = p === null ? null : p / t; if (p === null) nc += t; put((inP && h.row) || line(0), t, p); } }
      if (n > 0) { const p = take(n), r = line(0); if (p === null) nc += n; put(r, n, p); if (k) S.push({ seq: seq++, tooth: getMoveTooth(m.note), left: n, unit: p === null ? null : p / n, row: r }); }
    } else {
      const tooth = getMoveTooth(m.note), v = rv === null ? null : -rv / n, alike = u => (v === null || u.unit === null ? v === u.unit : Math.abs(u.unit - v) <= 1), lastOf = is => { for (let i = S.length - 1; i >= 0; i--) if (is(S[i])) return S[i]; return null; };
      while (n > 0 && S.length) { const u = (tooth && lastOf(x => alike(x) && x.tooth === tooth)) || lastOf(alike) || S[S.length - 1], t = Math.min(u.left, n); let p = take(t); const bare = u.unit === null;
        if (bare) { p = 0; nc -= t; } else if (p === null) p = -Math.round(u.unit * t);
        n -= t; u.left -= t; if (!u.left) S.splice(S.indexOf(u), 1); const r = (inP && u.row) || line(1); put(r, -t, p, bare); if (m.type === 'ret') (shut[k] = shut[k] || []).push({ u, t, row: r }); }
      if (n > 0) { const p = take(n); if (p === null) nc -= n; put(line(1), -n, p); }
    }
    if (inP) rows.push({ day: m.day, n: -d, cost, nc }); }
  return { rows, list };
}
