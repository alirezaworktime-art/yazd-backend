/* ---- M1 + B1: the implied earlier payment of a paper file is fixed from the payments made before the file was entered;
   payments made later lower the debt (a settled file then shows a credit) ---- */
/* arc6Sync (B1 version) replaced by m41b; the final version is in archive/063-arc6 */
{ const _as = arc6Save; arc6Save = async (db, req, role) => { const a = (req && req.arc) || {};
  const e = fx7AmtList(a.pays, 'پرداخت') || fx7AmtErr(a.rem, 'مانده‌ی بدهی') || (Array.isArray(a.lines) ? a.lines.map(l => l && fx7AmtErr(l.price, 'تعرفه')).find(Boolean) : '') || '';
  if (e) return { ok: false, error: e }; return _as(db, req, role); }; }

